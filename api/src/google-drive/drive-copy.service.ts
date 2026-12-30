import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DriveError } from './drive-client';
import { driveFileName, extensionOf, folderFor, manilaMidnight, originalPhotoUrl } from './drive-naming';
import { GoogleDriveService, MAX_DRIVE_ATTEMPTS } from './google-drive.service';

const SWEEP_MS = 5 * 60_000;
const BATCH = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
/** After this, a claim on a photo counts as abandoned and another run may copy it. */
const CLAIM_MS = 10 * 60_000;

/**
 * Copies gallery photos into the couple's Google Drive, in the background: soon after a photo is added
 * (scheduleCopy), and every few minutes to catch up and retry. A photo is copied once (driveFileId);
 * failures are recorded and retried up to MAX_DRIVE_ATTEMPTS times.
 */
@Injectable()
export class DriveCopyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DriveCopyService.name);
  private running: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private soon: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService, private readonly drive: GoogleDriveService) {}

  /** The background sweep runs on the server, not in tests (they call copyPending directly). */
  private get automatic() {
    return process.env.NODE_ENV !== 'test';
  }

  onModuleInit() {
    if (!this.automatic) return;
    this.timer = setInterval(() => void this.copyPending(), SWEEP_MS);
    this.timer.unref();
    this.scheduleCopy(15_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.soon) clearTimeout(this.soon);
  }

  /** Copy new photos shortly (after a guest shares some, or the couple adds one). Never blocks the caller. */
  scheduleCopy(delayMs = 2_000) {
    if (!this.automatic || this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      void this.copyPending();
    }, delayMs);
    this.soon.unref();
  }

  /** Copies waiting photos, a batch at a time, until none are left or Google stops cooperating. */
  copyPending(): Promise<void> {
    this.running ??= this.copyAll().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async copyAll(): Promise<void> {
    const conn = await this.drive.connection();
    if (!conn || !this.drive.configured) return;
    const settings = await this.prisma.weddingSettings.findUnique({ where: { id: 'singleton' }, select: { weddingDate: true } });
    for (;;) {
      const photos = await this.prisma.galleryImage.findMany({
        where: { driveFileId: null, driveAttempts: { lt: MAX_DRIVE_ATTEMPTS } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: BATCH,
        include: { guest: { select: { primaryName: true } } },
      });
      for (const photo of photos) {
        const stop = await this.copyOne(photo, conn, settings?.weddingDate ?? null);
        if (stop) return;
      }
      if (photos.length < BATCH) return;
    }
  }

  /** Copies one photo. Returns true when copying should stop for now (access removed, folder gone). */
  private async copyOne(
    photo: { id: string; imageUrl: string; createdAt: Date; guestId: string | null; guest: { primaryName: string } | null },
    conn: { beforeFolderId: string; afterFolderId: string },
    weddingDate: Date | null,
  ): Promise<boolean> {
    const fail = (error: string, giveUp = false) =>
      this.prisma.galleryImage.update({
        where: { id: photo.id },
        data: { driveError: error.slice(0, 300), driveAttempts: giveUp ? MAX_DRIVE_ATTEMPTS : { increment: 1 }, driveClaimedAt: null },
      });

    const url = originalPhotoUrl(photo.imageUrl);
    if (!url) {
      await fail('This isn\'t an uploaded photo, so it can\'t be copied.', true);
      return false;
    }
    // Claim it first, in one step only one server can win, so two servers never copy the same photo.
    if (!(await this.claim(photo.id))) return false;
    try {
      const token = await this.drive.accessToken();
      // An earlier attempt may have reached Drive without being recorded (a lost reply, a restart):
      // use that file instead of making a second copy.
      const fileId = (await this.drive.client.findPhotoFile(token, photo.id)) ?? await this.upload(photo, url, token, conn, weddingDate);
      await this.prisma.galleryImage.update({
        where: { id: photo.id },
        data: { driveFileId: fileId, driveCopiedAt: new Date(), driveError: null, driveClaimedAt: null },
      });
      return false;
    } catch (err) {
      const status = err instanceof DriveError ? err.status : undefined;
      if (status === 401 || status === 400) {
        this.drive.forgetAccessToken();
        await fail('Google Drive access was removed or has expired. Please disconnect and connect again.');
        return true;
      }
      if (status === 404) {
        await fail('The wedding folder in Google Drive was deleted. Disconnect and connect again to make a new one.');
        return true;
      }
      const message = err instanceof Error ? err.message : 'Copying failed.';
      this.logger.warn(`Copying photo ${photo.id} to Google Drive failed: ${message}`);
      await fail(message);
      return false;
    }
  }

  /** Marks a photo as being copied by this run. False if another run is copying it right now. */
  private async claim(id: string): Promise<boolean> {
    const now = new Date();
    const { count } = await this.prisma.galleryImage.updateMany({
      where: { id, driveFileId: null, OR: [{ driveClaimedAt: null }, { driveClaimedAt: { lt: new Date(now.getTime() - CLAIM_MS) } }] },
      data: { driveClaimedAt: now },
    });
    return count === 1;
  }

  /** Downloads the original from the gallery and uploads it to the right folder, tagged with the photo's id. */
  private async upload(
    photo: { id: string; createdAt: Date; guestId: string | null; guest: { primaryName: string } | null },
    url: string,
    token: string,
    conn: { beforeFolderId: string; afterFolderId: string },
    weddingDate: Date | null,
  ): Promise<string> {
    const download = await fetch(url);
    if (!download.ok) throw new DriveError(`Couldn't download the photo from the gallery (${download.status}).`);
    const body = Buffer.from(await download.arrayBuffer());
    const contentType = download.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
    const folderId = folderFor(photo.createdAt, weddingDate) === 'after' ? conn.afterFolderId : conn.beforeFolderId;
    const name = driveFileName(photo.createdAt, photo.guest?.primaryName, await this.numberOf(photo), extensionOf(url));
    return this.drive.client.uploadFile(token, folderId, name, contentType, body, photo.id);
  }

  /** The photo's number among that uploader's photos from the same day (Manila): 1, 2, 3… */
  private async numberOf(photo: { id: string; createdAt: Date; guestId: string | null }): Promise<number> {
    const dayStart = new Date(manilaMidnight(photo.createdAt));
    const earlier = await this.prisma.galleryImage.count({
      where: {
        guestId: photo.guestId,
        createdAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) },
        OR: [{ createdAt: { lt: photo.createdAt } }, { createdAt: photo.createdAt, id: { lt: photo.id } }],
      },
    });
    return earlier + 1;
  }

  /** Puts every photo that couldn't be copied back in the queue, and copies again. */
  async retryFailed(): Promise<number> {
    const { count } = await this.prisma.galleryImage.updateMany({
      where: { driveFileId: null, driveAttempts: { gt: 0 } },
      data: { driveAttempts: 0, driveError: null },
    });
    this.scheduleCopy(0);
    return count;
  }
}
