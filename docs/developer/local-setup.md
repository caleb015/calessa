# Local setup

[← Developer docs](README.md)

## Prerequisites

- Node.js 20 or later
- Docker, for the two local Postgres databases. On Windows with WSL, Docker Desktop's **WSL integration** must be switched on for your distro.
- The Heroku CLI, for deploying and for production backups

## First-time setup

```bash
# Postgres: dev database on port 5433, test database on 5434
docker compose up -d

# API
cd api
cp .env.example .env
cp .env.test.example .env.test
npm install
npx prisma migrate dev        # LOCAL ONLY: applies migrations to the dev database
npx prisma db seed            # LOCAL ONLY: sample settings, content and guests
npm run test:e2e:setup        # migrations for the test database

# Website
cd ../web
npm install
cp .env.example .env.local    # NEXT_PUBLIC_API_URL=http://localhost:3001
```

Create your admin login with **Register** at http://localhost:3000/login.

## Running

| Terminal | Command | Port |
|---|---|---|
| Database | `docker compose up -d` | 5433 (dev), 5434 (test) |
| API | `cd api && npm run start:dev` | 3001 |
| Website | `cd web && npm run dev` | 3000 |
| Mock OAuth (optional) | `cd api && npm run mock:oauth` | 8080 |

The mock OAuth server lets the Google, Facebook and X login buttons work locally without real credentials. See the root [README](../../README.md#mock-oauth-accounts).

## Environment variables

**API (`api/.env`)**

| Variable | Purpose |
|---|---|
| `PORT` | API port, 3001 locally |
| `FRONTEND_URL` | The website's address, for CORS and OAuth redirects |
| `DATABASE_PRISMA_URL` | Postgres connection used by Prisma |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Signing key and lifetime for admin logins (`7d`). Preview tokens use the same secret, with a 2-hour lifetime. |
| `GOOGLE_*`, `FACEBOOK_*`, `X_*` | OAuth login. Placeholders in production. |
| `RESEND_API_KEY`, `FROM_EMAIL` | Invitation emails. Without the key, sending returns 503 "Email is not configured". |
| `CLOUDINARY_URL` | `cloudinary://<key>:<secret>@<cloud>`. Without it, upload buttons return 503 "Image uploads are not configured". |

**Website (`web/.env.local`)**

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Where the API is: `http://localhost:3001` locally |
| `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_SUBTITLE` | Fallback title and description when Settings leave them empty |
| `NEXT_PUBLIC_SITE_URL` | Optional. The site's own address for link previews; defaults to `https://raissaandcaleb.com`. |
| `FACEBOOK_APP_ID` | Optional. Adds `fb:app_id` to link previews when set. Read at request time, not build time. |

## Don't build in the dev folder

Running `next build` in `web/` while `npm run dev` is running replaces the `.next` folder under the dev server and breaks its CSS. To check a production build, copy `web/` (without `node_modules` and `.next`) to a scratch folder, symlink `node_modules`, and build there.

## Working against a copy of production

To rehearse a migration or reproduce a bug with real data, restore a production backup into a separate local database. Never point a local API at production. See [Production data safety](production-data-safety.md#rehearse-on-a-copy).
