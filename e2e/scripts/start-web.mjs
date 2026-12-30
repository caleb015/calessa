// Starts the website for the browser tests: a production build into web/.next-e2e (the dev server's
// .next folder is left alone), pointed at the test API, served on the test port.
// Set E2E_SKIP_BUILD=1 to reuse the last build.
import { execSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { API_URL, WEB_PORT } from '../config.mjs';

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web');
const env = { ...process.env, NEXT_DIST_DIR: '.next-e2e', NEXT_PUBLIC_API_URL: API_URL, NEXT_TELEMETRY_DISABLED: '1' };

if (!process.env.E2E_SKIP_BUILD) {
  // A build rewrites next-env.d.ts and tsconfig.json to mention .next-e2e; put both back afterwards,
  // so the dev setup and git are left exactly as they were.
  const files = ['next-env.d.ts', 'tsconfig.json'].map(f => path.join(webDir, f));
  const before = files.map(f => (existsSync(f) ? readFileSync(f, 'utf8') : null));
  try {
    execSync('npx next build', { cwd: webDir, stdio: 'inherit', env });
  } finally {
    files.forEach((f, i) => { if (before[i] !== null) writeFileSync(f, before[i]); });
  }
}

const server = spawn('npx', ['next', 'start', '-p', String(WEB_PORT)], { cwd: webDir, stdio: 'inherit', env });
const stop = () => server.kill('SIGTERM');
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
server.on('exit', code => process.exit(code ?? 0));
