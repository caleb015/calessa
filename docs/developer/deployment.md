# Deployment

[← Developer docs](README.md)

Two Heroku apps, deployed from subfolders of this repo with `git subtree`. Older first-deployment notes, including DNS and SSL, are in [HEROKU_DEPLOYMENT.md](../HEROKU_DEPLOYMENT.md).

| | Website | API |
|---|---|---|
| Heroku app | `calessa-web` | `calessa-api` |
| Address | https://raissaandcaleb.com | https://api.raissaandcaleb.com |
| Repo folder | `web/` | `api/` |
| Procfile | `web: npm run start` | `release: npx prisma migrate deploy`, `web: node dist/main.js` |
| Add-ons | — | Heroku Postgres `essential-0` |

## Before you deploy

1. All tests pass, locally and on GitHub (the commit has a green tick). See [Testing](testing.md).
2. Changes are committed on `main`.
3. **If the API change includes a migration**, follow [Production data safety](production-data-safety.md) first: back up, download the backup, rehearse, review the SQL.
4. You're logged in: `heroku auth:whoami`. If the login has expired, run `heroku login`. Git pushes to Heroku fail with "Authentication failed" when it has.

## Deploy commands

From the repo root:

```bash
# API (runs migrations in the release phase)
git subtree push --prefix api heroku main

# Website
git subtree push --prefix web https://git.heroku.com/calessa-web.git main
```

The `heroku` remote points at `calessa-api`. If you deploy both, deploy the API first when the website depends on new API behaviour.

`git push origin main` to GitHub is separate, and doesn't deploy anything.

## The release phase

The API's `release` process runs `npx prisma migrate deploy` before the new version starts. If a migration fails, the release fails and **the previous version keeps running**. The database may still be partly changed, which is one reason to rehearse first.

**Production only ever runs `prisma migrate deploy`.** Never run `migrate dev`, `migrate reset`, `db push` or the seed script against it.

## After deploying

- Check the release: `heroku releases --app calessa-api -n 1` (or `calessa-web`).
- Read the logs if anything looks off: `heroku logs --tail --app calessa-api`.
- Compare row counts per table with your before-deploy numbers, and look at the live pages. See [Production data safety](production-data-safety.md#check-after-deploying).

## Config vars

List them with `heroku config --app calessa-api`. Avoid printing the values in shared terminals or logs.

**calessa-api**: `DATABASE_URL` (managed by Heroku), `DATABASE_PRISMA_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `FRONTEND_URL`, `RESEND_API_KEY`, `FROM_EMAIL`, `CLOUDINARY_URL`, `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET` and `GOOGLE_DRIVE_REDIRECT_URI` (real values, for [Google Drive copies](google-drive.md)), and the `GOOGLE_*`, `FACEBOOK_*` and `X_*` login variables (placeholders).

**calessa-web**: `NEXT_PUBLIC_API_URL`, `NODE_ENV`. Optional: `FACEBOOK_APP_ID`, `NEXT_PUBLIC_SITE_URL`.

**`DATABASE_PRISMA_URL` is a copy of `DATABASE_URL`.** Heroku won't let you overwrite `DATABASE_URL`, and Prisma reads `DATABASE_PRISMA_URL`. If Heroku ever rotates the database credentials (for maintenance or a plan change), copy the new `DATABASE_URL` into `DATABASE_PRISMA_URL`, or the API will lose its database connection.

`NEXT_PUBLIC_*` variables are built into the website when it's built, so changing one needs a redeploy. Other website variables, such as `FACEBOOK_APP_ID`, are read when pages are served, so changing them only needs the restart Heroku does automatically.
