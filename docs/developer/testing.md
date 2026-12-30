# Testing

[← Developer docs](README.md)

Four suites. Run them all before deploying; GitHub also runs them on every push (see [On GitHub](#on-github)).

| Suite | Where | Command | Needs |
|---|---|---|---|
| Website | `web/src/__tests__/` (Jest + Testing Library, jsdom) | `cd web && npx jest` | Nothing else |
| API unit | `api/src/**/*.spec.ts` | `cd api && npx jest` | Nothing else |
| API end-to-end | `api/test/*.e2e-spec.ts` (supertest against the real app) | `cd api && npm run test:e2e` | The test database (Docker, port 5434), migrated with `npm run test:e2e:setup` |
| Browser | `e2e/tests/*.spec.ts` (Playwright: a real browser on the real website and API) | `cd e2e && npx playwright test` | Docker (port 5434); `npm ci` and `npx playwright install chromium` in `e2e/` once |

At the time of writing: 577 website tests, 311 API unit tests, 357 end-to-end tests, and 27 browser tests.

Also run `npx tsc --noEmit` and `npx eslint <changed files>` in `web/`. In `api/`, `npx tsc --noEmit -p tsconfig.json`. The API has older Prettier lint errors that aren't yours; only fix what you touch.

## Browser tests

The other suites check each piece on its own; these check that the pieces work together, the way a guest or the couple uses them: opening an invitation and booping Odie's nose, replying, plus ones, the dashboard pages, downloads, the hidden site with Preview, and a phone-sized screen. Writing them found a live bug the other suites missed: the CSV export links opened "Unauthorized" (fixed with `DownloadButton`).

**How a run works** (`e2e/playwright.config.ts`):
- It starts its own API on port **3201** and website on **3200** (`e2e/scripts/start-api.mjs`, `start-web.mjs`), against the **`calessa_browser`** database on the Docker test server (created and migrated automatically). The dev site on 3000/3001 and its data are never touched.
- The API is built into `api/.e2e-dist` and run from `e2e/`, with every setting given in `e2e/config.mjs` (dummy Resend and Cloudinary keys). **Prisma loads `api/.env` by itself** and fills in any setting that isn't set, so `start-api.mjs` sets every other key found in `api/.env` to empty: real keys (email, Google Drive) never reach the tests.
- The website is built into `web/.next-e2e` (`distDir` from `NEXT_DIST_DIR`), so it doesn't break the running dev server's styles. The build rewrites `web/next-env.d.ts` and `web/tsconfig.json`; the script puts both back.
- Each test empties the database and sets up its own example guests (`e2e/support/`: `admin` fixture, `signIn()`, `openInvitation()`). Tests run one at a time.
- `E2E_SKIP_BUILD=1 npx playwright test` reuses the last builds (about 1 minute instead of 5). Rebuild after changing app code. `npx playwright test --headed` shows the browser; failures save a screenshot and trace in `e2e/test-results/`.
- Projects: `laptop` (Desktop Chrome) for everything, `phone` (Pixel 7) for `phone.spec.ts`.

**WSL gotcha**: with `networkingMode=mirrored`, connecting to an unused IPv4 local port hangs for about 2 minutes instead of failing. Playwright checks the ports before starting the servers, so the checks use IPv6 (`[::1]`); otherwise every run waited about 4.5 minutes.

**When the site changes**: a renamed button or heading breaks the test that clicks it. Update the test in the same change, like any other test.

## Guide screenshots

The couple's guide uses screenshots in `docs/guide/images/`, taken by `e2e/screenshots/guide.spec.ts` with a made-up example wedding (`e2e/screenshots/seed.ts`): guests, households, replies, tables, events, photos, and a pretend Google Drive connection (the run sets made-up Drive client values via `SCREENSHOT_ENV` in `e2e/config.mjs`, so no real Google is contacted).

- Retake them all: `cd e2e && npm run screenshots` (about 1.5 minutes; uses `playwright.screenshots.config.ts`, the same servers as the browser tests). Not part of the tests or the GitHub workflow.
- Laptop shots are 1280×800 JPEGs at quality 78; phone shots use a Pixel 7 screen at 1.5× density. A red outline marks the control the guide talks about (`shot(..., { highlight })`), explained in a caption under the image.
- **Look at every image before committing**; then check the guide pages show them (they're referenced as `../images/<name>.jpg` from `dashboard/` and `site/`, `images/<name>.jpg` from the guide's top level).
- When a page changes, retake the screenshots in the same change, and add new ones to the script and the page that describes them.

Taking them first found a crash: the homepage photo row looped forever on a return visit when its photos were already in the browser's cache (React error #185). Fixed in `MomentsSlider.tsx` (stable ref callbacks); covered by `e2e/tests/public.spec.ts`.

## On GitHub

`.github/workflows/tests.yml` runs on every push and pull request, in three jobs: **Website** (types, lint, Jest), **API** (types, Jest, end-to-end against a Postgres service) and **Browser** (Playwright). A failed run marks the commit red, GitHub emails the pusher, and the browser job keeps its report and screenshots as a downloadable artifact for 7 days. It never deploys; deploying stays manual (see [Deployment](deployment.md)). Settings are dummy values in the workflow file; there are no secrets.

## End-to-end tests

- `api/.env.test` points at `localhost:5434/calessa_test`, from the `db-test` service in `docker-compose.yml`. If Docker isn't running, every test fails with "Can't reach database server at localhost:5434".
- The tests create and clean up their own rows. They register a throwaway admin with an `e2e+…@` email and delete it afterwards.
- They use the same `ValidationPipe` settings as `main.ts`, so validation behaves as in production.
- `test/setup-env.ts` loads `.env.test`, then sets every other key in `api/.env` to empty, because the app and Prisma would otherwise fill them in from `api/.env` (your real Resend and Google Drive keys).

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
