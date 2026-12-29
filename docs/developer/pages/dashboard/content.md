# Content

[← Developer docs](../../README.md) · Couple's view: [Content](../../../guide/dashboard/content.md), [Gallery and guest photos](../../../guide/dashboard/gallery.md)

**Route**: `/dashboard/content` · **File**: `web/src/app/dashboard/content/page.tsx`

One page with tabs, driven by the `SECTIONS` config. Each `SectionConfig` gives the label, API functions (`apiGet`, `apiCreate`, `apiUpdate`, `apiDelete`), `fields` (text, textarea, number, checkbox, datetime, image, images, email), list labels, and optional extras (`details` renders extra content under a card's text).

| Tab | API | Extras |
|---|---|---|
| Events | `/admin/events` | No Published switch. Cards use `details` → `components/dashboard/EventCardDetails.tsx`: when (`eventWhen()`), a warning for odd times (`eventTimeProblem()`, both in `lib/eventSummary.ts`, browser local time like the editor), venue and address, map link (only `http(s)` links are clickable), notes, homepage and display order. |
| Details Page | `/admin/details-page` | Not a list: renders `DetailsPageEditor` |
| Dress Code | `/admin/dress-code-guidelines` | `DressCodeSettingsEditor` header (`/admin/dress-code`); photos per guideline (`ImageListField`) |
| Schedule | `/admin/schedule` | |
| FAQs | `/admin/faqs` | Edited as an accordion, each question with its own form and save |
| Gallery | `/admin/gallery` | `GallerySettingsEditor` header (`/admin/gallery-settings`); thumbnails; quick toggles; Pending approval filter; Upload photos |
| Story | `/admin/story-timeline` | |
| Contact | `/admin/contact` | |

## Behaviour

- **Saving sends only the configured fields** (`pickFields`), so extra fields the API returns aren't sent back.
- **Paging**: 50 items per page (`PAGE_SIZE`), so large galleries stay quick.
- **Quick toggles** (Gallery's Published and On homepage): `PATCH` one field immediately, with a specific message on failure.
- **Pending approval** filter: unpublished items, so guest photos waiting for approval aren't spread across pages.
- **Upload photos** (`bulkImageUpload`): uploads chosen images to Cloudinary 3 at a time, and creates one item per image with `newDefaults` (`isPublished: true, showOnHomepage: true` for the Gallery). `displayOrder` continues after the current highest.
- **Errors**: `failureReason()` turns network failures into "Check your connection and try again." and passes server messages on.
- **Switching tabs** with unsaved settings asks `confirmDiscard()` (`lib/unsavedChanges.ts`).
- **Guest photos** are labelled "Photo from (name)" or "Shared by (name)", and "Pending approval" while unpublished.

**Tests**: `eventCards.test.tsx`, `galleryBulkUpload.test.tsx`, `galleryScale.test.tsx`, `detailsEditors.test.tsx`, `dressCodePhotos.test.tsx`, `leavingUnsaved.test.tsx`; API `content.e2e-spec.ts`, `details-page.e2e-spec.ts`, `gallery-uploads.e2e-spec.ts`.
