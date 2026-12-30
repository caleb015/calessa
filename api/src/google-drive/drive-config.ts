import { ConfigService } from '@nestjs/config';

/**
 * Google Drive settings. The endpoints default to Google's real ones; tests point them at a fake server.
 * GOOGLE_DRIVE_CLIENT_ID / _SECRET come from the couple's Google Cloud project (see the developer docs).
 */
export interface DriveConfig {
  clientId: string | undefined;
  clientSecret: string | undefined;
  redirectUri: string;
  frontendUrl: string;
  authUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  apiUrl: string;
  uploadUrl: string;
  /** Secret behind the token encryption key and the sign-in "state" check. */
  secret: string;
  /** The main Drive folder's name (see mainFolderName). */
  mainFolder: string;
}

export function driveConfig(config: ConfigService): DriveConfig {
  const get = (key: string) => config.get<string>(key) || undefined;
  return {
    clientId: get('GOOGLE_DRIVE_CLIENT_ID'),
    clientSecret: get('GOOGLE_DRIVE_CLIENT_SECRET'),
    redirectUri: get('GOOGLE_DRIVE_REDIRECT_URI') ?? 'http://localhost:3001/google-drive/callback',
    frontendUrl: get('FRONTEND_URL') ?? 'http://localhost:3000',
    authUrl: get('GOOGLE_DRIVE_AUTH_URL') ?? 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: get('GOOGLE_DRIVE_TOKEN_URL') ?? 'https://oauth2.googleapis.com/token',
    userInfoUrl: get('GOOGLE_DRIVE_USERINFO_URL') ?? 'https://openidconnect.googleapis.com/v1/userinfo',
    apiUrl: get('GOOGLE_DRIVE_API_URL') ?? 'https://www.googleapis.com/drive/v3',
    uploadUrl: get('GOOGLE_DRIVE_UPLOAD_URL') ?? 'https://www.googleapis.com/upload/drive/v3',
    secret: get('DRIVE_TOKEN_KEY') ?? get('JWT_SECRET') ?? '',
    mainFolder: mainFolderName(get('GOOGLE_DRIVE_FOLDER_NAME'), get('FRONTEND_URL')),
  };
}

/**
 * "Raissa & Caleb Wedding" for the live site. When the site runs on a computer (the website address is
 * localhost), "Raissa & Caleb Wedding (local test)", so testing never mixes with the real photos.
 * GOOGLE_DRIVE_FOLDER_NAME overrides both.
 */
export function mainFolderName(override: string | undefined, frontendUrl: string | undefined): string {
  if (override?.trim()) return override.trim();
  let host = '';
  try {
    host = new URL(frontendUrl ?? '').hostname;
  } catch {
    // no address: treat as live
  }
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local');
  return local ? `${FOLDER_NAMES.main} (local test)` : FOLDER_NAMES.main;
}

/** Only files the site creates (it can't see anything else in the Drive), plus the account's email. */
export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file', 'openid', 'email'];

export const FOLDER_NAMES = {
  main: 'Raissa & Caleb Wedding',
  before: 'Before the Wedding',
  after: 'Wedding Day & After',
};
