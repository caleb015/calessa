# Link previews

[← Developer docs](README.md)

The cards shown when a link to the site is shared (Facebook, Messenger, WhatsApp, iMessage, X…).

## Where the tags come from

`generateMetadata()` in [`web/src/app/layout.tsx`](../../web/src/app/layout.tsx), the **root** layout, so every page gets them, Under Maintenance included:

| Tag | Value |
|---|---|
| `<title>`, `og:title`, `twitter:title` | `WeddingSettings.siteTitle`, else `NEXT_PUBLIC_APP_NAME`, else "Caleb & Raissa" |
| `description`, `og:description` | `siteDescription`, else `NEXT_PUBLIC_APP_SUBTITLE`, else a default line |
| `og:site_name`, `og:image:alt` | "<coupleNameA> & <coupleNameB>" |
| `og:image` (1200×630), `twitter:image` | `/images/link-preview.jpg`, a fixed crop of the hero photo (`LINK_PREVIEW_IMAGE` in `web/src/lib/linkPreview.ts`). It doesn't follow the hero photo setting. |
| `og:url` | The page's own address (see below) |
| `og:type`, `twitter:card` | `website`, `summary_large_image` |
| `fb:app_id` | Only when the website's `FACEBOOK_APP_ID` config var is set. It isn't, because there's no real Facebook app. |
| Icons | The Settings monogram, resized |

`metadataBase` is `NEXT_PUBLIC_SITE_URL` (default `https://raissaandcaleb.com`), so relative image paths become full URLs.

## `og:url`

Root layouts don't know the current path, so [`web/src/middleware.ts`](../../web/src/middleware.ts) adds it as a request header:

1. The middleware runs on every page. Its matcher skips `_next/`, `api/` and paths with a file extension. It sets `x-pathname` (`PATHNAME_HEADER` in `lib/linkPreview.ts`) to the request's pathname, replacing any value the visitor sent.
2. `pageUrl()` in the root layout reads the header and builds `og:url` by appending the path to the site's own origin. Leading slashes and backslashes collapse to one and any query is dropped, so a crafted path like `//evil.example` can't point the card at another site. Without the header, it uses the homepage.

Tests: `web/src/__tests__/linkPreview.test.ts` and `middleware.test.ts`.

## Facebook caching

Facebook caches a URL's tags the first time it's shared, and Messenger uses the same cache. After changing tags, re-scrape each affected URL in the [Sharing Debugger](https://developers.facebook.com/tools/debug/) with **Scrape Again**. The debugger's "missing fb:app_id" warning can be ignored.

To check what crawlers get, fetch a page as Facebook's crawler and look for the tags:

```bash
curl -s -A "facebookexternalhit/1.1" https://raissaandcaleb.com/rsvp/ABCD1234 | grep -o '<meta property="og:[^>]*>'
```
