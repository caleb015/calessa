# Invitation email

[← Developer docs](README.md)

One email type: the invitation, with the guest's personal RSVP link. Admins send it to one guest at a time from the dashboard.

## Files

| File | Role |
|---|---|
| [`api/src/email/invite-template.ts`](../../api/src/email/invite-template.ts) | `INVITE_DEFAULTS`, `INVITE_PLACEHOLDERS`, `renderInvitation()` (subject and HTML), `escapeHtml()` |
| `api/src/email/invite-email.service.ts` / `.controller.ts` | `GET/PATCH /admin/invite-email` (the template fields on `WeddingSettings`), `POST /admin/invite-email/preview` |
| `api/src/email/email.service.ts` | Sends through Resend |
| `GuestsService.sendInvitation()` | `POST /admin/guests/:id/send-invitation`: builds the values and sends |
| [`web/src/components/dashboard/InviteEmailEditor.tsx`](../../web/src/components/dashboard/InviteEmailEditor.tsx) | The editor and live preview, on Dashboard → RSVPs → Invitation Email |

## Template

Seven text fields (subject, heading, tagline, greeting, message, button text, sign-off) and five colours, stored on `WeddingSettings` as `invite…`. A blank field uses its entry in `INVITE_DEFAULTS`.

Placeholders, filled when rendering:

| Placeholder | Value |
|---|---|
| `{guestName}` | `partyGreeting(guest, household)`: the party name, or everyone on the invitation by name ("Marco Reyes & Ella Reyes") |
| `{coupleA}`, `{coupleB}` | `WeddingSettings.coupleNameA/B` |
| `{weddingDate}` | `weddingDate`, formatted with the `en-PH` locale |

The admin's text is HTML-escaped before placeholders are filled, and the values are escaped too, so neither can inject markup. A blank line in the message starts a new paragraph. The button and a plain copy of the link both point to `${FRONTEND_URL}/rsvp/<code>`.

The preview endpoint renders unsaved fields for the sample guest "Juan dela Cruz", so the editor shows changes before saving.

## Sending

`EmailService` calls Resend:

- **From**: `"<coupleNameA> & <coupleNameB>" <FROM_EMAIL>`. `FROM_EMAIL` must be on a domain verified in Resend.
- **Subject and body**: from `renderInvitation()`.
- **Errors**: 503 if `RESEND_API_KEY` isn't set; 400 if the guest has no email. A rejection from Resend is logged ("Resend rejected invitation to …") and returned as an error, which the dashboard shows in an alert.

There's no bulk send and no record of sent emails; the "Sent!" label on the button is only on screen.
