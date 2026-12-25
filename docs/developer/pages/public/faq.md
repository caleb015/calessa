# FAQ

[← Developer docs](../../README.md) · Couple's view: [FAQ](../../../guide/site/faq.md)

**Route**: `/faq` · **File**: `web/src/app/(public)/faq/page.tsx` (server component)

**Data**: `GET /public/faqs`, which returns published `FaqItem`s by `displayOrder`.

Groups items by `category`, in order of first appearance; items without one go under "General". Each group uses `components/public/FaqAccordion.tsx`, where tapping a question opens its answer. **Tests**: `FaqAccordion.test.tsx`.
