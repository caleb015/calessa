# Calessa developer documentation

How the Raissa & Caleb wedding website works under the hood, how to run it, and how to change it safely.

For how to *use* the site (the couple's view), see the [couple's guide](../guide/README.md).

> **The live site holds real guest data and there is no point-in-time rollback.** Read [Production data safety](production-data-safety.md) before deploying anything that touches the database.

## Foundations

| Doc | What's in it |
|---|---|
| [Architecture](architecture.md) | The two apps, how they talk, where data and files live |
| [Local setup](local-setup.md) | Running everything on your machine |
| [Deployment](deployment.md) | Heroku apps, deploy commands, config vars |
| [Production data safety](production-data-safety.md) | Migrations, backups, rehearsals, checks after deploys |
| [Data model](data-model.md) | Every Prisma model and how they relate |
| [API reference](api-reference.md) | Every endpoint, grouped by module |
| [Access: admin, preview and maintenance](access.md) | Login, JWTs, the preview token, Under Maintenance mode |
| [Image and font uploads](uploads.md) | Signed direct-to-Cloudinary uploads, guest photo sharing |
| [Google Drive copies](google-drive.md) | Copying every gallery photo to the couple's Google Drive, connecting, setup |
| [Invitation email](email.md) | Template, placeholders, sending through Resend |
| [Link previews](link-previews.md) | Open Graph tags, `og:url` middleware, Facebook caching |
| [Testing](testing.md) | Unit, end-to-end, website and browser tests, what they need, and the GitHub workflow |
| [Conventions and gotchas](conventions.md) | Patterns to follow and traps already hit |
| [Known issues](known-issues.md) | Open problems and leftovers worth fixing |

## Pages

Each page doc lists the route, files, API calls, data it reads and writes, and behaviour worth knowing.

### Public website (`web/src/app/(public)/`)

| Page | Route |
|---|---|
| [Public layout](pages/public/layout.md) | Wraps every public page: theme, fonts, navigation, maintenance |
| [Homepage](pages/public/homepage.md) | `/` |
| [Our Story](pages/public/story.md) | `/story` |
| [Details](pages/public/details.md) | `/details` |
| [Schedule](pages/public/schedule.md) | `/schedule` |
| [RSVP](pages/public/rsvp.md) | `/rsvp`, `/rsvp/[code]` |
| [FAQ](pages/public/faq.md) | `/faq` |
| [Gallery](pages/public/gallery.md) | `/gallery`, `/gallery/upload` |
| [Contact](pages/public/contact.md) | `/contact` |
| [Privacy](pages/public/privacy.md) | `/privacy`, and the footer link |

### Dashboard (`web/src/app/dashboard/`)

| Page | Route |
|---|---|
| [Login and dashboard layout](pages/dashboard/layout.md) | `/login`, `/auth/callback`, the dashboard shell |
| [Overview](pages/dashboard/overview.md) | `/dashboard` |
| [Settings](pages/dashboard/settings.md) | `/dashboard/settings` |
| [Guests](pages/dashboard/guests.md) | `/dashboard/guests` (list, add, bulk import) |
| [Guest detail](pages/dashboard/guest-detail.md) | `/dashboard/guests/[id]` |
| [RSVPs](pages/dashboard/rsvps.md) | `/dashboard/rsvps` (responses and invitation email) |
| [Dietary](pages/dashboard/dietary.md) | `/dashboard/dietary` |
| [Seating](pages/dashboard/seating.md) | `/dashboard/seating` |
| [Content](pages/dashboard/content.md) | `/dashboard/content` |
| [Slideshow](pages/dashboard/slideshow.md) | `/dashboard/slideshow` |
| [Messages](pages/dashboard/messages.md) | `/dashboard/messages` |
| [Preview](pages/dashboard/preview.md) | `/dashboard/preview` |
| [Profile](pages/dashboard/profile.md) | `/dashboard/profile` |

## Other docs in this folder's parent

[`docs/`](../) also holds design notes written while features were being built. They're kept for history, but where they disagree with the docs above, the code and these docs win:

- [HEROKU_DEPLOYMENT.md](../HEROKU_DEPLOYMENT.md): first deployment notes, DNS and SSL
- [GALLERY_UPLOADS.md](../GALLERY_UPLOADS.md), [DETAILS_PAGE_REDESIGN.md](../DETAILS_PAGE_REDESIGN.md): feature design notes
- [wedding_website_ai_build_spec.md](../wedding_website_ai_build_spec.md), [BUILD_ORDER.md](../BUILD_ORDER.md): the original plan and checklist
- `PHASE_2*.md`, [AWS_Deployment_Discovery_Questionnaire.md](../AWS_Deployment_Discovery_Questionnaire.md): from the auth template and an earlier hosting exploration
