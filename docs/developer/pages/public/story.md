# Our Story

[← Developer docs](../../README.md) · Couple's view: [Our Story](../../../guide/site/story.md)

**Route**: `/story` · **File**: `web/src/app/(public)/story/page.tsx` (server component)

**Data**: `GET /public/story`, which returns published `StoryTimelineItem`s ordered by `displayOrder`.

Renders a vertical timeline: date label, title, description and optional photo per item. Edited in [Content → Story](../dashboard/content.md).
