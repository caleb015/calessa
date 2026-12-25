# Link previews

[← Back to the guide](../README.md)

When someone shares a link to the site on Facebook, Messenger, WhatsApp, iMessage, Viber and others, a preview card appears with:

- **A picture**: a 1200×630 crop of the homepage photo. This is a fixed image; changing the hero photo in Settings doesn't change it, so ask your developer if you'd like a different picture.
- **A title**: [Settings → Browser Tab Title](../dashboard/settings.md#browser-tab--sharing).
- **A description**: [Settings → Browser Tab Description](../dashboard/settings.md#browser-tab--sharing).

Every page has the same card, including guests' RSVP links, and it works while the site is hidden.

## Facebook or Messenger shows an old or empty preview

Facebook saves what a link looked like the first time it was shared, and keeps showing that. To refresh it:

1. Go to the [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) and log in.
2. Paste the link, such as `https://raissaandcaleb.com/`, and press **Debug**.
3. Press **Scrape Again**.

Do this for each link that looks wrong, such as the homepage and any RSVP links you've already sent. Messenger uses the same saved copy.

The debugger may warn that **fb:app_id** is missing. You can ignore that: it's only for Facebook's statistics, and previews work without it.
