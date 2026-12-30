# Public layout

[← Developer docs](../../README.md) · Couple's view: [Under Maintenance](../../../guide/site/under-maintenance.md)

Wraps every page under `web/src/app/(public)/`.

## Files

| File | Role |
|---|---|
| `web/src/app/layout.tsx` | Root layout: fonts, global CSS, and [link preview](../../link-previews.md) metadata for every page |
| `web/src/app/(public)/layout.tsx` | Public layout: theme, fonts, navigation, maintenance switch |
| `web/src/app/(public)/loading.tsx` | Loading state while a page's data loads |
| `components/public/DesktopTopNav.tsx`, `FloatingNav.tsx`, `Navbar.tsx` | Top navigation on computers; floating menu button on phones |
| `components/public/SiteFonts.tsx` | Loads the fonts chosen in Settings (Google Fonts or uploaded files) and sets the font CSS variables |
| `components/public/Maintenance.tsx` | The Under Maintenance page |
| `web/src/app/globals.css` | Default theme variables and keyframes |

## What it does

1. Fetches `GET /public/settings`, forwarding the preview token if there is one.
2. **Theme**: each colour set in Settings becomes a CSS variable on the wrapper (`--background`, `--foreground`, `--muted`, `--accent`, `--border`, `--surface`, `--inverse-background`, `--overlay-text`, `--overlay-scrim`). Unset ones fall back to `globals.css`.
3. **Fonts**: `siteFontStyle(settings)` adds the font variables (`font-hero` and others); `<SiteFonts>` loads the files.
4. **Maintenance**: if `isPublic` is false and the request isn't a preview, it renders `<Maintenance>` (names, an illustration, and a countdown to `weddingDate`) instead of the page. When previewing, it renders the page with a yellow banner and a "Back to dashboard" link (`target="_top"`, so it leaves the Preview iframe).
5. Otherwise it renders the navigation and the page.

The homepage draws its own navigation over the hero photo on computers, alongside these.

See [Access](../../access.md#maintenance-mode-ispublic--false) for how the API enforces maintenance.

**Tests**: `maintenancePreview.test.tsx`, `siteFonts.test.tsx`.

**Footer**: a muted "Privacy" link (`components/public/Footer.tsx`) under every page except `/rsvp` and `/rsvp/*`, which fit one screen. The layout reads the path from the `x-pathname` header the middleware sets. See [Privacy](privacy.md).
