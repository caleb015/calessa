import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const key = (secret: string) => createHash('sha256').update(`google-drive-token:${secret}`).digest();

/** Encrypts the refresh token for the database (AES-256-GCM): "iv.tag.data", base64url. */
export function encryptToken(token: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv);
  const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(b => b.toString('base64url')).join('.');
}

export function decryptToken(sealed: string, secret: string): string {
  const [iv, tag, data] = sealed.split('.').map(p => Buffer.from(p, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', key(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

const sign = (payload: string, secret: string) => createHmac('sha256', `google-drive-state:${secret}`).update(payload).digest('base64url');

/** The "state" sent through Google's sign-in, proving the callback was started by a logged-in admin. */
export function makeState(userId: string, secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: now + 10 * 60_000, n: randomBytes(8).toString('hex') })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** The admin's id, or null if the state is forged, tampered with, or older than 10 minutes. */
export function readState(state: string | undefined, secret: string, now = Date.now()): string | null {
  const [payload, signature] = (state ?? '').split('.');
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { sub, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string; exp?: number };
    return sub && exp && exp > now ? sub : null;
  } catch {
    return null;
  }
}
