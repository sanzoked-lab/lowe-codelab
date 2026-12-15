import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const isGitHubPages = process.env.GITHUB_PAGES === 'true';
const explicitBasePath = process.env.LOWE_BASE_PATH?.trim();
const basePath = explicitBasePath
  ? `/${explicitBasePath.replace(/^\/+|\/+$/g, '')}`
  : isGitHubPages
    ? '/lowe-codelab'
    : '';
const root = fileURLToPath(new URL('.', import.meta.url));

const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  basePath,
  assetPrefix: basePath || undefined,
  reactStrictMode: true,
  devIndicators: false,
  // Playwright talks to the dev server over 127.0.0.1; allow its dev resources.
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  // The workspace lives inside a folder that also contains a package-lock.json,
  // so Turbopack must be told which project to treat as the root.
  turbopack: { root },
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_APP_VERSION: '1.7.0',
  },
};

export default nextConfig;












