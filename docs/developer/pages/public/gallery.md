# Gallery

[← Developer docs](../../README.md) · Couple's view: [Gallery](../../../guide/site/gallery.md)

## `/gallery`

**File**: `web/src/app/(public)/gallery/page.tsx` (server component)

| Call | Used for |
|---|---|
| `GET /public/gallery/page` | The first page of published photos and the total |
| `GET /public/gallery-settings` | Whether to show the sharing card, and its wording |

- **`GalleryGrid`**: square thumbnails (`thumbnailUrl()`), with more pages fetched from `/public/gallery/page?offset&limit` as the visitor scrolls, so a large gallery only downloads what's seen. The lightbox shows a screen-sized copy with previous/next. Guest photos are credited "Shared by (name)".
- **`GalleryShareCard`**: shown when `uploadsEnabled`; links to `/gallery/upload`.

## `/gallery/upload`

**File**: `web/src/app/(public)/gallery/upload/page.tsx`. Renders `GuestPhotoUpload` when sharing is on, otherwise "Photo sharing is closed right now."

**`GuestPhotoUpload`**:
1. The guest enters their invitation code, pre-filled if remembered from the RSVP page. It's checked with `POST /public/gallery-uploads/verify`.
2. They choose photos. Files over the size limit or of the wrong type are marked in red and must be removed.
3. For each photo: get a signature, upload to Cloudinary (a few at a time), then record them all with `POST /public/gallery-uploads`.
4. "Thank you for sharing!", with links to share more or view the gallery.

Details of the flow, limits and approval: [Image and font uploads](../../uploads.md#guest-photo-sharing).

**Tests**: `galleryUploads.test.tsx`, `galleryScale.test.tsx`; API `gallery-uploads` specs and `gallery-uploads.e2e-spec.ts`.
