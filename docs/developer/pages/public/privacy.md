# Privacy

[← Developer docs](../../README.md) · Couple's view: [Privacy](../../../guide/site/privacy.md)

**Route**: `/privacy` · **File**: `web/src/app/(public)/privacy/page.tsx` (static; sections in `SECTIONS`).

What guests share, who sees it, where it's kept (Heroku, Cloudinary, the couple's Google Drive, Resend), what isn't done (no selling, ads, analytics or tracking cookies; only the invitation code is remembered in the browser), the Google Drive scope, and removal via `/contact`. It's also the privacy policy URL on the Google Auth Platform **Branding** page ([Google Drive copies](../../google-drive.md#setup-once)).

**Keep it true to the code**: update it in the same change as anything that collects new data, adds tracking, or uses another service.

**Footer**: `components/public/Footer.tsx` is a single muted "Privacy" link, added by the [public layout](layout.md) to every public page except `/rsvp` and `/rsvp/*` (they fit one screen), using the `x-pathname` header from the middleware.

**Tests**: `privacyPage.test.tsx`; browser `e2e/tests/public.spec.ts`.
