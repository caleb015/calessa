import { existsSync } from 'fs';
import { join } from 'path';
import { generateMetadata } from '@/app/layout';
import { LINK_PREVIEW_IMAGE } from '@/lib/linkPreview';
import { publicApi } from '@/lib/api';

jest.mock('next/font/google', () => {
  const font = () => ({ variable: 'font' });
  return { Geist: font, Geist_Mono: font, Playfair_Display: font };
});
jest.mock('@/lib/api', () => ({ publicApi: { getSettings: jest.fn() } }));
const getSettings = publicApi.getSettings as jest.Mock;
// The page address the middleware passes along; null means "not during a page request".
let viewing: string | null = null;
jest.mock('next/headers', () => ({
  headers: async () => {
    if (viewing === null) throw new Error('outside a request');
    return new Headers({ 'x-pathname': viewing });
  },
}));

beforeEach(() => { getSettings.mockReset(); viewing = null; delete process.env.FACEBOOK_APP_ID; });

describe('Link previews (Messenger, Facebook, iMessage…)', () => {
  it('has the preview picture in the site\'s files', () => {
    expect(LINK_PREVIEW_IMAGE).toBe('/images/link-preview.jpg');
    expect(existsSync(join(__dirname, '../../public', LINK_PREVIEW_IMAGE))).toBe(true);
  });

  it('shows the preview picture, the couple and the Browser Tab title and description', async () => {
    getSettings.mockResolvedValue({
      coupleNameA: 'Raissa', coupleNameB: 'Caleb',
      siteTitle: 'Raissa & Caleb · February 12, 2027', siteDescription: 'Join us in Antipolo.',
    });
    const meta = await generateMetadata();
    expect(meta.title).toBe('Raissa & Caleb · February 12, 2027');
    expect(meta.description).toBe('Join us in Antipolo.');
    expect(meta.openGraph).toMatchObject({
      type: 'website', siteName: 'Raissa & Caleb', title: 'Raissa & Caleb · February 12, 2027', description: 'Join us in Antipolo.',
      images: [{ url: LINK_PREVIEW_IMAGE, width: 1200, height: 630, alt: 'Raissa & Caleb' }],
    });
    expect(meta.twitter).toMatchObject({ card: 'summary_large_image', images: [LINK_PREVIEW_IMAGE] });
    // The site's own picture becomes a full link for the crawlers.
    expect(meta.metadataBase?.toString()).toBe('https://raissaandcaleb.com/');
  });

  it('falls back to the usual title and description when Settings leave them empty', async () => {
    getSettings.mockResolvedValue({ coupleNameA: 'Raissa', coupleNameB: 'Caleb', siteTitle: '  ', siteDescription: null });
    const meta = await generateMetadata();
    expect(meta.title).toBe(process.env.NEXT_PUBLIC_APP_NAME || 'Caleb & Raissa');
    expect(meta.description).toBe('Join us as we celebrate our wedding day.');
  });

  it('still gives a preview while the site is private (the tags come with every page, Under Maintenance included)', async () => {
    getSettings.mockResolvedValue({ isPublic: false, coupleNameA: 'Raissa', coupleNameB: 'Caleb' });
    const meta = await generateMetadata();
    expect(meta.openGraph?.images).toEqual([expect.objectContaining({ url: LINK_PREVIEW_IMAGE })]);
  });

  it('still gives a preview if the settings can\'t be loaded', async () => {
    getSettings.mockRejectedValue(new Error('down'));
    const meta = await generateMetadata();
    expect(meta.openGraph).toMatchObject({ siteName: 'Caleb & Raissa', images: [expect.objectContaining({ url: LINK_PREVIEW_IMAGE })] });
  });

  it("gives each page its own address as og:url, so Facebook shows the preview for the link that was shared", async () => {
    getSettings.mockResolvedValue({});
    viewing = '/rsvp/ABCD1234';
    expect((await generateMetadata()).openGraph).toMatchObject({ url: 'https://raissaandcaleb.com/rsvp/ABCD1234' });
    viewing = '/';
    expect((await generateMetadata()).openGraph).toMatchObject({ url: 'https://raissaandcaleb.com/' });
    viewing = null; // outside a page request: the homepage
    expect((await generateMetadata()).openGraph).toMatchObject({ url: 'https://raissaandcaleb.com/' });
  });

  it('keeps og:url on this site, whatever odd address is passed along', async () => {
    getSettings.mockResolvedValue({});
    for (const odd of ['//evil.example/x', '///evil.example', '/\\evil.example']) {
      viewing = odd;
      expect(new URL((await generateMetadata()).openGraph!.url as string).host).toBe('raissaandcaleb.com');
    }
    viewing = 'https://evil.example/'; // not a path at all: the homepage
    expect((await generateMetadata()).openGraph).toMatchObject({ url: 'https://raissaandcaleb.com/' });
    viewing = '/details?ref=fb';
    expect((await generateMetadata()).openGraph).toMatchObject({ url: 'https://raissaandcaleb.com/details' });
  });

  it('names the Facebook app (fb:app_id) when the site has one, and leaves it out otherwise', async () => {
    getSettings.mockResolvedValue({});
    expect((await generateMetadata()).facebook).toBeUndefined();
    process.env.FACEBOOK_APP_ID = '1234567890';
    expect((await generateMetadata()).facebook).toEqual({ appId: '1234567890' });
  });
});
