// Starts the API for the browser tests: creates and migrates the test database, builds the API into
// api/.e2e-dist (not dist/, which the dev server uses), and runs it with only the test settings.
// Set E2E_SKIP_BUILD=1 to reuse the last build.
import { execSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';
import { API_ENV, DB_URL } from '../config.mjs';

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

// Run from the e2e folder, which has no .env file, so only API_ENV applies.
const server = spawn(process.execPath, [path.join(apiDir, '.e2e-dist/main.js')], {
  cwd: e2eDir, stdio: 'inherit', env: { PATH: process.env.PATH, ...API_ENV },
});
const stop = () => server.kill('SIGTERM');
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
server.on('exit', code => process.exit(code ?? 0));
