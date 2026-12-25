# Slideshow

[← Developer docs](../../README.md) · Couple's view: [Slideshow](../../../guide/dashboard/slideshow.md)

**Route**: `/dashboard/slideshow` · **File**: `web/src/app/dashboard/slideshow/page.tsx`, with the ordering logic in [`web/src/lib/slideshow.ts`](../../../../web/src/lib/slideshow.ts)

- **Data**: `GET /admin/gallery`, refreshed every 30 seconds (`REFRESH_MS`). Only published photos with an image become slides (`toSlides()`), captioned "Shared by (name)" for guest photos, or else the title.
- **Order** (`SlideshowQueue`):
  - Photos present at the start form a pool, shown in shuffled rounds, each photo once per round and never the same one twice in a row.
  - Photos that appear later are queued and shown next, oldest first, then join the pool.
  - Deleted or unpublished photos drop out straight away.
- **Display**: two layers crossfade over 2 seconds (`FADE_MS`), each with a slow zoom or drift (`MOTIONS`, keyframes in `globals.css`). The next image is fully decoded before the fade starts.
- **Controls**: interval (5, 8, 12 or 20 s), Pause/Play, Next, Full screen (Fullscreen API). In full screen, the controls and cursor hide after 3 seconds of no movement.

**Tests**: `slideshow.test.tsx`.
