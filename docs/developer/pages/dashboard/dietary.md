# Dietary

[← Developer docs](../../README.md) · Couple's view: [Dietary](../../../guide/dashboard/dietary.md)

**Route**: `/dashboard/dietary` · **File**: `web/src/app/dashboard/dietary/page.tsx`

Reads `GET /admin/rsvps` (no API of its own) and lists RSVPs whose `dietaryRestrictions` isn't blank, sorted by guest name, in two sections:

- **Coming**: `ATTENDING` or `MAYBE`.
- **Not coming**: everything else (`DECLINED`, or a `PENDING` set by an admin). Hidden when empty.

Each card links to `/dashboard/guests/:id` and shows the status, the note (`whitespace-pre-line`), `mealPreference` if set, and "Plus one of …". Read-only; edits happen on the guest's page. A load failure shows a plain error.

The Overview's **Dietary Notes** tile links here. It counts the same RSVPs (`allergyCount`). The page is in the dashboard menu after RSVPs.

**Tests**: `dietaryPage.test.tsx` (page, menu link, Overview link).
