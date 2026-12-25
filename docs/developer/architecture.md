# Architecture

[← Developer docs](README.md)

## The pieces

```
Browser
  │
  ├── raissaandcaleb.com ─────────► calessa-web (Heroku)   Next.js 15, App Router   web/
  │        server components fetch ─┐
  │                                 ▼
  ├── api.raissaandcaleb.com ─────► calessa-api (Heroku)   NestJS 11 + Prisma 5     api/
  │        (dashboard calls it      │
  │         straight from the       ▼
  │         browser with a JWT)   Heroku Postgres (essential-0)
  │
  ├── Cloudinary ◄── images and fonts, uploaded straight from the browser (signed by the API)
  └── Resend     ◄── invitation emails, sent by the API
```

DNS is on Cloudflare, set to DNS only (grey cloud) so Heroku can issue SSL certificates. See [Deployment](deployment.md).

## Repo layout

| Path | What it is |
|---|---|
| `web/` | Next.js website: public pages and the dashboard. Tailwind CSS v4, no component library. |
| `web/src/app/(public)/` | Public pages, sharing one layout |
| `web/src/app/dashboard/` | Admin dashboard pages, client components |
| `web/src/components/public`, `components/dashboard` | Page components |
| `web/src/lib/` | API clients (`api.ts` public, `adminApi.ts` admin), shared logic (`plusOnes.ts`, `partyGreeting.ts`, `guestImport.ts`, `slideshow.ts`…) |
| `web/src/middleware.ts` | Dashboard login check and the page address header for `og:url` |
| `api/` | NestJS API |
| `api/src/<module>/` | One folder per module: module, controller, service, DTOs |
| `api/prisma/schema.prisma`, `api/prisma/migrations/` | Database schema and migration history |
| `api/test/` | End-to-end tests (supertest against a real test database) |
| `docs/` | These docs and older design notes |

## How the website gets data

- **Public pages are server components.** They call the API from the Next.js server through `web/src/lib/api.ts` with `cache: 'no-store'`, so every request shows the latest content. A failed call falls back to an empty value (`.catch(() => [])`), so one broken endpoint doesn't take a page down.
- **Dashboard pages are client components.** They call the API from the browser through `web/src/lib/adminApi.ts`, sending `Authorization: Bearer <access_token>` from `localStorage`.
- **The API is the only thing that touches the database.**

## API modules (`api/src/`)

| Module | Responsibility |
|---|---|
| `auth`, `users` | Login, register, OAuth (template), JWT, profile. Unchanged from the auth template apart from small fixes. |
| `prisma` | `PrismaService` |
| `wedding-settings` | The single settings row: names, dates, hero, theme, fonts, RSVP options, invite email fields |
| `guests` | Guest CRUD, codes, bulk import, plus ones, party greeting, sending invitations |
| `rsvp` | Public RSVP by code (with household answers) and admin RSVP CRUD |
| `public` | Read-only public endpoints for site content |
| `content` | Admin CRUD for events, schedule, FAQs, gallery, story, contacts |
| `details-page` | Details page header and CTA, dress code and guidelines, calendar `.ics` |
| `gallery-uploads` | Guest photo sharing settings and the public upload flow |
| `seating` | Tables and assignments |
| `admin` | Dashboard summary numbers and CSV exports |
| `email` | Invitation email template, preview and sending |
| `uploads` | Cloudinary upload signatures for the dashboard |
| `preview` | Preview tokens and `PreviewGuard` |

Each feature follows module → controller → service → DTO. Inputs are validated by class-validator through a global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` in `api/src/main.ts`.

## Single-row tables

`WeddingSettings`, `DetailsPage`, `DressCode` and `GallerySettings` hold one row each, with the id `"singleton"`. Rows are created from the dashboard, never by a migration or seed in production:

- `WeddingSettings` is upserted with schema defaults the first time an admin opens it (`WeddingSettingsService.get()`).
- The other three are created on first save. Until then, readers fall back to defaults in code (`details-page.defaults.ts`, `gallery-settings.defaults.ts`, and so on).

The invitation email fields live on `WeddingSettings`; blank ones fall back to `INVITE_DEFAULTS` in `api/src/email/invite-template.ts`.
