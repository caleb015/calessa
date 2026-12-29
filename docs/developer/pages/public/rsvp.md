# RSVP

[← Developer docs](../../README.md) · Couple's view: [RSVP](../../../guide/site/rsvp.md), [How guests RSVP](../../../guide/how-guests-rsvp.md)

## Routes

| Route | File | Behaviour |
|---|---|---|
| `/rsvp` | `web/src/app/(public)/rsvp/page.tsx` | Renders `RsvpEntryPage` (Odie). `?code=` pre-fills the code box. |
| `/rsvp/[code]` | `web/src/app/(public)/rsvp/[code]/page.tsx` | Looks up the code on the server. Unknown code: `redirect('/rsvp?code=…')`. Known: renders `RsvpInvitationView` directly. |

Both fetch `/public/settings` and `/public/events` to build the wedding summary (`weddingDetails()` in `lib/weddingDetails.ts`: date and time in `Asia/Manila`, the main event's venue and address, and a map link kept only if it's a real web URL).

## Components (`web/src/components/public/`)

**`RsvpEntryPage`**: the code entry screen.
- The layer is exactly the visible screen (`h-screen h-[100dvh]`, with safe-area padding at the bottom).
- Odie sits in a `flex-1 [container-type:size]` box and is `w-[100cqmin]` square, so he shrinks to whatever height is left and the code card never falls off the bottom.
- The nose is a button sized in % of Odie (`w-[19%] h-[15%]`), so it stays on his nose at any size.
- **Booping the nose is the only way in.** Enter only sets `nudge`, which makes the "Boop Odie's nose" pill wiggle (`nudgeWiggle` keyframes in `globals.css`). The pill's arrow animates with `pointUp`, only when the visitor allows motion.
- On a valid code it calls `GET /public/rsvp/:code`, remembers the code on the device (`lib/invitationCode.ts`, localStorage, safe in private mode), and reveals the invitation behind a flower-curtain animation.
- The background photo is `rsvpBackgroundImageUrl`. The headings are `rsvpHeading`, `rsvpTagline` and `rsvpSubtext` (accent font).

**`RsvpInvitationView`**: with `settings.rsvpDeadline`, shows "Please reply by …" (`formatDeadline()` in `lib/details.ts`, Manila time) and, once it has passed (`deadlinePassed()`), the "RSVPs Are Closed" page with the deadline and a link to `/contact` instead of the form. The API still refuses late submissions. "Invitation Not Found" for a missing guest; "RSVPs Are Closed" when `isRsvpEnabled` is off; otherwise "Hello, {partyGreeting(guest)}!", the `WeddingAtAGlance` panel and `RsvpForm`. It shows "You have already submitted an RSVP…" when one exists.

**`RsvpForm`**:
- Fields are pre-filled from the existing RSVP, then from the guest's saved email and phone.
- **Answers the form can't give now** (`offered()`): a saved `PENDING`, or `MAYBE` while `allowMaybe` is off, isn't pre-selected. For the guest, no answer is chosen and Submit says "Please choose whether you will attend." (with a note if it was Maybe). For a household member it shows as not answered, with a note, so it isn't sent and their saved answer stays. The API still refuses a new Maybe when it's off.
- Email and phone are shown only when someone is coming (`anyoneAttending`: the guest, or a household answer of Attending or Maybe). The email is sent trimmed, and left out when blank, so a guest with no email on file can decline for everyone.
- Field rules are in the couple's guide: [How guests RSVP](../../../guide/how-guests-rsvp.md#4-they-fill-in-the-form). Meal is sent only when attending, the guest has `requiresMealSelection`, and `enableMealPreference` is on. Song is sent only when attending and `enableSongRequest` is on.
- **Plus-one name** (when attending and `plusOneAllowed`, and they haven't added anyone yet; otherwise a note "… is on your invitation. To change who you're bringing, contact us." linking to `/contact`): sent as `plusOneName`; the API adds that person as a plus-one guest. The box is pre-filled with the RSVP's saved `plusOneName` only if nobody on the invitation has that name yet, so an added plus one isn't offered again.
- **Followers**: household members with `addedByYou` follow the guest's own answer (`chooseStatus()`): choosing Decline sets them to Not attending and disables their buttons with the note "… was added by you, so they follow your answer."; choosing Accept or Maybe from Decline sets them to that answer and unlocks them. The API enforces the same rule.
- **Household**: `guest.household` (plus ones, found by walking down `plusOneOfId`) is listed under "Also on your invitation", each with Attending/Declined (and Maybe) and a dietary box. Only answered members go in `household`; blank ones keep their current answer.
- Submits with `POST /public/rsvp/:code`; see the [API reference](../../api-reference.md#post-publicrsvpcode-rules) for validation. The confirmation says "See you there!" or a thank-you note.

## API side

`api/src/rsvp/rsvp.service.ts`:
- `getByCode` selects only what the page needs, plus `household` from `findHousehold()` in `api/src/guests/party.ts`.
- `submitByCode` checks site visibility, `isRsvpEnabled`, the deadline, Maybe, party size and plus-one rules. It upserts the guest's RSVP and the household answers, and creates a plus-one guest from `plusOneName` (`plusOneFromName()`), in one `$transaction`.

**Tests**: website `rsvpEntryFit`, `rsvpNoseOnly`, `rsvpHousehold`, `maybeSwitchedOff`, `rsvpDeadline`, `rsvpMeal`, `rsvpHeading`, `rsvpBackground`, `rsvpConfirmation`, `rsvpDetails`, `invitationCodeMemory`, `partyGreeting`; API `rsvp.service.spec.ts`, `plus-one-from-name.spec.ts`, `blank-fields.spec.ts` (email and blank-field rules), `rsvp.e2e-spec.ts`, `plus-one-backfill.e2e-spec.ts`, `contact-details.spec.ts`, `contact-backfill.e2e-spec.ts`.
