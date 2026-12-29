# Known issues

[← Developer docs](README.md)

Open problems and leftovers, most important first. When one is fixed, remove it from here.

## Anyone can register as an admin

`POST /auth/register` is open, and the login page has a **Register** link. Every account is a full admin (`JwtAuthGuard` only checks that the user exists), so **anyone who registers can see and change all guest data**: names, emails, phones and RSVPs.

Possible fixes, smallest first:
- Turn registration off in production, for example with a config flag checked in `AuthService.register()`, and hide the Register link.
- Or allow only listed emails (an `ADMIN_EMAILS` config var) to register or log in.

Check the `User` table for accounts nobody recognises.

## OAuth login buttons don't work in production

The Google, Facebook and X credentials on `calessa-api` are placeholders, but the login page and Profile → Connected Accounts still show the buttons. Either remove them or set up real apps.

## No password reset

There's no "forgot password" flow. A locked-out admin needs a developer to set a new password hash in the database (a production write; follow [Production data safety](production-data-safety.md)).

## Stray config var `CLCLOUDINARY_URL`

`calessa-api` has both `CLOUDINARY_URL` (used) and `CLCLOUDINARY_URL` (a typo, unused). The stray one holds a secret for no reason; remove it with `heroku config:unset CLCLOUDINARY_URL --app calessa-api` once you've confirmed nothing reads it (`grep -r CLCLOUDINARY api/`).

## `DATABASE_PRISMA_URL` can go stale

It's a manual copy of Heroku's `DATABASE_URL`. If Heroku rotates the credentials, the API loses its database until it's copied again. See [Deployment](deployment.md#config-vars).

## `enableGuestbook` does nothing

The Settings toggle is saved and returned by `/public/settings`, but no guestbook exists.

## Leftovers from the auth template

- [`api/README.md`](../../api/README.md) and [`web/README.md`](../../web/README.md) describe the generic auth template and Next.js boilerplate.
- The root [README](../../README.md) mentions Vercel, Railway and Render instead of Heroku.
- `web/package.json` has a `deploy` script for `gh-pages` that isn't used.

## Smaller things

- A guest with an **allowed party size above 1** who also names a plus one can be counted twice in the Expected Headcount: their own "Number of guests" may already include the plus one, who now also has their own RSVP of 1. Party size and "Plus-one allowed" are two ways of saying the same thing; avoid setting both. None of the live guests had both when this was written (2026-12-29).

- Meal preferences are free text, so the Overview counts "Chicken" and "chicken" separately.
- The link preview picture is a fixed file (`web/public/images/link-preview.jpg`) and doesn't follow the hero photo setting.
- Invitation emails are sent one at a time, with no record of what was sent.
- `/public/calendar.ics` returns 503 while the site is hidden, even when previewing.
