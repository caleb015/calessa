# Settings

[← Developer docs](../../README.md) · Couple's view: [Settings](../../../guide/dashboard/settings.md)

**Route**: `/dashboard/settings` · **File**: `web/src/app/dashboard/settings/page.tsx`

**Data**: `GET /admin/settings` (creates the row if missing) and `PATCH /admin/settings` (`UpdateWeddingSettingsDto`). Fields: see [`WeddingSettings`](../../data-model.md#weddingsettings-single-row).

## How the page works

- One form for the whole page, with sections in `SECTIONS` (the jump links): Site visibility, The couple & dates, Homepage, RSVP page, Look & feel, Fonts, Browser tab & sharing, Other features.
- It tracks `saved` against `form`. `dirty` compares the two without `id` and timestamps, and shows "Unsaved changes" and the `FloatingSaveButton`.
- **Uploads block saving**: each photo field reports its upload state, and the button reads "Waiting for upload…" until all finish.
- **After saving**, the response becomes the new `saved`. Anything typed while the save was in flight stays as an unsaved change rather than being overwritten.
- Field helpers: `text`, `photo` (URL box, `ImageUploadButton` and `ImagePreview`), `toggle`, `percent` (number or null), and `heroTextOffset` (validated against `HERO_TEXT_OFFSET`).
- Colours use `ColorInput`, showing each default from `THEME_COLORS`; an empty value means the CSS default.
- Fonts use `components/dashboard/FontSettings.tsx`, one card per role in `lib/fonts.ts`. A role can be a Google family name, previewed after typing pauses, or an uploaded file (`lib/fontUpload.ts`, stored in `calessa/fonts` on Cloudinary). Names must be letters, numbers, spaces and hyphens.
- Dates use `toLocalDateTimeInput()` / `fromLocalDateTimeInput()`.

**Tests**: `settingsSaving.test.tsx`, `homepagePhotoSettings.test.tsx`, `siteFonts.test.tsx`, `rsvpHeading.test.tsx`, `rsvpBackground.test.tsx`, `imageUpload.test.tsx`; API `wedding-settings.e2e-spec.ts`.
