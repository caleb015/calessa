# Messages

[← Developer docs](../../README.md) · Couple's view: [Messages](../../../guide/dashboard/messages.md)

**Route**: `/dashboard/messages` · **File**: `web/src/app/dashboard/messages/page.tsx`

Reads `GET /admin/rsvps` and shows two tabs: RSVPs with a `message`, and RSVPs with a `songRequest` from guests who are `ATTENDING` or `MAYBE`. Each card shows the guest's name and `submittedAt`. Read-only. **Tests**: `MessagesPage.test.tsx`.
