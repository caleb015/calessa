# Access: admin, preview and maintenance

[← Developer docs](README.md)

## Admin login

- **Logging in**: `/login` posts to `/auth/login` and gets a JWT, signed with `JWT_SECRET` and lasting `JWT_EXPIRES_IN` (7 days). The website stores it in `localStorage` as `access_token` and sets a `logged_in=true` cookie.
- **The dashboard check**: [`web/src/middleware.ts`](../../web/src/middleware.ts) sends any `/dashboard` or `/dashboard/*` request without the `logged_in` cookie to `/login`. This only checks that the cookie exists. The real check is the API's.
- **API checks**: admin routes use `JwtAuthGuard`. `JwtStrategy.validate()` also checks the user still exists, so deleting an account ends its access straight away.
- **Expired sessions**: `authFetch()` in [`web/src/lib/session.ts`](../../web/src/lib/session.ts) adds the token to dashboard requests. When the token is missing, expired, or the API answers 401, `endSession()` clears the token, the `logged_in` cookie and the preview cookie, and redirects to `/login?expired=1&next=<page>` so the admin returns to the same page after logging in.
- **OAuth**: Google, Facebook and X logins come from the auth template. They end at `/auth/callback?token=…`, which stores the token the same way. Production has placeholder credentials, so only email and password login works.

**Every account is a full admin.** There are no roles. `/auth/register` is open, so anyone can create an account. See [Known issues](known-issues.md#anyone-can-register-as-an-admin).

## Preview (seeing the site while it's hidden)

1. The dashboard's [Preview page](pages/dashboard/preview.md) calls `POST /admin/preview-token`. This returns a JWT with `scope: 'preview'`, signed with the same secret and lasting 2 hours.
2. The website stores it in a `preview_token` cookie (`web/src/lib/preview.ts`). The Preview page renews it every hour while it's open.
3. Public server components read the cookie (`getPreviewToken()`) and forward it to the API as the `X-Preview-Token` header (`web/src/lib/api.ts`).
4. The API's `PreviewGuard` validates it and marks the request (`@SitePreview()`). Services skip their "site is hidden" check for preview requests.

The token is a cookie, so preview works in any tab of the same browser, including "Open in new tab".

## Maintenance mode (`isPublic = false`)

When **Site is public** is off:

- `GET /public/settings` returns only what's needed to draw the Under Maintenance page.
- Other public routes (content, RSVP, gallery uploads, calendar) return **503** "The website is not currently available", unless previewing. `assertSitePublic()` is in each service.
- The [public layout](pages/public/layout.md) renders `<Maintenance>` instead of the page. When previewing, it renders the real page with a yellow "Preview" banner.
- **Link preview tags are still sent**, because they come from the root layout's metadata, not the public layout. See [Link previews](link-previews.md).

## What the public can see about guests

`GET /public/rsvp/:code` returns only the fields the RSVP page needs: name, party name, party size and flags, their own RSVP, and their household's names and answers. It never returns the guest list. Messages from household members aren't returned.
