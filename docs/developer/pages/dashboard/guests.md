# Guests

[← Developer docs](../../README.md) · Couple's view: [Guests](../../../guide/dashboard/guests.md), [Bulk import](../../../guide/dashboard/bulk-import.md)

**Route**: `/dashboard/guests` · **File**: `web/src/app/dashboard/guests/page.tsx`

## Data

| Action | Call |
|---|---|
| Load | `GET /admin/guests` (with `plusOneOf`, `plusOnes`, RSVP status, and `seatingAssignment: { seatLabel, table: { id, tableNumber, name } }`) and `GET /admin/settings` (for `allowMaybe`) |
| Add Guest | `POST /admin/guests` with `withoutBlanks(form)` |
| Quick edit (pencil) | `PATCH /admin/guests/:id`: name, group, party size |
| Send invitation | `POST /admin/guests/:id/send-invitation` |
| Delete | `DELETE /admin/guests/:id` |
| Bulk Import | `POST /admin/guests/bulk` with `{ guests: parseGuestRows(text) }` |
| Export | `DownloadButton`: fetches `GET /admin/export/guests.csv` with the login and saves it as `guests.csv` |

## Behaviour

- **Plus ones nested**: `withPlusOnesNested()` in [`web/src/lib/plusOnes.ts`](../../../../web/src/lib/plusOnes.ts) orders rows so each guest's plus ones follow them (recursively), marked `nested`. A plus one whose guest is filtered out stays in place as a top-level row with "Plus one of …". Loops in bad data never drop rows.
- **Search** matches name, code, or any party name on the guest's invitation (`partyNamesOf()`).
- **Filters**: group, status (`rsvp?.status ?? 'PENDING'`), and seat (All seats / Assigned a seat / Not assigned yet, `matchesSeatFilter()`). They combine.
- **Seat column**: `seatText()` in [`web/src/lib/seating.ts`](../../../../web/src/lib/seating.ts) gives "Table 3 — Family · Seat 2", or "Not assigned yet". Hidden on phones like the other detail columns.
- **Copy RSVP link**: `${location.origin}/rsvp/<code>` to the clipboard.
- **Phones**: only the name column shows. The status pill, group, code, party size and seat ("No seat yet") sit under the name.

## Bulk import

`parseGuestRows()` in [`web/src/lib/guestImport.ts`](../../../../web/src/lib/guestImport.ts) splits lines and uses tabs if the line has any (pasted from a spreadsheet), otherwise commas. Columns: Name, Email, Group, Phone, Plus one of, Party name. Blank cells are left out.

The API's `GuestsService.bulkCreate()`:
1. Validates each row on its own (`BulkGuestRowDto`).
2. Resolves `plusOneOfName` against existing guests and other rows, comparing names case-insensitively with spaces collapsed (`sameName`). No match, several matches, or self gives a per-row error.
3. Refuses loops among the rows.
4. Creates rows so that a guest exists before their plus ones are linked. A row whose guest wasn't added is skipped with "Not added because …".

It returns `{ created, skipped, errors[] }` with 1-based line numbers. The page keeps only the failed lines in the box.

**Tests**: `downloadButton.test.tsx`, browser `e2e/tests/exports.spec.ts`, `plusOnes.test.tsx`, `guestsAdd.test.tsx`, `guestsSeat.test.tsx`, `seatingHelpers.test.ts`, `dashboardPhoneLayout.test.tsx`, `partyAroundDashboard.test.tsx`; API `guests.service.spec.ts`, `guests.e2e-spec.ts`.
