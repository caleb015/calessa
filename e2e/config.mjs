// Shared settings for the browser tests. Everything runs on its own ports against its own database,
// so the dev site (3000/3001) and other local servers and its data are never touched, and no real email or upload service is used.
export const WEB_PORT = 3200;
export const API_PORT = 3201;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
export const API_URL = `http://localhost:${API_PORT}`;
/**
 * Where Playwright checks the servers are up. IPv6 loopback, because on WSL with mirrored networking a
 * connection to an unused IPv4 local port hangs for minutes instead of failing, and Playwright checks the
 * ports before starting the servers. Both servers listen on IPv6 too, here and on GitHub's machines.
 */
export const WEB_CHECK_URL = `http://[::1]:${WEB_PORT}`;
export const API_CHECK_URL = `http://[::1]:${API_PORT}/public/settings`;
export const DB_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5434/calessa_browser';

/** Every setting the API reads, given explicitly (it never falls back to api/.env and its real keys). */
export const API_ENV = {
  NODE_ENV: 'test',
  PORT: String(API_PORT),
  DATABASE_PRISMA_URL: DB_URL,
  JWT_SECRET: 'browser-test-secret',
  JWT_EXPIRES_IN: '7d',
  FRONTEND_URL: WEB_URL,
  RESEND_API_KEY: 're_browser_tests_not_a_real_key',
  FROM_EMAIL: 'Browser Tests <tests@example.com>',
  CLOUDINARY_URL: 'cloudinary://000000000000000:browser-test-secret@demo',
  ...Object.fromEntries(['GOOGLE', 'FACEBOOK', 'X'].flatMap(p => [
    [`${p}_CLIENT_ID`, 'mock'], [`${p}_CLIENT_SECRET`, 'mock'], [`${p}_APP_ID`, 'mock'], [`${p}_APP_SECRET`, 'mock'],
    [`${p}_API_KEY`, 'mock'], [`${p}_API_SECRET`, 'mock'],
    [`${p}_AUTH_URL`, 'http://localhost:9/authorize'], [`${p}_TOKEN_URL`, 'http://localhost:9/token'],
    [`${p}_USERINFO_URL`, 'http://localhost:9/userinfo'],
    [`${p}_CALLBACK_URL`, `${API_URL}/auth/callback/${p.toLowerCase()}`],
    [`${p}_LINK_CALLBACK_URL`, `${API_URL}/auth/link/callback/${p.toLowerCase()}`],
  ])),
};

/**
 * Extra settings for the guide screenshots (npm run screenshots): made-up Google Drive client values so
 * the Gallery tab shows the connected Google Drive card. No real Google is contacted.
 */
export const SCREENSHOT_ENV = {
  GOOGLE_DRIVE_CLIENT_ID: 'example-client.apps.googleusercontent.com',
  GOOGLE_DRIVE_CLIENT_SECRET: 'example-secret',
};
