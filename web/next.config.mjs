// @type {import('next').NextConfig}
const nextConfig = {
  basePath: '',
  // The browser tests build into their own folder, so they never touch the dev server's .next folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
      { protocol: 'http', hostname: '**' },
    ],
  },
};

export default nextConfig;
