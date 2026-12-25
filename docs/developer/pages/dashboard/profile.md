# Profile

[← Developer docs](../../README.md) · Couple's view: [Your account](../../../guide/dashboard/profile.md)

**Route**: `/dashboard/profile` · **File**: `web/src/app/dashboard/profile/page.tsx`

From the auth template:

| Section | Calls |
|---|---|
| Account Info | `GET /auth/me` |
| Display Name | `PATCH /auth/profile` |
| Password | `PATCH /auth/password` (current and new password, at least 8 characters) |
| Connected Accounts | `GET /auth/providers`, `GET /auth/link/:provider`, `DELETE /auth/providers/:provider`. Not working in production (placeholder OAuth credentials). |
| Danger Zone | `DELETE /auth/profile`, after typing the email to confirm. Deletes the `User` and its `LinkedProvider`s only. |

**Tests**: `ProfilePage.test.tsx`; API `auth.e2e-spec.ts`.
