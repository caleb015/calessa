const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000; // Asia/Manila is UTC+8 all year
const DAY_MS = 24 * 60 * 60 * 1000;

/** "2027-02-12": the calendar day in Manila. */
export function manilaDay(d: Date): string {
  return new Date(d.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Midnight at the start of a day in Manila, as a moment in time. */
export function manilaMidnight(d: Date): number {
  return Math.floor((d.getTime() + MANILA_OFFSET_MS) / DAY_MS) * DAY_MS - MANILA_OFFSET_MS;
}

/**
 * Which folder a photo goes in, by when it was uploaded: from midnight (Manila) on the wedding day it's
 * "after"; before that, or with no wedding date set, "before".
 */
export function folderFor(uploadedAt: Date, weddingDate: Date | null | undefined): 'before' | 'after' {
  if (!weddingDate) return 'before';
  return uploadedAt.getTime() >= manilaMidnight(weddingDate) ? 'after' : 'before';
}

/** Characters Drive and most computers dislike in file names become spaces. */
const safe = (text: string) => text.replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();

/** "2027-02-12 Ana Cruz 01.jpg", or "2027-02-12 Our photos 01.jpg" for the couple's own uploads. */
export function driveFileName(uploadedAt: Date, uploader: string | null | undefined, number: number, extension: string): string {
  const who = safe(uploader ?? '') || 'Our photos';
  const ext = safe(extension).toLowerCase().replace(/^\.+/, '') || 'jpg';
  return `${manilaDay(uploadedAt)} ${who} ${String(number).padStart(2, '0')}.${ext}`;
}

/**
 * The original, full-size file behind a gallery photo's address. Uploaded photos are stored with
 * Cloudinary's resizing step in the address ("…/image/upload/f_auto,q_auto,c_limit,w_2400/…");
 * removing it gives the original. Other web addresses are used as they are; anything else isn't a photo
 * that can be copied (null).
 */
export function originalPhotoUrl(imageUrl: string): string | null {
  if (!/^https?:\/\//i.test(imageUrl)) return null;
  // A resizing step is one path segment of comma-separated "key_value" instructions with at least one
  // comma (the site's is "f_auto,q_auto,c_limit,w_2400"), so a folder like "our_photos" is never removed.
  return imageUrl.replace(/\/image\/upload\/([^/]+)\//, (whole, segment: string) =>
    segment.includes(',') && segment.split(',').every(part => /^[a-z]{1,3}_[^,]+$/.test(part)) ? '/image/upload/' : whole,
  );
}

/** The file extension from an address ("…/photo.HEIC?x" → "heic"), or "jpg". */
export function extensionOf(url: string): string {
  const match = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(new URL(url).pathname);
  return match ? match[1].toLowerCase() : 'jpg';
}
