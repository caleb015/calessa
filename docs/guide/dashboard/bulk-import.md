# Bulk import

[← Back to the guide](../README.md) · Dashboard → **Guests** → **Bulk Import**

Add many guests at once by pasting from a spreadsheet.

![Bulk Import, with two guests typed in](../images/bulk-import.jpg)

## The columns

One guest per line, with the columns in this order:

| # | Column | Required? | Example |
|---|---|---|---|
| 1 | **Name** | Yes | Marco Reyes |
| 2 | **Email** | No | marco@example.com |
| 3 | **Group** | No | Family |
| 4 | **Phone** | No | 0917 123 4567 |
| 5 | **Plus one of** | No | the name of the guest they're coming with |
| 6 | **Party name** | No | The Reyes Family |

Leave any column empty to skip it. You can stop after the name.

## Two ways to paste

**From a spreadsheet** (Google Sheets, Excel, Numbers): set up columns in the order above, select the rows (not the header row), copy, and paste into the box.

**Typed by hand**: separate values with commas, and leave a gap for any column you skip:

```
Marco Reyes, marco@example.com, Family, , , The Reyes Family
Ella Reyes, , Family, , Marco Reyes
Maria Santos, maria@example.com, Friends, 0917 123 4567
Lola Nena
```

When typing by hand, don't use commas inside a value, such as in a party name. Paste from a spreadsheet instead.

Then press **Import**.

## Plus ones in an import

The **Plus one of** column takes the **name** of the guest they're coming with. That person can be:

- already on your guest list,
- anywhere else in the same import, above or below.

Names are matched ignoring upper and lower case and extra spaces. They must otherwise match exactly.

## After importing

You'll see "✓ 12 added, 2 skipped". Each skipped line is listed with the reason, for example:

- **No guest named "…"**: the "Plus one of" name doesn't match anyone. Check the spelling.
- **More than one guest is named "…"**: two guests have that name, so it's unclear which one. Link this person by hand from their profile instead.
- **A guest can't be their own plus one**
- **These guests are set as each other's plus ones**: a loop.
- **Not added because "…" (line N) wasn't added**: the person they're coming with was skipped, so fix that line first.
- **email must be an email**: the email isn't a valid address.

**Skipped lines stay in the box**, so you can fix them and press **Import** again. Lines that worked are removed from the box.

## Good to know

- Each new guest gets their own invitation code automatically.
- Allowed party size starts at 1, and "Plus-one allowed" and "Requires meal selection" start unticked. Change them on each guest's [profile](guest-profile.md).
- The import doesn't check for people already on the list, so importing the same name twice creates two guests.
