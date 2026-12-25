# Details

[← Developer docs](../../README.md) · Couple's view: [Details](../../../guide/site/details.md)

**Route**: `/details` · **File**: `web/src/app/(public)/details/page.tsx` (server component)

## Data

| Call | Used for |
|---|---|
| `GET /public/details-page` | Header, CTA, and the dress code with its guidelines, with defaults filled in by the API (`details-page.defaults.ts`). Falls back to a built-in `FALLBACK` if the call fails. |
| `GET /public/events` | One card per event |
| `GET /public/settings` | The wedding date for the header |

## Components (`components/public/details/`)

| Component | Shows |
|---|---|
| `DetailsHeader` | Eyebrow, title, date, location, and `AddToCalendar` (links to `/public/calendar.ics`) when `showAddToCalendar` is on |
| `EventCard` | Tagline, title, venue, address, times, notes, map link |
| `DressCode`, `DressCodePhotos`, `BrushSwatch` | The dress code section, only when `DressCode.enabled`: intro, colour palette as brush strokes, photos, and guidelines with their photos |
| `DetailsCta` | The banner linking to `/schedule`, when `ctaEnabled` |

The `.ics` file is built by `renderIcs()` in `api/src/details-page/calendar.ts` from the wedding date, event times and the Details location.

**Tests**: `detailsPage.test.tsx`, `dressCodePhotos.test.tsx`; API: `details-page` specs and `details-page.e2e-spec.ts`.
