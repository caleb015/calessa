# Schedule

[← Developer docs](../../README.md) · Couple's view: [Schedule](../../../guide/site/schedule.md)

**Route**: `/schedule` · **File**: `web/src/app/(public)/schedule/page.tsx` (server component)

**Data**: `GET /public/schedule`, which returns published `ScheduleItem`s by `displayOrder`.

Each item shows `timeLabel` (free text, shown as typed), title, description and location. **Tests**: `schedulePage.test.tsx`.
