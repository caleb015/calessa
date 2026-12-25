# Conventions and gotchas

[← Developer docs](README.md)

## Project conventions

- **NestJS**: module → controller → service → DTO, like the existing modules. Admin controllers use `@UseGuards(JwtAuthGuard)`; public ones use `PreviewGuard` and check `isPublic` in the service.
- **Validation**: every input goes through a class-validator DTO. The global pipe rejects unknown fields.
- **Blank form fields**: forms send `''` for empty inputs.
  - Creating: `blankToUndefined()` in [`api/src/common/blank.ts`](../../api/src/common/blank.ts) treats blank as "not provided", which also leaves any saved value alone on an upsert. The RSVP page's email uses it too. The website also strips blanks with `withoutBlanks()`.
  - Editing: `blankToNull()` in [`api/src/common/blank.ts`](../../api/src/common/blank.ts) trims, and turns blank into `null` so saving an empty box clears it. Use it for optional text on any update DTO. Without it, a blank email fails `@IsEmail()`.
  - Required text uses `trimmed()` plus `@IsNotEmpty()`.
- **IDs**: `uuid()`, not cuid, to match the auth template.
- **Styling**: Tailwind only, no component libraries. Public pages use CSS variables (`var(--accent)` and so on) set from the theme settings; never hard-code colours there.
- **Dates**: stored in UTC. Public pages format them in the wedding's time zone, `Asia/Manila`. The dashboard's date inputs work in the **browser's** local time and convert with `toLocalDateTimeInput()` / `fromLocalDateTimeInput()` in `web/src/lib/datetime.ts`, so an admin in another time zone sees and enters times in their own zone.
- **Images**: placeholder or `web/public/images/...` until real assets exist; real ones go through Cloudinary ([Uploads](uploads.md)).
- **Copy**: dashboard text is written for the couple: plain words, no technical terms. Error messages say what went wrong and what to do.
- **Data safety first**: additive migrations, defaults in code, no pre-filling. See [Production data safety](production-data-safety.md).

## Shared dashboard pieces

| Component | Use |
|---|---|
| `SearchableSelect` | Searchable dropdown (guests, tables) |
| `ImageUploadButton`, `ImagePreview`, `ImageListField` | Photo fields |
| `ColorInput` | Colour picker plus hex box |
| `InfoTooltip` | The ⓘ explanation next to a label |
| `FloatingSaveButton` | The floating save button on long pages once the main button is off screen |
| `web/src/lib/unsavedChanges.ts` | Warns before leaving a page with unsaved changes |

## Gotchas already hit

- **Tailwind v4 `col-span-2`** inside a `grid-cols-1 sm:grid-cols-2` grid creates a second column on phones. Use `sm:col-span-2`.
- **Lint rule `react-hooks/set-state-in-effect`**: don't call `setState` synchronously in an effect. For example, close the phone menu in the link's `onClick`, not in an effect watching the path.
- **`next build` in `web/` breaks the running dev server's CSS.** Build in a scratch copy.
- **Phone heights**: use `h-[100dvh]` (with `h-screen` as a fallback) for full-screen layouts, so phone browser bars don't cut the bottom off. The RSVP page also uses container queries (`[container-type:size]`, `100cqmin`) so Odie shrinks to fit.
- **Heroku's backups need `pg_restore` 18+**. Use the `postgres:18` Docker image.
- **The Heroku CLI fails silently when its login expires.** Commands with `2>/dev/null` return empty output that looks like an empty value. Check `heroku auth:whoami` first.
- **Facebook caches link previews.** Re-scrape after changing tags ([Link previews](link-previews.md)).
- **`DATABASE_PRISMA_URL` is a manual copy** of Heroku's `DATABASE_URL` ([Deployment](deployment.md#config-vars)).
