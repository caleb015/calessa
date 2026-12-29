# Seating

[← Developer docs](../../README.md) · Couple's view: [Seating](../../../guide/dashboard/seating.md)

**Route**: `/dashboard/seating` · **File**: `web/src/app/dashboard/seating/page.tsx`

| Action | Call |
|---|---|
| Load | `GET /admin/seating/tables` (with assignments, guest and party), `GET /admin/seating/unassigned`, `GET /admin/settings` |
| Add, edit or delete a table | `POST`, `PATCH` or `DELETE /admin/seating/tables[/:id]` |
| Assign or unassign | `POST` or `DELETE /admin/seating/assignments[/:id]` |
| Uniqueness toggles | `PATCH /admin/settings` `{ requireUniqueTableNumbers \| requireUniqueTableNames }`, saved immediately |

- **Table label**: `tableLabel()` gives "Table 5 — Head Table", "Table 5", the name alone, or "Unnamed Table". It lives in `web/src/lib/seating.ts`, shared with the guest detail page and the guest list's Seat column.
- **Editing**: double-click a table's name. Enter saves, Escape cancels.
- **Assign picker**: only unassigned guests who are `ATTENDING` or haven't replied, with their party label and attending count.
- **Party labels** come from the `PARTY_LINK` include in `seating.service.ts` and `partyLabel()` on the website.
- **Uniqueness** is checked in `SeatingService` when the matching setting is on.
- One assignment per guest (`guestId` unique). Deleting a table cascades to its assignments.

**Tests**: `partyAroundDashboard.test.tsx`; API `seating.service.spec.ts`, and seating tests in `guests.e2e-spec.ts` and `content.e2e-spec.ts`.
