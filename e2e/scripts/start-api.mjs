// Starts the API for the browser tests: creates and migrates the test database, builds the API into
// api/.e2e-dist (not dist/, which the dev server uses), and runs it with only the test settings.
// Set E2E_SKIP_BUILD=1 to reuse the last build.
import { execSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';
import { API_ENV, DB_URL, SCREENSHOT_ENV } from '../config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const e2eDir = path.resolve(here, '..');
const apiDir = path.resolve(here, '../../api');
const run = (cmd, env = {}) => execSync(cmd, { cwd: apiDir, stdio: 'inherit', env: { ...process.env, ...env } });

// Create the test database if it doesn't exist yet.
const url = new URL(DB_URL);
const dbName = url.pathname.slice(1);
url.pathname = '/postgres';
const admin = new pg.Client({ connectionString: url.toString() });
await admin.connect();
const { rowCount } = await admin.query('select 1 from pg_database where datname = $1', [dbName]);
if (!rowCount) await admin.query(`create database "${dbName}"`);
await admin.end();

run('npx prisma migrate deploy', { DATABASE_PRISMA_URL: DB_URL });
if (!process.env.E2E_SKIP_BUILD) {
  run('npx tsc -p tsconfig.build.json --outDir .e2e-dist --tsBuildInfoFile .e2e-dist/.tsbuildinfo');
}

// Prisma loads api/.env by itself and fills in any setting that isn't already set, so every setting
// in api/.env that the tests don't define is set to empty: the real keys there never reach the tests.
const devEnvFile = path.join(apiDir, '.env');
const blanked = existsSync(devEnvFile)
  ? Object.fromEntries(
      readFileSync(devEnvFile, 'utf8').split(/\r?\n/)
        .map(line => /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1])
        .filter(key => key && !(key in API_ENV))
        .map(key => [key, '']),
    )
  : {};

// Run from the e2e folder (no .env there either), with only the test settings.
const server = spawn(process.execPath, [path.join(apiDir, '.e2e-dist/main.js')], {
  cwd: e2eDir, stdio: 'inherit', env: { PATH: process.env.PATH, ...blanked, ...API_ENV, ...(process.env.E2E_SCREENSHOTS && SCREENSHOT_ENV) },
});
const stop = () => server.kill('SIGTERM');
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
server.on('exit', code => process.exit(code ?? 0));
