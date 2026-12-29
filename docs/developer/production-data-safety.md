# Production data safety

[← Developer docs](README.md)

The live database holds real wedding content and guest data. The Heroku Postgres plan (`essential-0`) has **no point-in-time rollback**, so anything lost is gone unless a backup has it. These rules are also in the repo's [CLAUDE.md](../../CLAUDE.md).

## The rules

1. **Additive migrations only.** New tables and new optional columns. No `DROP`, renames, column type changes, or overwriting existing values. A data copy may only fill empty fields.
2. **"Removing" a field means no longer using it in code.** Keep the column and its values, and make it optional. `WeddingEvent.type` is an example. Physically dropping a column is a separate step that needs explicit approval and a fresh backup.
3. **Back up before every deploy that includes a migration**, and keep a copy off Heroku.
4. **Rehearse on a copy of production** before deploying.
5. **Review each migration's SQL before committing.** Anything destructive is a stop: ask first.
6. **Production only runs `prisma migrate deploy`**, through the release phase.
7. **Don't pre-fill production.** Single-row tables are created from the dashboard, never by a migration or seed.
8. **Don't write to production while testing.** Read-only checks are fine.
9. **Check after deploying**: row counts per table match, and the live pages look unchanged.

## Back up

```bash
heroku pg:backups:capture --app calessa-api
heroku pg:backups --app calessa-api                 # note the new backup's id, e.g. b012
mkdir -p ~/calessa-backups
curl -o ~/calessa-backups/prod-before-<change>-<date>.dump \
  "$(heroku pg:backups:url b012 --app calessa-api)"
```

**Check the download is a real backup.** It should list one `TABLE DATA` entry per table:

```bash
docker run --rm -v ~/calessa-backups:/b postgres:18 pg_restore -l /b/<file>.dump | grep -c "TABLE DATA"
```

Heroku's dumps need `pg_restore` 18 or later; older versions fail with "unsupported version (1.16) in file header". If Docker isn't available, at least confirm `heroku pg:backups:info b012 --app calessa-api` says Completed. For a one-off change to a single table, a CSV export of that table is a useful extra copy.

## Rehearse on a copy

1. Restore the backup into a separate local database:
   ```bash
   createdb -h localhost -p 5433 -U postgres calessa_rehearsal
   docker run --rm --network host -v ~/calessa-backups:/b postgres:18 \
     pg_restore --no-owner --no-acl -d postgresql://postgres:postgres@localhost:5433/calessa_rehearsal /b/<file>.dump
   ```
2. Take a "before" fingerprint: the row count per table and an md5 of each table's rows, e.g.
   `select count(*), md5(string_agg(to_jsonb(t)::text, '' order by t.id)) from "Guest" t;`
3. Run the migration against it:
   `DATABASE_PRISMA_URL=postgresql://…/calessa_rehearsal npx prisma migrate deploy`
4. Take an "after" fingerprint. Existing tables should be unchanged, except for new columns that are empty or have their defaults.

## Check after deploying

Before deploying, record the row count of each table with a read-only query:

```bash
psql "$(heroku config:get DATABASE_URL --app calessa-api)" -c \
  "set default_transaction_read_only = on; select 'guests', count(*) from \"Guest\" union all select 'rsvps', count(*) from \"Rsvp\" …"
```

Run it again after the deploy and compare. Then load the homepage, an RSVP link and the dashboard.

## Deleting production data on request

Sometimes the couple asks for data to be removed, such as test guests. Then:

1. Back up as above, and export the affected rows to CSV.
2. Count the rows first (read-only).
3. Delete inside a guarded transaction that checks the counts and raises an exception (rolling everything back) if they don't match:
   ```sql
   do $$
   declare n int;
   begin
     select count(*) into n from "Guest";
     if n <> 64 then raise exception 'expected 64 guests, found %', n; end if;
     delete from "Guest";
     get diagnostics n = row_count;
     if n <> 64 then raise exception 'deleted % rows, expected 64', n; end if;
   end $$;
   ```
4. Check related tables afterwards. Deleting guests cascades to `Rsvp` and `SeatingAssignment`, and sets `GalleryImage.guestId` to null; photos are kept.

## One-off data scripts

A change that needs existing production rows filled in (never overwritten) gets a script in `api/scripts/` with a dry run by default. Its transaction uses `ONE_OFF_TRANSACTION` (60 s): many small writes over the network to Heroku outlast Prisma's 5-second default, which rolls the whole run back (this happened once on 2026-12-29 and nothing was written). Write mode takes the count the dry run reported and rolls back if it no longer matches. Back up first, run the dry run against production, show the couple what it will add, then apply.

- `scripts/backfill-plus-ones.ts`: creates plus-one guests for RSVPs saved with a `plusOneName` before names became guests. `npx tsx scripts/backfill-plus-ones.ts` (dry run), then `--apply=<count>`. Uses `DATABASE_PRISMA_URL`. Ran against production once, on 2026-12-29 after backup b013 and the deploy of `b8d84ad`: it added 1 plus one. Running it again finds nothing to add.

- `scripts/backfill-contact-details.ts`: copies RSVP emails and phones onto guest profiles where the profile box is empty (`planContactBackfill()` / `applyContactBackfill()` in `rsvp/contact-details.ts`). Dry run by default, then `--apply=<emails>,<phones>`. Never overwrites. Ran against production on 2026-12-29 after backup b014: it filled 39 emails and 24 phones (guests with an email went from 1 to 40). Running it again finds nothing to fill.

## What deletes what

| When you delete | Also deleted | Kept, unlinked |
|---|---|---|
| `Guest` | their `Rsvp`, their `SeatingAssignment` | their plus ones (`plusOneOfId` set to null), their gallery photos (`guestId` set to null) |
| `SeatingTable` | its `SeatingAssignment`s | the guests |
| `User` | their `LinkedProvider`s | all wedding data |
