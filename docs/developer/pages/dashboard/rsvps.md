# RSVPs

[← Developer docs](../../README.md) · Couple's view: [RSVPs](../../../guide/dashboard/rsvps.md), [Invitation email](../../../guide/dashboard/invitation-email.md)

**Route**: `/dashboard/rsvps` · **File**: `web/src/app/dashboard/rsvps/page.tsx`

Two tabs:

## Responses

| Action | Call |
|---|---|
| Load | `GET /admin/rsvps` (with guest and `plusOneOf`), `GET /admin/settings` for `allowMaybe` |
| Edit status (pencil) | `PATCH /admin/rsvps/:id` `{ status, attendeeCount }`. If the reply's `alsoUpdated` is not empty, a dismissible blue message names them (`alsoUpdatedMessage()` in `web/src/lib/followers.ts`). |
| Delete | `DELETE /admin/rsvps/:id`, after a confirm |
| Export CSV | link to `GET /admin/export/rsvps.csv` |

- Status filter buttons with counts; MAYBE only when allowed.
- Clicking a row expands its other answers.
- The party label under each name comes from `partyLabel()` in `lib/plusOnes.ts`.

**CSV columns** (`AdminService`): Guest Name, Email, Phone, Status, Attendee Count, Plus One Name, Meal Preference, Dietary Restrictions, Message, Song Request, Submitted At, Plus One Of, Party Name.

## Invitation Email

`components/dashboard/InviteEmailEditor.tsx`. See [Invitation email](../../email.md).

**Tests**: `InviteEmailEditor.test.tsx`, `partyAroundDashboard.test.tsx`, `followers.test.tsx`; API `rsvp.e2e-spec.ts`, `invite-email.e2e-spec.ts`, `admin.e2e-spec.ts`.
