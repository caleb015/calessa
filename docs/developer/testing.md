# Testing

[← Developer docs](README.md)

Three suites. Run all three before deploying.

| Suite | Where | Command | Needs |
|---|---|---|---|
| Website | `web/src/__tests__/` (Jest + Testing Library, jsdom) | `cd web && npx jest` | Nothing else |
| API unit | `api/src/**/*.spec.ts` | `cd api && npx jest` | Nothing else |
| API end-to-end | `api/test/*.e2e-spec.ts` (supertest against the real app) | `cd api && npm run test:e2e` | The test database (Docker, port 5434), migrated with `npm run test:e2e:setup` |

At the time of writing: 480 website tests, 248 API unit tests, and about 300 end-to-end tests.

Also run `npx tsc --noEmit` and `npx eslint <changed files>` in `web/`. In `api/`, `npx tsc --noEmit -p tsconfig.json`. The API has older Prettier lint errors that aren't yours; only fix what you touch.

## End-to-end tests

- `api/.env.test` points at `localhost:5434/calessa_test`, from the `db-test` service in `docker-compose.yml`. If Docker isn't running, every test fails with "Can't reach database server at localhost:5434".
- The tests create and clean up their own rows. They register a throwaway admin with an `e2e+…@` email and delete it afterwards.
- They use the same `ValidationPipe` settings as `main.ts`, so validation behaves as in production.

## Website test patterns

- **Mocking the admin API**: most dashboard tests mock `@/lib/adminApi` with a `Proxy`, so any method resolves to `{}` unless a test sets it. See `plusOnes.test.tsx`.
- **Layout without a browser**: jsdom doesn't lay pages out, so tests for things like "the RSVP card fits on screen" check the Tailwind classes that produce the layout (`rsvpEntryFit.test.tsx`, `dashboardPhoneLayout.test.tsx`), and the layout was also checked by eye in a real browser.
- **Server components and metadata**: call the exported function directly. `linkPreview.test.ts` calls `generateMetadata()` with `next/headers` mocked.
- **Middleware**: tests run in the `node` environment (`@jest-environment node` docblock) and build `NextRequest` objects (`middleware.test.ts`).
- **Time zone**: `jest.config.ts` sets `TZ=Asia/Manila`, the wedding's time zone, so date tests behave the same on any machine.

## Checking in a real browser

For visual changes, run the site locally and look at it at phone and laptop widths. Playwright can take screenshots from a script. Don't run `next build` in `web/` while the dev server is running; see [Local setup](local-setup.md#dont-build-in-the-dev-folder).

## Testing against production

Don't write to production to test. Read-only checks are fine: fetching public pages, or `psql` with `set default_transaction_read_only = on`. To try something with real data, restore a backup locally. See [Production data safety](production-data-safety.md#rehearse-on-a-copy).
