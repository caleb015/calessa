# Image and font uploads

[← Developer docs](README.md)

Files never pass through the API. Browsers upload straight to **Cloudinary**, using a short-lived signature from the API, so the Cloudinary secret (in `CLOUDINARY_URL` on the API) never reaches the browser.

## Dashboard uploads

1. `ImageUploadButton` (or the font uploader, or Content's **Upload photos**) asks `POST /admin/uploads/signature` for a signature.
2. The browser posts the file to Cloudinary with that signature. Helpers are in [`web/src/lib/upload.ts`](../../web/src/lib/upload.ts) and `fontUpload.ts`.
3. The returned `secure_url` goes into the form field, and is saved with the rest of the form.

| | Folder | Allowed |
|---|---|---|
| Images | `calessa` | jpg, jpeg, png, webp, gif, avif, heic, heif; up to 10 MB each (`MAX_UPLOAD_MB`) |
| Fonts | `calessa/fonts` | woff2, woff, ttf, otf |

While an upload is running, forms wait for it before saving (the button shows "Waiting for upload…").

## Serving images

The site saves Cloudinary's original URL and asks for resized versions when displaying it:

- `optimizedImageUrl()`: a compressed copy in the best format for the browser, at most 2400px wide.
- `thumbnailUrl()`: small square thumbnails for the dashboard.
- `backdropUrl()`: a heavily blurred still, for soft backgrounds.

Non-Cloudinary URLs (pasted links, `/images/...` files in `web/public`) pass through unchanged.

## Guest photo sharing

Guests upload from `/gallery/upload` (`GuestPhotoUpload`), identified by their invitation code:

1. `POST /public/gallery-uploads/verify` checks the code. It returns 404 for an unknown code and 403 if sharing is switched off.
2. `POST /public/gallery-uploads/signature` returns a signature for the `calessa/guest-uploads` folder.
3. The browser uploads each photo to Cloudinary.
4. `POST /public/gallery-uploads` records them as `GalleryImage` rows with `guestId` set. The API checks each one really exists in Cloudinary first, so a guest can't record arbitrary URLs.

**Limits**: 30 photos per request (`MAX_PHOTOS_PER_UPLOAD`) and 200 per guest (`MAX_PHOTOS_PER_GUEST`), in `gallery-settings.defaults.ts`. Photos already recorded (same URL, for example from a double submit) are skipped.

**Approval**: when `GallerySettings.requireApproval` is on (the default), guest photos are created unpublished and appear under "Pending approval" in Content → Gallery. Guest photos are never put on the homepage automatically.

The original design notes are in [GALLERY_UPLOADS.md](../GALLERY_UPLOADS.md). Where they differ from the code, the code is right; for example, there is no `gallery-submissions` module.
