# Google Drive copies

[← Developer docs](README.md) · Couple's view: [Gallery → Copies in your Google Drive](../guide/dashboard/gallery.md#copies-in-your-google-drive)

Every `GalleryImage` (the couple's and guests') is copied, full size, into the couple's Google Drive. Code: `api/src/google-drive/`; dashboard: `web/src/components/dashboard/GoogleDriveCard.tsx` (Content → Gallery).

## How it works

- **Photos still go to Cloudinary first.** After a `GalleryImage` is created (`ContentService.createGalleryImage`, `GalleryUploadsService.addUploads`), `DriveCopyService.scheduleCopy()` copies waiting photos a couple of seconds later, in the background. A sweep every 5 minutes (and 15 s after start-up) catches up and retries. Neither runs under `NODE_ENV=test`; tests call `copyPending()`.
- **Copying one photo**:
  1. **Claim it** (`driveClaimedAt = now`) with one conditional update that only succeeds if it isn't copied and isn't claimed in the last 10 minutes. Another server, say the old dyno during a deploy, skips it.
  2. **Look for an earlier copy** in Drive: each file is tagged `appProperties.galleryImageId` (`PHOTO_TAG`), so a copy that reached Drive but wasn't recorded (a lost reply, a restart mid-copy) is found and recorded instead of uploaded again.
  3. Otherwise **download the original** (`originalPhotoUrl()` strips the gallery's `f_auto,q_auto,c_limit,w_2400` resizing step) and do a resumable upload into the folder from `folderFor()`, named by `driveFileName()`, tagged with the photo's id.
  4. On success: `driveFileId`, `driveCopiedAt`, `driveError = null`, claim cleared. On failure the claim is cleared too.
- **Folders**: `Raissa & Caleb Wedding/Before the Wedding` and `.../Wedding Day & After`. When the website address (`FRONTEND_URL`) is localhost, the main folder is `Raissa & Caleb Wedding (local test)`, so local testing never mixes with the real photos (`mainFolderName()`; `GOOGLE_DRIVE_FOLDER_NAME` overrides). A local connection made before this existed still points at the real folder: disconnect and connect again locally. A photo uploaded (`createdAt`) at or after midnight Manila on `WeddingSettings.weddingDate` goes in "after"; earlier, or with no wedding date, "before". Decided when copied; copies are never moved.
- **Names**: `2027-02-12 Ana Cruz 01.jpg` (Manila upload day, guest name or "Our photos", number among that uploader's photos that day, the original's extension).
- **Failures**: `driveError` (plain words) and `driveAttempts` +1. After `MAX_DRIVE_ATTEMPTS` (5) a photo waits for **Try again** (`POST /admin/google-drive/retry`, which resets attempts). A 401/400 from Google (access removed) or 404 (folder deleted) stops the run with a message asking to reconnect. A non-web address (like `/images/...`) gives up at once.
- **Never moved or deleted** by the site: deleting a gallery photo keeps the Drive file.
- **No duplicates**: the claim stops two servers copying the same photo at once (deploy overlap, or more than one dyno), and the tag lookup stops a second copy after a lost reply or a restart. Tested in `google-drive.e2e-spec.ts`, including two copiers running at the same moment.

## Connecting (OAuth)

- `POST /admin/google-drive/connect` returns Google's sign-in URL: scopes `drive.file openid email`, `access_type=offline`, `prompt=consent`, and a `state` (HMAC-signed admin id, valid 10 minutes, `secrets.ts`).
- Google redirects to `GET /google-drive/callback` (no JWT; the `state` proves who started it). It exchanges the code, gets the account email, **finds or creates** the folders (`drive.file` can see the site's own earlier folders, so reconnecting reuses them), saves `GoogleDriveConnection` with the refresh token **encrypted** (AES-256-GCM, key from `DRIVE_TOKEN_KEY` or else `JWT_SECRET`), and redirects to `/dashboard/content?tab=gallery&drive=connected|cancelled|error`.
- Access tokens are refreshed from the refresh token as needed (cached in memory).
- `DELETE /admin/google-drive` deletes the row (the site forgets its access); copied photos keep their `driveFileId`. It deliberately **doesn't revoke at Google**: the live site and a local copy share one Google account and client, and revoking can cancel the app's access for the whole account, cutting off the other copy. To remove access completely, the couple removes the app at myaccount.google.com/permissions (then every copy must reconnect).
- Service accounts can't be used: they have no storage in a personal Gmail Drive.

## Setup (once)

1. Google Cloud Console: create a project, enable **Google Drive API**.
2. **Google Auth Platform** (OAuth consent screen): External.
   - **Data Access**: add `https://www.googleapis.com/auth/drive.file` (filter for `drive.file`, or paste it under "Manually add scopes"), plus `.../auth/userinfo.email` and `openid`. Nothing broader.
   - **Branding**: home page `https://raissaandcaleb.com`, privacy policy `https://raissaandcaleb.com/privacy` ([Privacy page](pages/public/privacy.md)), authorized domain `raissaandcaleb.com`. **No logo**: uploading one makes Google require brand verification.
   - **Audience → Publish app** ("In production"). It's greyed out until Branding has the home page and privacy links. In "Testing", refresh tokens expire after 7 days and copying stops.
3. **Clients → Create client → Web application**, redirect URIs `https://api.raissaandcaleb.com/google-drive/callback` and `http://localhost:3001/google-drive/callback`.
4. Config vars on `calessa-api` (and `api/.env` locally): `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REDIRECT_URI` (`https://api.raissaandcaleb.com/google-drive/callback` in production; defaults to the localhost one). Optional `DRIVE_TOKEN_KEY` (otherwise `JWT_SECRET` is used; changing whichever is used means reconnecting).
5. The couple presses **Connect Google Drive**. Google may say the app is unverified (fine for a private app using `drive.file`).

Without the client settings, the card says copying "isn't set up on the server yet" and nothing is copied.

## Status

`GET /admin/google-drive` → `{ configured, connected, accountEmail, folderUrl, copied, waiting, failed, lastError }`. The card refreshes it every 15 s while photos are waiting. The `?drive=connected|cancelled|error` message is shown once: the card removes `drive` from the address (`history.replaceState`), hides it on any action, and never shows "connected" while the status says otherwise.

## Tests

API: `google-drive.helpers.spec.ts` (folders, names, original URLs, encryption, state), `content.service.spec.ts`; end-to-end `google-drive.e2e-spec.ts` runs the whole flow against a fake Google and photo host (all endpoints are configurable: `GOOGLE_DRIVE_AUTH_URL`, `_TOKEN_URL`, `_USERINFO_URL`, `_API_URL`, `_UPLOAD_URL`). Website: `googleDriveCard.test.tsx`. Browser: `dashboard.spec.ts` ("Copying photos to Google Drive").
