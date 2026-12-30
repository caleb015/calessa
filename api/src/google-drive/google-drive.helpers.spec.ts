import { mainFolderName } from './drive-config';
import { driveFileName, extensionOf, folderFor, manilaDay, originalPhotoUrl } from './drive-naming';
import { decryptToken, encryptToken, makeState, readState } from './secrets';

describe('folderFor: which Drive folder, by upload date', () => {
  const wedding = new Date('2027-02-12T07:00:00.000Z'); // Feb 12, 3:00 PM Manila
  it('puts photos from midnight on the wedding day (Manila) onwards in "Wedding Day & After"', () => {
    expect(folderFor(new Date('2027-02-11T16:00:00.000Z'), wedding)).toBe('after'); // Feb 12, 12:00 AM Manila
    expect(folderFor(new Date('2027-02-20T00:00:00.000Z'), wedding)).toBe('after');
  });
  it('puts earlier photos in "Before the Wedding"', () => {
    expect(folderFor(new Date('2027-02-11T15:59:59.000Z'), wedding)).toBe('before'); // Feb 11, 11:59 PM Manila
    expect(folderFor(new Date('2026-12-01T00:00:00.000Z'), wedding)).toBe('before');
  });
  it('uses "Before the Wedding" when no wedding date is set', () => {
    expect(folderFor(new Date('2030-01-01T00:00:00.000Z'), null)).toBe('before');
  });
});

describe('driveFileName', () => {
  it('names a photo by its Manila upload day, who shared it, and a number', () => {
    expect(driveFileName(new Date('2027-02-11T17:30:00.000Z'), 'Ana Cruz', 1, 'jpg')).toBe('2027-02-12 Ana Cruz 01.jpg');
    expect(driveFileName(new Date('2027-02-12T03:00:00.000Z'), null, 12, 'PNG')).toBe('2027-02-12 Our photos 12.png');
  });
  it('keeps names safe for Drive and computers', () => {
    expect(driveFileName(new Date('2027-02-12T03:00:00.000Z'), 'Ana / "Cruz"?', 3, '.heic')).toBe('2027-02-12 Ana Cruz 03.heic');
    expect(driveFileName(new Date('2027-02-12T03:00:00.000Z'), '   ', 1, '')).toBe('2027-02-12 Our photos 01.jpg');
  });
  it('uses the day in Manila, not UTC', () => {
    expect(manilaDay(new Date('2027-02-11T16:00:00.000Z'))).toBe('2027-02-12');
  });
});

describe('originalPhotoUrl', () => {
  it("removes the gallery's resizing step to get the full-size original", () => {
    expect(originalPhotoUrl('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_2400/v1/calessa/abc.jpg'))
      .toBe('https://res.cloudinary.com/demo/image/upload/v1/calessa/abc.jpg');
  });
  it('leaves addresses without a resizing step alone, including folders with underscores', () => {
    expect(originalPhotoUrl('https://res.cloudinary.com/demo/image/upload/v1/our_photos/abc.jpg')).toBe('https://res.cloudinary.com/demo/image/upload/v1/our_photos/abc.jpg');
    expect(originalPhotoUrl('https://res.cloudinary.com/demo/image/upload/our_photos/abc.jpg')).toBe('https://res.cloudinary.com/demo/image/upload/our_photos/abc.jpg');
    expect(originalPhotoUrl('https://example.com/photo.jpg')).toBe('https://example.com/photo.jpg');
  });
  it("says a non-web address (like a built-in placeholder) can't be copied", () => {
    expect(originalPhotoUrl('/images/placeholder.jpg')).toBeNull();
    expect(originalPhotoUrl('javascript:alert(1)')).toBeNull();
  });
  it('reads the file extension, or assumes jpg', () => {
    expect(extensionOf('https://x.test/a/photo.HEIC?v=1')).toBe('heic');
    expect(extensionOf('https://x.test/a/photo')).toBe('jpg');
  });
});

describe('token encryption', () => {
  it('round-trips, and never stores the token as plain text', () => {
    const sealed = encryptToken('1//refresh-token', 'secret');
    expect(sealed).not.toContain('refresh-token');
    expect(decryptToken(sealed, 'secret')).toBe('1//refresh-token');
    expect(encryptToken('1//refresh-token', 'secret')).not.toBe(sealed); // a fresh IV each time
  });
  it('refuses a wrong secret or a tampered value', () => {
    const sealed = encryptToken('1//refresh-token', 'secret');
    expect(() => decryptToken(sealed, 'other')).toThrow();
    const [iv, tag, data] = sealed.split('.');
    expect(() => decryptToken([iv, tag, `${data.slice(0, -2)}AA`].join('.'), 'secret')).toThrow();
  });
});

describe('sign-in state', () => {
  const now = Date.parse('2027-01-01T00:00:00Z');
  it("carries the admin's id for 10 minutes", () => {
    const state = makeState('admin-1', 'secret', now);
    expect(readState(state, 'secret', now + 9 * 60_000)).toBe('admin-1');
    expect(readState(state, 'secret', now + 11 * 60_000)).toBeNull();
  });
  it('refuses forged, tampered, empty or garbled states', () => {
    const state = makeState('admin-1', 'secret', now);
    expect(readState(state, 'other-secret', now)).toBeNull();
    const [payload, sig] = state.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'intruder', exp: now + 60_000 })).toString('base64url');
    expect(readState(`${forged}.${sig}`, 'secret', now)).toBeNull();
    expect(readState(`${payload}.`, 'secret', now)).toBeNull();
    expect(readState(undefined, 'secret', now)).toBeNull();
    expect(readState('not-a-state', 'secret', now)).toBeNull();
  });
});

describe('mainFolderName', () => {
  it('is the real folder for the live site', () => {
    expect(mainFolderName(undefined, 'https://raissaandcaleb.com')).toBe('Raissa & Caleb Wedding');
    expect(mainFolderName(undefined, undefined)).toBe('Raissa & Caleb Wedding');
  });
  it('is a separate test folder when the site runs on a computer', () => {
    for (const url of ['http://localhost:3000', 'http://127.0.0.1:3200', 'http://wedding.local'])
      expect(mainFolderName(undefined, url)).toBe('Raissa & Caleb Wedding (local test)');
  });
  it('can be set explicitly', () => {
    expect(mainFolderName('  Staging Photos ', 'http://localhost:3000')).toBe('Staging Photos');
    expect(mainFolderName('   ', 'https://raissaandcaleb.com')).toBe('Raissa & Caleb Wedding');
  });
});
