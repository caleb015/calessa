# Guest detail

[← Developer docs](../../README.md) · Couple's view: [Guest profile](../../../guide/dashboard/guest-profile.md), [Plus ones and parties](../../../guide/dashboard/plus-ones-and-parties.md)

**Route**: `/dashboard/guests/[id]` · **File**: `web/src/app/dashboard/guests/[id]/page.tsx`

## Data

The header shows "Added by … on their RSVP" when the guest has `addedBy` (included by `GuestsService.findOne`). Loads `GET /admin/guests/:id`, `GET /admin/seating/tables`, `GET /admin/settings` and `GET /admin/guests` (for the plus-one pickers and the greeting example).

| Card | Saves with |
|---|---|
| Profile | `PATCH /admin/guests/:id` with the whole profile form. Blank optional fields clear (`blankToNull`); `plusOneOfId: ''` means nobody. |
| Plus ones: link existing | `PATCH /admin/guests/<other>` `{ plusOneOfId: id }` |
| Plus ones: Unlink | `PATCH /admin/guests/<other>` `{ plusOneOfId: null }` |
| Plus ones: add new | `POST /admin/guests` `{ primaryName, plusOneOfId: id, group }` |
| RSVP Details | `PATCH /admin/rsvps/:rsvpId`. Only shown once an RSVP exists. Shows `alsoUpdatedMessage()` when the save changed guests this one added. |
| Seating Assignment | `POST` or `PATCH /admin/seating/assignments[/:id]`; Unassign is `DELETE` |

## Behaviour

- **Picker choices** come from `web/src/lib/plusOnes.ts`. `plusOneOfChoices()` offers everyone except the guest and their own plus ones, which prevents loops. `plusOneChoices()` leaves out the guest, their current plus ones and whoever they're a plus one of. The API enforces the same rules (`assertCanBePlusOneOf`) and its error message is shown.
- **Party name** placeholder and the live "Their RSVP page says Hello, …!" line use `partyGreeting()` (`lib/partyGreeting.ts`) with `householdOf()`, matching the API's greeting.
- **Copy RSVP link** and **View RSVP page** use `/rsvp/<code>`.

**Tests**: `plusOnes.test.tsx`, `partyGreeting.test.tsx`, `partyAroundDashboard.test.tsx`, `followers.test.tsx`; API `blank-fields.spec.ts`, `guests.e2e-spec.ts`, `rsvp.e2e-spec.ts`.
