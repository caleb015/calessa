# Homepage

[← Developer docs](../../README.md) · Couple's view: [Homepage](../../../guide/site/homepage.md)

**Route**: `/` · **File**: `web/src/app/(public)/page.tsx` (server component)

## Data

Fetched in parallel; each falls back to empty on failure:

| Call | Used for |
|---|---|
| `GET /public/settings` | Names, date, hero settings, welcome, banner photo, monogram |
| `GET /public/events` | Event highlights (`showOnHomepage`) |
| `GET /public/story` | Story peek: the first three items with an `imageUrl` |
| `GET /public/gallery/homepage` | The first page of Moments photos, the total and a shuffle `seed` |

## Sections

Hero → Countdown → Welcome → Story peek → Moments → Event highlights → RSVP banner. The story peek, Moments and highlights are left out when empty.

**Hero**:
- The height is `heroImageHeight` vh.
- The photo is moved with a CSS transform, not `object-position`, because percentages behave predictably that way. `heroImageLayout()` in the page file works it out.
- With `heroMobileImageUrl` set, `HeroPicture` serves a separate phone photo through `<picture>`, so phones download only theirs. The phone offset then applies to phones, and the desktop offsets to larger screens.
- Text placement comes from `heroTextPlacement(settings)` in `lib/heroText.ts`: the alignment, a sideways offset from tablet width up, and up/down offsets with a phone override. Offsets accept `px` or `%`; a bare number is read as pixels (`HERO_TEXT_OFFSET` regex).
- Colours come from `--overlay-text` and `--overlay-scrim`; the names use the `font-hero` font.
- Dates are formatted in `Asia/Manila`.

**Moments** (`components/public/MomentsSlider.tsx`): a row that drifts slowly by itself and can be swiped, dragged, scrolled or stepped with arrows. It pauses drifting after interaction. Further photos are fetched from `/public/gallery/homepage?offset&limit&seed` as it moves; the `seed` keeps a shuffled order stable during one visit when `homepageGalleryShuffle` is on. Each photo's shape is learned as it loads, through a **stable** ref callback per photo (`shapeRefs`, made again only when the photo list changes): a new callback on every render made React call it after every render, and for photos already in the browser's cache that updated state and rendered again, an endless loop (React error #185) on a return visit.

**Images** go through `optimizedImageUrl()` in `lib/upload.ts`.

**Tests**: `homePage.test.tsx`, `homepagePhotoSettings.test.tsx`, `momentsSlider.test.tsx`, `galleryScale.test.tsx`.
