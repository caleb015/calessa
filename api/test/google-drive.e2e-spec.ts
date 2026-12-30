import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { DriveCopyService } from '../src/google-drive/drive-copy.service';
import { GoogleDriveService, MAX_DRIVE_ATTEMPTS } from '../src/google-drive/google-drive.service';

/**
 * A fake Google (sign-in, Drive, revoke) and a fake photo host, so the whole flow runs for real
 * without touching anyone's actual Google Drive.
 */
class FakeGoogle {
  server!: Server;
  base = '';
  folders = new Map<string, { id: string; parent?: string }>(); // key: "parent/name"
  uploads: { name: string; parents: string[]; contentType: string; bytes: number; id: string; appProperties?: Record<string, string> }[] = [];
  /** Slows uploads down, so two copying runs overlap. */
  uploadDelayMs = 0;
  downloads: string[] = [];
  revoked: string[] = [];
  missingPhotos = new Set<string>();
  uploadStatus = 200;
  refreshes = 0;
  private sessions = new Map<string, { name: string; parents: string[]; appProperties?: Record<string, string> }>();
  private n = 0;

  async start() {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>(resolve => this.server.listen(0, '127.0.0.1', resolve));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop() {
    return new Promise<void>(resolve => this.server.close(() => resolve()));
  }

  private body(req: IncomingMessage): Promise<Buffer> {
    return new Promise(resolve => {
      const chunks: Buffer[] = [];
      req.on('data', c => chunks.push(c as Buffer));
      req.on('end', () => resolve(Buffer.concat(chunks)));
    });
  }

  private async handle(req: IncomingMessage, res: import('node:http').ServerResponse) {
    const url = new URL(req.url ?? '/', this.base);
    const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    const raw = await this.body(req);

    if (url.pathname === '/token') {
      const form = new URLSearchParams(raw.toString());
      if (form.get('grant_type') === 'authorization_code') {
        if (form.get('code') === 'no-refresh-code') return send(200, { access_token: 'access-x', expires_in: 3600 });
        if (form.get('code') !== 'good-code') return send(400, { error: 'invalid_grant' });
        return send(200, { access_token: 'access-1', refresh_token: 'refresh-secret-1', expires_in: 3600 });
      }
      this.refreshes++;
      return send(200, { access_token: `access-${++this.n}`, expires_in: 3600 });
    }
    if (url.pathname === '/userinfo') return send(200, { email: 'couple@example.com' });
    if (url.pathname === '/revoke') {
      this.revoked.push(new URLSearchParams(raw.toString()).get('token') ?? '');
      return send(200, {});
    }
    if (url.pathname === '/drive/files' && req.method === 'GET' && (url.searchParams.get('q') ?? '').includes('appProperties has')) {
      const value = /value='([^']*)'/.exec(url.searchParams.get('q') ?? '')?.[1];
      const file = this.uploads.find(u => u.appProperties?.galleryImageId === value);
      return send(200, { files: file ? [{ id: file.id }] : [] });
    }
    if (url.pathname === '/drive/files' && req.method === 'GET') {
      const q = url.searchParams.get('q') ?? '';
      const name = /name = '([^']*)'/.exec(q)?.[1];
      const parent = /'([^']+)' in parents/.exec(q)?.[1];
      const found = this.folders.get(`${parent ?? ''}/${name}`);
      return send(200, { files: found ? [{ id: found.id }] : [] });
    }
    if (url.pathname === '/drive/files' && req.method === 'POST') {
      const { name, parents } = JSON.parse(raw.toString()) as { name: string; parents?: string[] };
      const id = `folder-${++this.n}`;
      this.folders.set(`${parents?.[0] ?? ''}/${name}`, { id, parent: parents?.[0] });
      return send(200, { id });
    }
    if (url.pathname === '/upload/files' && req.method === 'POST') {
      if (this.uploadStatus !== 200) return send(this.uploadStatus, { error: 'nope' });
      const session = `s${++this.n}`;
      this.sessions.set(session, JSON.parse(raw.toString()) as { name: string; parents: string[]; appProperties?: Record<string, string> });
      return send(200, {}, { Location: `${this.base}/upload-session/${session}` });
    }
    if (url.pathname.startsWith('/upload-session/') && req.method === 'PUT') {
      const meta = this.sessions.get(url.pathname.split('/').pop()!)!;
      if (this.uploadDelayMs) await new Promise(r => setTimeout(r, this.uploadDelayMs));
      const id = `file-${++this.n}`;
      this.uploads.push({ ...meta, contentType: String(req.headers['content-type']), bytes: raw.length, id });
      return send(200, { id });
    }
    if (url.pathname.startsWith('/image/upload/')) {
      this.downloads.push(url.pathname);
      if (this.missingPhotos.has(url.pathname)) return send(404, 'missing');
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      return res.end(Buffer.from('fake-jpeg-bytes'));
    }
    send(404, { error: `fake Google has no ${req.method} ${url.pathname}` });
  }
}

describe('Copying gallery photos to Google Drive (e2e)', () => {
  const google = new FakeGoogle();
  let app: INestApplication;
  let prisma: PrismaService;
  let copier: DriveCopyService;
  let moduleRefDrive: () => GoogleDriveService;
  let token: string;
  const ADMIN = { email: 'e2e+drive@example.com', password: 'e2e-password-123' };
  const PREFIX = 'DRIVEE2E';
  const photoUrl = (name: string) => `${google.base}/image/upload/f_auto,q_auto,c_limit,w_2400/v1/calessa/${name}.jpg`;
  const original = (name: string) => `/image/upload/v1/calessa/${name}.jpg`;
  const callback = (query: Record<string, string>) => request(app.getHttpServer()).get(`/google-drive/callback?${new URLSearchParams(query)}`);
  const stateFrom = async () => {
    const res = await request(app.getHttpServer()).post('/admin/google-drive/connect').set('Authorization', token).expect(201);
    return new URL((res.body as { url: string }).url).searchParams.get('state')!;
  };
  const clean = async () => {
    await prisma.galleryImage.deleteMany({ where: { title: { startsWith: PREFIX } } });
    await prisma.guest.deleteMany({ where: { invitationCode: { startsWith: PREFIX } } });
    await prisma.googleDriveConnection.deleteMany({});
  };

  beforeAll(async () => {
    await google.start();
    Object.assign(process.env, {
      GOOGLE_DRIVE_CLIENT_ID: 'fake-client',
      GOOGLE_DRIVE_CLIENT_SECRET: 'fake-secret',
      GOOGLE_DRIVE_REDIRECT_URI: 'http://localhost:3001/google-drive/callback',
      GOOGLE_DRIVE_AUTH_URL: `${google.base}/auth`,
      GOOGLE_DRIVE_TOKEN_URL: `${google.base}/token`,
      GOOGLE_DRIVE_REVOKE_URL: `${google.base}/revoke`,
      GOOGLE_DRIVE_USERINFO_URL: `${google.base}/userinfo`,
      GOOGLE_DRIVE_API_URL: `${google.base}/drive`,
      GOOGLE_DRIVE_UPLOAD_URL: `${google.base}/upload`,
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = moduleRef.get(PrismaService);
    copier = moduleRef.get(DriveCopyService);
    moduleRefDrive = () => moduleRef.get(GoogleDriveService);
    await clean();
    // Photos left by other test files count as already copied, so only this file's photos are copied here.
    await prisma.galleryImage.updateMany({ where: { driveFileId: null }, data: { driveFileId: 'copied-elsewhere' } });
    await prisma.weddingSettings.upsert({
      where: { id: 'singleton' },
      update: { weddingDate: new Date('2027-02-12T07:00:00.000Z') },
      create: { id: 'singleton', weddingDate: new Date('2027-02-12T07:00:00.000Z') },
    });
    await prisma.user.deleteMany({ where: { email: ADMIN.email } });
    await request(app.getHttpServer()).post('/auth/register').send(ADMIN);
    token = `Bearer ${((await request(app.getHttpServer()).post('/auth/login').send(ADMIN)).body as { access_token: string }).access_token}`;
  });

  afterAll(async () => {
    await clean();
    await prisma.user.deleteMany({ where: { email: ADMIN.email } });
    await app.close();
    await google.stop();
    // Don't leave the fake Google settings for test files that run after this one.
    for (const key of Object.keys(process.env)) if (key.startsWith('GOOGLE_DRIVE_')) delete process.env[key];
  });

  it('needs a login for the dashboard routes', async () => {
    await request(app.getHttpServer()).get('/admin/google-drive').expect(401);
    await request(app.getHttpServer()).post('/admin/google-drive/connect').expect(401);
  });

  it("sends the couple to Google's sign-in, asking only for the site's own files", async () => {
    const res = await request(app.getHttpServer()).post('/admin/google-drive/connect').set('Authorization', token).expect(201);
    const url = new URL((res.body as { url: string }).url);
    expect(url.origin + url.pathname).toBe(`${google.base}/auth`);
    expect(url.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file openid email');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3001/google-drive/callback');
    expect(url.searchParams.get('state')).toBeTruthy();
    const status = await request(app.getHttpServer()).get('/admin/google-drive').set('Authorization', token).expect(200);
    expect(status.body).toMatchObject({ configured: true, connected: false });
  });

  it('refuses a callback without a genuine state, and handles a cancelled sign-in', async () => {
    const forged = await callback({ code: 'good-code', state: 'forged.state' }).expect(302);
    expect(forged.headers.location).toBe('http://localhost:3000/dashboard/content?tab=gallery&drive=error');
    const cancelled = await callback({ error: 'access_denied', state: await stateFrom() }).expect(302);
    expect(cancelled.headers.location).toMatch(/drive=cancelled$/);
    const badCode = await callback({ code: 'bad-code', state: await stateFrom() }).expect(302);
    expect(badCode.headers.location).toMatch(/drive=error$/);
    // Google approved but gave no long-lived access (it remembered an earlier approval): not connected.
    const noRefresh = await callback({ code: 'no-refresh-code', state: await stateFrom() }).expect(302);
    expect(noRefresh.headers.location).toMatch(/drive=error$/);
    expect(await prisma.googleDriveConnection.count()).toBe(0);
  });

  it('connects: saves the access (encrypted) and makes the wedding folders', async () => {
    const res = await callback({ code: 'good-code', state: await stateFrom() }).expect(302);
    expect(res.headers.location).toBe('http://localhost:3000/dashboard/content?tab=gallery&drive=connected');
    const conn = await prisma.googleDriveConnection.findUniqueOrThrow({ where: { id: 'singleton' } });
    expect(conn.refreshTokenSecret).not.toContain('refresh-secret-1');
    expect(conn.accountEmail).toBe('couple@example.com');
    // Tests run with a localhost website address, so it's the local-test folder.
    expect(google.folders.get('/Raissa & Caleb Wedding (local test)')?.id).toBe(conn.folderId);
    expect(google.folders.get(`${conn.folderId}/Before the Wedding`)?.id).toBe(conn.beforeFolderId);
    expect(google.folders.get(`${conn.folderId}/Wedding Day & After`)?.id).toBe(conn.afterFolderId);
    const status = await request(app.getHttpServer()).get('/admin/google-drive').set('Authorization', token).expect(200);
    expect(status.body).toMatchObject({ connected: true, accountEmail: 'couple@example.com', folderUrl: `https://drive.google.com/drive/folders/${conn.folderId}` });
    expect(JSON.stringify(status.body)).not.toContain('refresh');
  });

  it('reuses the same folders when connecting again', async () => {
    const before = await prisma.googleDriveConnection.findUniqueOrThrow({ where: { id: 'singleton' } });
    const folderCount = google.folders.size;
    await callback({ code: 'good-code', state: await stateFrom() }).expect(302);
    const after = await prisma.googleDriveConnection.findUniqueOrThrow({ where: { id: 'singleton' } });
    expect(after.folderId).toBe(before.folderId);
    expect(google.folders.size).toBe(folderCount);
  });

  it('copies the full-size originals into the right folder, named by day, uploader and number', async () => {
    const conn = await prisma.googleDriveConnection.findUniqueOrThrow({ where: { id: 'singleton' } });
    const ana = await prisma.guest.create({ data: { primaryName: 'E2E Ana', invitationCode: `${PREFIX}1` } });
    const photos = [
      { title: `${PREFIX} ours`, imageUrl: photoUrl('ours'), createdAt: new Date('2027-01-10T02:00:00.000Z') },
      { title: `${PREFIX} ana1`, imageUrl: photoUrl('ana1'), guestId: ana.id, createdAt: new Date('2027-02-11T15:00:00.000Z') }, // Feb 11, 11 PM Manila
      { title: `${PREFIX} ana2`, imageUrl: photoUrl('ana2'), guestId: ana.id, createdAt: new Date('2027-02-11T16:30:00.000Z') }, // Feb 12, 12:30 AM Manila
      { title: `${PREFIX} ana3`, imageUrl: photoUrl('ana3'), guestId: ana.id, isPublished: false, createdAt: new Date('2027-02-11T17:00:00.000Z') }, // not approved yet
    ];
    for (const p of photos) await prisma.galleryImage.create({ data: p });

    await copier.copyPending();

    expect(google.downloads).toEqual(expect.arrayContaining(['ours', 'ana1', 'ana2', 'ana3'].map(original)));
    const byName = Object.fromEntries(google.uploads.map(u => [u.name, u.parents[0]]));
    expect(byName).toEqual(expect.objectContaining({
      '2027-01-10 Our photos 01.jpg': conn.beforeFolderId,
      '2027-02-11 E2E Ana 01.jpg': conn.beforeFolderId,
      '2027-02-12 E2E Ana 01.jpg': conn.afterFolderId,
      '2027-02-12 E2E Ana 02.jpg': conn.afterFolderId, // copied even before it's approved
    }));
    expect(google.uploads.every(u => u.contentType === 'image/jpeg' && u.bytes === 'fake-jpeg-bytes'.length)).toBe(true);
    const saved = await prisma.galleryImage.findMany({ where: { title: { startsWith: PREFIX } } });
    expect(saved.every(p => p.driveFileId?.startsWith('file-') && p.driveCopiedAt && !p.driveError && !p.driveClaimedAt)).toBe(true);
    // Each Drive file is tagged with its gallery photo, so it can be found again.
    for (const p of saved) expect(google.uploads.find(u => u.id === p.driveFileId)?.appProperties).toEqual({ galleryImageId: p.id });

    // Access was renewed once for the whole run, not once per photo.
    expect(google.refreshes).toBe(1);

    // Copying again copies nothing twice.
    const count = google.uploads.length;
    await copier.copyPending();
    expect(google.uploads.length).toBe(count);
  });

  it("doesn't copy again when an earlier copy reached Drive but wasn't recorded (a lost reply, a restart)", async () => {
    const photo = await prisma.galleryImage.create({ data: { title: `${PREFIX} lost-reply`, imageUrl: photoUrl('lost-reply') } });
    // The earlier attempt saved the file in Drive, then the reply never came back.
    google.uploads.push({ name: 'earlier.jpg', parents: ['x'], contentType: 'image/jpeg', bytes: 1, id: 'file-earlier', appProperties: { galleryImageId: photo.id } });
    const [uploads, downloads] = [google.uploads.length, google.downloads.length];
    await copier.copyPending();
    expect(google.uploads.length).toBe(uploads);
    expect(google.downloads.length).toBe(downloads); // not even downloaded again
    expect(await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({ driveFileId: 'file-earlier', driveError: null });
  });

  it('skips a photo another server is copying, but takes over an abandoned claim', async () => {
    const photo = await prisma.galleryImage.create({ data: { title: `${PREFIX} claimed`, imageUrl: photoUrl('claimed'), driveClaimedAt: new Date() } });
    const uploads = google.uploads.length;
    await copier.copyPending();
    expect(google.uploads.length).toBe(uploads);
    expect(await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({ driveFileId: null, driveAttempts: 0 });

    await prisma.galleryImage.update({ where: { id: photo.id }, data: { driveClaimedAt: new Date(Date.now() - 11 * 60_000) } });
    await copier.copyPending();
    expect(await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({ driveClaimedAt: null });
    expect((await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).driveFileId).toMatch(/^file-/);
  });

  it('copies each photo once when two servers copy at the same moment (as during a deploy)', async () => {
    const otherServer = new DriveCopyService(prisma, moduleRefDrive());
    const photos = await Promise.all(['twin1', 'twin2', 'twin3'].map(name =>
      prisma.galleryImage.create({ data: { title: `${PREFIX} ${name}`, imageUrl: photoUrl(name) } })));
    google.uploadDelayMs = 50;
    try {
      await Promise.all([copier.copyPending(), otherServer.copyPending()]);
    } finally {
      google.uploadDelayMs = 0;
    }
    for (const p of photos) {
      expect(google.uploads.filter(u => u.appProperties?.galleryImageId === p.id)).toHaveLength(1);
      expect((await prisma.galleryImage.findUniqueOrThrow({ where: { id: p.id } })).driveFileId).toMatch(/^file-/);
    }
  });

  it('records a failed copy, tries again later, and waits for "Retry" after a few tries', async () => {
    const photo = await prisma.galleryImage.create({ data: { title: `${PREFIX} missing`, imageUrl: photoUrl('missing') } });
    google.missingPhotos.add(original('missing'));
    await copier.copyPending();
    let row = await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } });
    expect(row).toMatchObject({ driveFileId: null, driveAttempts: 1, driveError: "Couldn't download the photo from the gallery (404).", driveClaimedAt: null });

    for (let i = 1; i < MAX_DRIVE_ATTEMPTS + 2; i++) await copier.copyPending();
    row = await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } });
    expect(row.driveAttempts).toBe(MAX_DRIVE_ATTEMPTS); // stops trying
    const status = await request(app.getHttpServer()).get('/admin/google-drive').set('Authorization', token).expect(200);
    expect(status.body).toMatchObject({ failed: 1, lastError: "Couldn't download the photo from the gallery (404)." });

    google.missingPhotos.clear();
    const retry = await request(app.getHttpServer()).post('/admin/google-drive/retry').set('Authorization', token).expect(201);
    expect((retry.body as { requeued: number }).requeued).toBe(1);
    await copier.copyPending();
    expect(await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({ driveError: null, driveAttempts: 0 });
    expect((await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).driveFileId).toMatch(/^file-/);
  });

  it("gives up straight away on something that isn't an uploaded photo", async () => {
    const photo = await prisma.galleryImage.create({ data: { title: `${PREFIX} placeholder`, imageUrl: '/images/placeholder.jpg' } });
    await copier.copyPending();
    expect(await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({
      driveFileId: null, driveAttempts: MAX_DRIVE_ATTEMPTS, driveError: "This isn't an uploaded photo, so it can't be copied.",
    });
    await prisma.galleryImage.delete({ where: { id: photo.id } });
  });

  it('stops and explains when Google refuses access', async () => {
    const photo = await prisma.galleryImage.create({ data: { title: `${PREFIX} refused`, imageUrl: photoUrl('refused') } });
    google.uploadStatus = 401;
    await copier.copyPending();
    google.uploadStatus = 200;
    expect((await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).driveError)
      .toBe('Google Drive access was removed or has expired. Please disconnect and connect again.');
    await prisma.galleryImage.delete({ where: { id: photo.id } });
  });

  it('stops and explains when the wedding folder has been deleted in Drive', async () => {
    const photo = await prisma.galleryImage.create({ data: { title: `${PREFIX} gone`, imageUrl: photoUrl('gone') } });
    google.uploadStatus = 404;
    await copier.copyPending();
    google.uploadStatus = 200;
    expect(await prisma.galleryImage.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({
      driveFileId: null, driveAttempts: 1,
      driveError: 'The wedding folder in Google Drive was deleted. Disconnect and connect again to make a new one.',
    });
    await prisma.galleryImage.delete({ where: { id: photo.id } });
  });

  it('a photo a guest shares through the gallery is queued for copying', async () => {
    // (The background copier is off in tests; this checks the photo is waiting, ready to be copied.)
    const status = await request(app.getHttpServer()).get('/admin/google-drive').set('Authorization', token).expect(200);
    const waitingBefore = (status.body as { waiting: number }).waiting;
    await prisma.galleryImage.create({ data: { title: `${PREFIX} new`, imageUrl: photoUrl('new') } });
    const after = await request(app.getHttpServer()).get('/admin/google-drive').set('Authorization', token).expect(200);
    expect((after.body as { waiting: number }).waiting).toBe(waitingBefore + 1);
  });

  it("disconnects: forgets the access without cancelling it at Google (another copy of the site may use it), and copied photos stay copied", async () => {
    await request(app.getHttpServer()).delete('/admin/google-drive').set('Authorization', token).expect(204);
    expect(google.revoked).toEqual([]);
    expect(await prisma.googleDriveConnection.count()).toBe(0);
    expect(await prisma.galleryImage.count({ where: { title: { startsWith: PREFIX }, driveFileId: { startsWith: 'file-' } } })).toBeGreaterThan(0);
    // With no connection, nothing is copied.
    const count = google.uploads.length;
    await copier.copyPending();
    expect(google.uploads.length).toBe(count);
    // Disconnecting again is harmless.
    await request(app.getHttpServer()).delete('/admin/google-drive').set('Authorization', token).expect(204);
  });
});
