import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { DRIVE_SCOPES, DriveConfig, FOLDER_NAMES, driveConfig } from './drive-config';
import { DriveClient, DriveError } from './drive-client';
import { decryptToken, encryptToken, makeState, readState } from './secrets';

const SINGLETON_ID = 'singleton';
/** Failed copy attempts before a photo waits for "Retry". */
export const MAX_DRIVE_ATTEMPTS = 5;

export interface DriveStatus {
  /** The server has the Google Cloud client settings. */
  configured: boolean;
  connected: boolean;
  accountEmail: string | null;
  folderUrl: string | null;
  copied: number;
  waiting: number;
  failed: number;
  lastError: string | null;
}

/** The couple's Google Drive connection: signing in, access tokens, status, disconnecting. */
@Injectable()
export class GoogleDriveService {
  private readonly logger = new Logger(GoogleDriveService.name);
  readonly cfg: DriveConfig;
  readonly client: DriveClient;
  private cachedToken: { value: string; expiresAt: number } | null = null;

  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    this.cfg = driveConfig(config);
    this.client = new DriveClient(this.cfg);
  }

  get configured(): boolean {
    return Boolean(this.cfg.clientId && this.cfg.clientSecret && this.cfg.secret);
  }

  connection() {
    return this.prisma.googleDriveConnection.findUnique({ where: { id: SINGLETON_ID } });
  }

  /** Google's sign-in page for a logged-in admin. */
  connectUrl(userId: string): string {
    if (!this.configured) {
      throw new ServiceUnavailableException('Google Drive isn\'t set up on the server yet (GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET).');
    }
    return this.client.authorizeUrl(makeState(userId, this.cfg.secret), DRIVE_SCOPES);
  }

  /**
   * Finishes signing in: checks the state, gets a refresh token, finds or makes the wedding folders,
   * and saves the connection. Returns where to send the browser: back to the gallery settings.
   */
  async finishConnecting(params: { code?: string; state?: string; error?: string }): Promise<string> {
    const back = (result: string) => `${this.cfg.frontendUrl}/dashboard/content?tab=gallery&drive=${result}`;
    // Why connecting failed goes to the server log (never tokens or secrets); the dashboard just says to try again.
    const failed = (why: string) => {
      this.logger.warn(`Connecting Google Drive failed: ${why}`);
      return back('error');
    };
    if (params.error) return back('cancelled');
    if (!this.configured) return failed('the Google Drive client settings are missing');
    if (!params.code) return failed('Google sent no code');
    if (!readState(params.state, this.cfg.secret)) return failed('the sign-in check (state) was missing, changed or older than 10 minutes');
    try {
      const { accessToken, refreshToken } = await this.client.exchangeCode(params.code);
      if (!refreshToken) return failed('Google gave no refresh token (remove the app at myaccount.google.com/permissions and connect again)');
      const accountEmail = await this.client.accountEmail(accessToken);
      const folder = (name: string, parent?: string) =>
        this.client.findFolder(accessToken, name, parent).then(id => id ?? this.client.createFolder(accessToken, name, parent));
      const folderId = await folder(this.cfg.mainFolder);
      const [beforeFolderId, afterFolderId] = [await folder(FOLDER_NAMES.before, folderId), await folder(FOLDER_NAMES.after, folderId)];
      const data = { refreshTokenSecret: encryptToken(refreshToken, this.cfg.secret), accountEmail, folderId, beforeFolderId, afterFolderId };
      await this.prisma.googleDriveConnection.upsert({ where: { id: SINGLETON_ID }, update: data, create: { id: SINGLETON_ID, ...data } });
      this.cachedToken = null;
      return back('connected');
    } catch (err) {
      return failed(err instanceof Error ? err.message : String(err));
    }
  }

  /** A current access token, renewed from the refresh token when it's about to expire. */
  async accessToken(): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt > Date.now() + 60_000) return this.cachedToken.value;
    const conn = await this.connection();
    if (!conn) throw new DriveError('Google Drive isn\'t connected.');
    const { accessToken, expiresIn } = await this.client.refresh(decryptToken(conn.refreshTokenSecret, this.cfg.secret));
    this.cachedToken = { value: accessToken, expiresAt: Date.now() + expiresIn * 1000 };
    return accessToken;
  }

  forgetAccessToken() {
    this.cachedToken = null;
  }

  async status(): Promise<DriveStatus> {
    const [conn, copied, waiting, failed, lastFailed] = await Promise.all([
      this.connection(),
      this.prisma.galleryImage.count({ where: { driveFileId: { not: null } } }),
      this.prisma.galleryImage.count({ where: { driveFileId: null, driveAttempts: { lt: MAX_DRIVE_ATTEMPTS } } }),
      this.prisma.galleryImage.count({ where: { driveFileId: null, driveAttempts: { gte: MAX_DRIVE_ATTEMPTS } } }),
      this.prisma.galleryImage.findFirst({ where: { driveFileId: null, driveError: { not: null } }, orderBy: { updatedAt: 'desc' }, select: { driveError: true } }),
    ]);
    return {
      configured: this.configured,
      connected: Boolean(conn),
      accountEmail: conn?.accountEmail ?? null,
      folderUrl: conn ? `https://drive.google.com/drive/folders/${conn.folderId}` : null,
      copied,
      waiting,
      failed,
      lastError: lastFailed?.driveError ?? null,
    };
  }

  /**
   * Stops copying: this site forgets its access. Photos already in Drive stay there.
   * It deliberately doesn't ask Google to cancel the access: the live site and a local copy share one
   * Google account and client, and Google can cancel the app's access for the whole account, which would
   * cut off the other copy too. The couple can remove it completely in their Google account settings.
   */
  async disconnect(): Promise<void> {
    await this.prisma.googleDriveConnection.deleteMany({ where: { id: SINGLETON_ID } });
    this.cachedToken = null;
  }
}
