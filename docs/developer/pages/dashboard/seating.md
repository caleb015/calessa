# Seating

[← Developer docs](../../README.md) · Couple's view: [Seating](../../../guide/dashboard/seating.md)

**Route**: `/dashboard/seating` · **File**: `web/src/app/dashboard/seating/page.tsx`

| Action | Call |
|---|---|
| Load | `GET /admin/seating/tables` (with assignments, guest, party, and the guest's `rsvp: { status, attendeeCount }`), `GET /admin/seating/unassigned`, `GET /admin/settings` |
| Add, edit or delete a table | `POST`, `PATCH` or `DELETE /admin/seating/tables[/:id]` |
| Assign or unassign | `POST` or `DELETE /admin/seating/assignments[/:id]` |
| Uniqueness toggles | `PATCH /admin/settings` `{ requireUniqueTableNumbers \| requireUniqueTableNames }`, saved immediately |

- **Table label**: `tableLabel()` gives "Table 5 — Head Table", "Table 5", the name alone, or "Unnamed Table". It lives in `web/src/lib/seating.ts`, shared with the guest detail page and the guest list's Seat column.
- **Editing**: double-click a table's name. Enter saves, Escape cancels.
- **Assign picker**: unassigned guests who need a seat (`needsSeat()`: anyone not `DECLINED`), with their party label and answer ("2 attending", "Maybe", "Not replied yet").
- **Counts**: `seatsTaken()` in `lib/seating.ts` counts people: `attendeeCount` (at least 1) for attending or maybe, 1 for no reply or `PENDING`, 0 for declined. Used for each table's "x/capacity seated" and the total. "Unassigned" leaves out declined guests, with a note saying how many.
- **Seated answers**: each seated guest shows `SeatedAnswer`: "Declined, still seated" in red, "Maybe", "Not replied", or "n people".
- **Party labels** come from the `PARTY_LINK` include in `seating.service.ts` and `partyLabel()` on the website.
- **Uniqueness** is checked in `SeatingService` when the matching setting is on.
- One assignment per guest (`guestId` unique). Deleting a table cascades to its assignments.

**Tests**: `seatingAnswers.test.tsx`, `partyAroundDashboard.test.tsx`; API `seating.service.spec.ts`, and seating tests in `guests.e2e-spec.ts` and `content.e2e-spec.ts`.
