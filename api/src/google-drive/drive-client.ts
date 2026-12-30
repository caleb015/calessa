import { DriveConfig } from './drive-config';

/** The hidden label on each copied photo in Drive: its gallery photo's id (only this site can see it). */
export const PHOTO_TAG = 'galleryImageId';

/** A problem talking to Google, worded for the couple. `status` is Google's HTTP status, if any. */
export class DriveError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

async function json<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    throw new DriveError(`Google Drive refused to ${what} (${res.status})${detail ? `: ${detail}` : ''}`, res.status);
  }
  return (await res.json()) as T;
}

/**
 * The few Google calls the site needs, made directly with fetch (no Google SDK): sign-in, folders,
 * uploads. Every address comes from DriveConfig, so tests can use a fake Google.
 */
export class DriveClient {
  constructor(private readonly cfg: DriveConfig) {}

  /** Google's sign-in page, asking for drive.file and the account's email. */
  authorizeUrl(state: string, scopes: string[]): string {
    const url = new URL(this.cfg.authUrl);
    url.search = new URLSearchParams({
      client_id: this.cfg.clientId ?? '',
      redirect_uri: this.cfg.redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      access_type: 'offline', // a refresh token, so copying keeps working without signing in again
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    }).toString();
    return url.toString();
  }

  private tokenRequest(params: Record<string, string>) {
    return fetch(this.cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.cfg.clientId ?? '', client_secret: this.cfg.clientSecret ?? '', ...params }),
    });
  }

  async exchangeCode(code: string): Promise<{ accessToken: string; refreshToken: string | undefined; expiresIn: number }> {
    const t = await json<{ access_token: string; refresh_token?: string; expires_in?: number }>(
      await this.tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: this.cfg.redirectUri }), 'finish signing in',
    );
    return { accessToken: t.access_token, refreshToken: t.refresh_token, expiresIn: t.expires_in ?? 3600 };
  }

  async refresh(refreshToken: string): Promise<{ accessToken: string; expiresIn: number }> {
    const t = await json<{ access_token: string; expires_in?: number }>(
      await this.tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' }), 'renew access',
    );
    return { accessToken: t.access_token, expiresIn: t.expires_in ?? 3600 };
  }


  async accountEmail(accessToken: string): Promise<string | null> {
    const res = await fetch(this.cfg.userInfoUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
    return res.ok ? (((await res.json()) as { email?: string }).email ?? null) : null;
  }

  /**
   * A folder the site made earlier with this name (drive.file only sees the site's own files), so
   * connecting again reuses it instead of making a second one. Null if there isn't one.
   */
  async findFolder(accessToken: string, name: string, parentId?: string): Promise<string | null> {
    const escaped = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const q = [`name = '${escaped}'`, "mimeType = 'application/vnd.google-apps.folder'", 'trashed = false', ...(parentId ? [`'${parentId}' in parents`] : [])].join(' and ');
    const res = await fetch(`${this.cfg.apiUrl}/files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return (await json<{ files: { id: string }[] }>(res, 'look for the wedding folder')).files[0]?.id ?? null;
  }

  async createFolder(accessToken: string, name: string, parentId?: string): Promise<string> {
    const res = await fetch(`${this.cfg.apiUrl}/files?fields=id`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parentId && { parents: [parentId] }) }),
    });
    return (await json<{ id: string }>(res, `create the folder "${name}"`)).id;
  }

  /**
   * The Drive file already holding this gallery photo, if an earlier copy reached Drive (say the reply
   * was lost or the server restarted before it was recorded). Files are tagged with the photo's id.
   */
  async findPhotoFile(accessToken: string, galleryImageId: string): Promise<string | null> {
    const q = `appProperties has { key='${PHOTO_TAG}' and value='${galleryImageId.replace(/[^A-Za-z0-9-]/g, '')}' } and trashed = false`;
    const res = await fetch(`${this.cfg.apiUrl}/files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return (await json<{ files: { id: string }[] }>(res, 'check for an earlier copy')).files[0]?.id ?? null;
  }

  /**
   * Uploads a file into a folder (resumable upload: works for any size), tagged with the gallery photo's
   * id so it can be found again. Returns the new file's id.
   */
  async uploadFile(accessToken: string, folderId: string, name: string, contentType: string, body: Buffer, galleryImageId?: string): Promise<string> {
    const start = await fetch(`${this.cfg.uploadUrl}/files?uploadType=resumable&fields=id`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': contentType,
        'X-Upload-Content-Length': String(body.length),
      },
      body: JSON.stringify({ name, parents: [folderId], ...(galleryImageId && { appProperties: { [PHOTO_TAG]: galleryImageId } }) }),
    });
    if (!start.ok) await json(start, 'start the upload');
    const location = start.headers.get('location');
    if (!location) throw new DriveError('Google Drive didn\'t say where to upload the photo');
    const res = await fetch(location, { method: 'PUT', headers: { 'Content-Type': contentType }, body: new Uint8Array(body) });
    return (await json<{ id: string }>(res, 'save the photo')).id;
  }
}
