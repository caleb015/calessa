# Login and dashboard layout

[← Developer docs](../../README.md) · Couple's view: [Getting started](../../../guide/getting-started.md)

## `/login`

`web/src/app/login/page.tsx` with `components/LoginForm.tsx` and `AuthProviderButtons.tsx`.
- Posts to `/auth/login`, or `/auth/register` in Register mode.
- On success, stores `access_token` in localStorage, sets the `logged_in` cookie, and goes to `?next` (made safe by `safeNextPath()`) or `/dashboard`.
- `?expired=1` shows "Your session has expired. Please log in again."
- The OAuth buttons don't work in production (placeholder credentials). See [Known issues](../../known-issues.md).

## `/auth/callback`

`web/src/app/auth/callback/page.tsx`: the end of an OAuth login. It reads `?token=`, stores it like a normal login, and goes to the dashboard. Without a token, it returns to `/login`.

## Dashboard shell

`web/src/app/dashboard/layout.tsx` (client component):

- **Access**: the middleware redirects to `/login` without the `logged_in` cookie. `useAuth()` (`web/src/hooks/useAuth.ts`) then loads `/auth/me` through `authFetch`, which ends the session on 401. See [Access](../../access.md#admin-login).
- **Menu**: Overview, Settings, Guests, RSVPs, Dietary, Seating, Content, Slideshow, Messages, Preview; then Profile and Logout. The active item is matched by path.
- **Phones** (below `md`): a sticky top bar with a menu button and the current page's name. The menu becomes a drawer over a dimmed backdrop, and closes when a link is tapped. It closes in `onClick`, not an effect, because of the `set-state-in-effect` lint rule.
- **Logout** asks `confirmLeave()` first if there are unsaved changes (`lib/unsavedChanges.ts`), then clears the session.

Dashboard pages use `p-4 md:p-8` padding, single-column grids on phones (`grid-cols-1 sm:grid-cols-2`), and hide secondary table columns below `md` (`hidden md:table-cell`), showing their values under the name instead.

**Tests**: `LoginForm.test.tsx`, `AuthCallback.test.tsx`, `AuthProviderButtons.test.tsx`, `sessionExpiry.test.tsx`, `dashboardPhoneMenu.test.tsx`, `dashboardPhoneLayout.test.tsx`, `leavingUnsaved.test.tsx`.
