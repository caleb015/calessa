# Overview

[← Developer docs](../../README.md) · Couple's view: [Overview](../../../guide/dashboard/overview.md)

**Route**: `/dashboard` · **File**: `web/src/app/dashboard/page.tsx`

**Data**: `GET /admin/summary` (`AdminService.getSummary()`), plus `GET /admin/settings` for `allowMaybe`.

| Number | Calculation |
|---|---|
| `totalGuests` | All guests |
| `confirmed` / `declined` / `maybe` | Guests whose RSVP has that status |
| `pending` | Guests with no RSVP or a `PENDING` one |
| `totalHeadcount` | Sum of `attendeeCount` over `ATTENDING` RSVPs |
| `plusOneCount` | Coming (`ATTENDING` or `MAYBE`) RSVPs with a `plusOneName` (each of those plus ones is also a `Guest` with their own RSVP, counted in the other numbers) |
| `allergyCount` | Coming RSVPs with `dietaryRestrictions` |
| `mealCounts` | Count per exact `mealPreference` string, coming RSVPs only |
| `recentRsvps` | The latest 10 by `submittedAt` |

The Maybe card shows when `allowMaybe` is on or `maybe > 0`. The RSVPs filters, Guests status filter and guest page status list use the same rule. **Total Guests** links to Guests and **Dietary Notes** links to [Dietary](dietary.md).
