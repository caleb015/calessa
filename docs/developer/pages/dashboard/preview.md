# Preview

[← Developer docs](../../README.md) · Couple's view: [Preview](../../../guide/dashboard/preview.md)

**Route**: `/dashboard/preview` · **File**: `web/src/app/dashboard/preview/page.tsx`

1. On load: `POST /admin/preview-token`, then `setPreviewCookie(token)` (`lib/preview.ts`). Renewed every hour while the page is open; the token lasts 2 hours.
2. Shows the chosen public page in an `<iframe>`, with buttons for each page, Reload, and Open in new tab.
3. Shows whether the site is public, from `GET /admin/settings`.

The iframe and any new tab send the cookie, so the website forwards the token to the API. How that works: [Access → Preview](../../access.md#preview-seeing-the-site-while-its-hidden).

**Tests**: `previewApi.test.ts`, `maintenancePreview.test.tsx`; API `preview.e2e-spec.ts`.
