# API reference

[← Developer docs](README.md)

Base URL: `https://api.raissaandcaleb.com` in production, `http://localhost:3001` locally.

- **Admin** routes need `Authorization: Bearer <JWT>` (`JwtAuthGuard`). Without it they return 401.
- **Public** routes need no login. Most run through `PreviewGuard`, which never blocks a request but notes whether it carries a valid preview token (header `x-preview-token`). See [Access](access.md).
- Bodies are validated by class-validator DTOs in each module's `dto/` folder. Unknown fields are rejected with 400.
- Delete routes return 204.

## Public

| Method | Route | Returns |
|---|---|---|
| GET | `/public/settings` | Site settings for rendering. While the site is hidden (and not previewing), only a few fields come back, so the website can show Under Maintenance. Includes `preview: true` when previewing. |
| GET | `/public/story` | Published story items |
| GET | `/public/events` | Events |
| GET | `/public/schedule` | Published schedule items |
| GET | `/public/faqs` | Published FAQs |
| GET | `/public/contact` | Published contacts |
| GET | `/public/gallery` | Published gallery images |
| GET | `/public/gallery/page?offset&limit` | One page of published images and the total, for the gallery grid |
| GET | `/public/gallery/homepage?offset&limit&seed` | Published images marked for the homepage. `seed` keeps one visit's shuffle order stable across pages. |
| GET | `/public/details-page` | Details page header, CTA and dress code, with defaults filled in |
| GET | `/public/calendar.ics` | A calendar file for the wedding (`wedding.ics`). 404 if there is no wedding date or event times yet; 503 while the site is hidden, even when previewing. |
| GET | `/public/gallery-settings` | Whether guest uploads are on, plus the card wording |
| POST | `/public/gallery-uploads/verify` | Checks an invitation code before a guest uploads photos |
| POST | `/public/gallery-uploads/signature` | A Cloudinary upload signature for a guest, by code |
| POST | `/public/gallery-uploads` | Records a guest's uploaded photos (after verifying each with Cloudinary) |
| GET | `/public/rsvp/:code` | The guest for that code, with minimal fields only, their RSVP, and their household (plus ones with their answers, and `addedByYou` for each) |
| POST | `/public/rsvp/:code` | Submits or updates the RSVP, optionally with `household` answers |

Codes are matched in any case and with spaces trimmed (`guestIdForCode()` in `guests/codes.ts`): an exact match first, then a case-insensitive one, so a link typed in lower case still works. `GET /public/settings` includes `rsvpDeadline`, shown on the RSVP page.

Content, RSVP and upload routes return **503** "The website is not currently available" while the site is hidden, unless previewing.

### `POST /public/rsvp/:code` rules
Body: `SubmitRsvpDto` with `status`, `attendeeCount`, `email` (trimmed; required only when someone is coming, see below), optional `phone`, `plusOneName`, `mealPreference`, `dietaryRestrictions`, `message`, `songRequest`, and `household: [{ guestId, status, dietaryRestrictions? }]`.

| Response | When |
|---|---|
| 404 | The code isn't found |
| 422 "RSVPs are currently closed" | `isRsvpEnabled` is off |
| 422 "The RSVP deadline has passed" | It's after `rsvpDeadline` |
| 400 "Please enter a valid email address" | The email is missing while the guest or any `household` answer is `ATTENDING` or `MAYBE` (`someoneComing()` in `submit-rsvp.dto.ts`), or an email is given that isn't valid. When everyone in the submission declines, the email may be blank or left out. A blank email counts as not given (`blankToUndefined()`), so it never clears an email already saved on the RSVP. |
| 400 | Maybe isn't allowed; attending with fewer than 1 attendee; `attendeeCount` is over `allowedPartySize`; a plus-one name is given without `plusOneAllowed`; a household member isn't in this guest's party, or is answered twice |

**Plus-one name**: when `plusOneName` is given and the guest is `ATTENDING` or `MAYBE`, `plusOneFromName()` (`api/src/rsvp/plus-one-from-name.ts`) creates a `Guest` with `plusOneOfId` = the guest, the guest's `group`, a new invitation code, and an RSVP with the guest's status and `attendeeCount` 1. Nobody is added when someone on the guest's invitation already has that name (case and spaces ignored), so resubmitting is safe. `plusOneName` is still stored on the guest's own RSVP.

The new guest gets `addedById` = the guest. **Added guests follow the guest who added them** (`followTheGuestWhoAdded()`, same file): when the guest's status becomes `DECLINED`, every guest with their `addedById` is upserted to `DECLINED` (attendeeCount 0), overriding any `household` answer for them; when it changes from `DECLINED` to `ATTENDING` or `MAYBE`, they get that status (attendeeCount 1) unless this submission answers for them. Other changes leave them alone.

**One per guest**: once a guest has any guest with their `addedById`, a `plusOneName` that isn't already on their invitation is refused with 400 "You've already added a plus one. To change who you're bringing, please contact us." and nothing is saved. The same name again is fine (nothing to add). `PATCH /admin/guests/:id` with a `plusOneOfId` different from the guest's `addedById` clears `addedById`, so a guest the couple unlinks or moves stops following.

**Contact details**: a non-blank `email` or `phone` fills the guest's profile only where it's empty (`fillEmptyContactDetails()` in `rsvp/contact-details.ts`, a conditional `updateMany` so it never overwrites).

The guest's RSVP, the household answers, any new plus one, the follow-up changes and the contact details are saved in one transaction. Household members get `attendeeCount` 1, or 0 when declined. Household members not included keep their current answer.

## Admin: guests and RSVPs

| Method | Route | Notes |
|---|---|---|
| GET | `/admin/guests` | All guests with RSVP, `plusOneOf`, `plusOnes`, and `seatingAssignment` (`seatLabel` and the table's `id`, `tableNumber`, `name`; `null` when not seated) |
| POST | `/admin/guests` | `CreateGuestDto`. Blank optional fields are ignored; a code is generated if not given. |
| POST | `/admin/guests/bulk` | `{ guests: BulkGuestRowDto[] }`, which may include `plusOneOfName`. Returns `{ created, skipped, errors: [{ row, name, reason }] }`. One bad row doesn't stop the rest. |
| GET | `/admin/guests/:id` | Guest with RSVP, seat, `plusOneOf`, `plusOnes` |
| PATCH | `/admin/guests/:id` | `UpdateGuestDto`. Blank optional fields clear the value; a blank name or code is refused; 409 if the code is taken; 400 for plus-one loops. |
| POST | `/admin/guests/:id/send-invitation` | Sends the invitation email. 400 if the guest has no email; 503 if Resend isn't configured. |
| DELETE | `/admin/guests/:id` | Cascades to RSVP and seat; plus ones and photos are kept |
| GET | `/admin/rsvps` | All RSVPs with their guest and `plusOneOf` |
| GET | `/admin/rsvps/:id` | |
| PATCH | `/admin/rsvps/:id` | `AdminUpdateRsvpDto`. Blank fields clear. Applies the same follow rule to guests this guest added, in one transaction, and returns the RSVP plus `alsoUpdated: [{ id, primaryName, status }]`. |
| DELETE | `/admin/rsvps/:id` | |
| GET | `/admin/summary` | Overview numbers, meal counts, 10 most recent RSVPs |
| GET | `/admin/export/guests.csv` | Guest list CSV |
| GET | `/admin/export/rsvps.csv` | RSVPs CSV |

Both exports go through `csvCell()` in `admin.service.ts`: every cell is quoted, and text starting with `=`, `+`, `-`, `@`, a tab or a line break gets a leading apostrophe, so spreadsheet apps don't run guest-typed text as a formula (CSV injection).

## Admin: settings and content

| Method | Route | Notes |
|---|---|---|
| GET, PATCH | `/admin/settings` | `WeddingSettings`. GET creates the row with defaults if missing. |
| GET, PATCH | `/admin/invite-email` | Invitation email fields, defaults and placeholder list |
| POST | `/admin/invite-email/preview` | Renders the email for a sample guest from unsaved fields |
| GET, PATCH | `/admin/details-page` | Details page header and CTA |
| GET, PATCH | `/admin/dress-code` | Dress code section settings |
| CRUD | `/admin/dress-code-guidelines[/:id]` | |
| GET, PATCH | `/admin/gallery-settings` | Guest photo sharing settings |
| GET | `/admin/google-drive` | Drive copy status: `configured`, `connected`, `accountEmail`, `folderUrl`, `copied`, `waiting`, `failed`, `lastError` |
| POST | `/admin/google-drive/connect` | `{ url }`: Google's sign-in page (503 if the client settings are missing) |
| POST | `/admin/google-drive/retry` | Puts photos that couldn't be copied back in the queue: `{ requeued }` |
| DELETE | `/admin/google-drive` | Disconnects (revokes at Google). 204 |
| GET | `/google-drive/callback` | Public. Google's redirect after signing in; checks the signed `state`, saves the connection, redirects to the dashboard. See [Google Drive copies](google-drive.md) |
| CRUD | `/admin/events[/:id]` | |
| CRUD | `/admin/schedule[/:id]` | |
| CRUD | `/admin/faqs[/:id]` | |
| CRUD | `/admin/gallery[/:id]` | Includes the sharing guest's name |
| CRUD | `/admin/story-timeline[/:id]` | |
| CRUD | `/admin/contact[/:id]` | |
| POST | `/admin/uploads/signature` | Cloudinary signature for dashboard image and font uploads |
| POST | `/admin/preview-token` | A 2-hour preview token for the signed-in admin |

CRUD means `GET` (list), `GET /:id`, `POST`, `PATCH /:id` and `DELETE /:id`.

## Admin: seating

| Method | Route | Notes |
|---|---|---|
| GET | `/admin/seating/unassigned` | Guests without a seat, with RSVP and party |
| CRUD | `/admin/seating/tables[/:id]` | Tables include their assignments. Uniqueness rules come from `WeddingSettings`. Deleting a table removes its assignments. |
| CRUD | `/admin/seating/assignments[/:id]` | One per guest |

## Auth (from the auth template)

| Method | Route | Notes |
|---|---|---|
| POST | `/auth/register` | Creates an account. **Open to anyone**: see [Known issues](known-issues.md). |
| POST | `/auth/login` | Returns `{ access_token }` |
| GET | `/auth/me` | Current user |
| PATCH | `/auth/profile`, `/auth/password` | Name; password change |
| DELETE | `/auth/profile` | Deletes the account |
| GET, DELETE | `/auth/providers[/:provider]` | Linked OAuth providers |
| GET | `/auth/oauth/:provider`, `/auth/callback/:provider`, `/auth/link/…` | OAuth flows (google, facebook, x). Placeholder credentials in production. |
