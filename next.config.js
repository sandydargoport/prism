const { buildSecurityHeaders } = require('./src/lib/utils/securityHeaders');

const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next 16 writes AGENTS.md and CLAUDE.md into the repo root on dev/build.
  // CLAUDE.md here is gitignored and holds this project's own rules, so that
  // generation would quietly replace a file with no copy in git. Off.
  agentRules: false,

  output: 'standalone',
  // Only the browser demo sets this (browser-demo/README.md): it lives under a path.
  basePath: process.env.DEMO_BASE_PATH || undefined,
  reactStrictMode: true,
  serverExternalPackages: ['undici'],

  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.icloud.com' },
      { protocol: 'https', hostname: '*.sharepoint.com' },
      { protocol: 'https', hostname: '*.live.com' },
      { protocol: 'https', hostname: '*.googleusercontent.com' },
      { protocol: 'https', hostname: 'openweathermap.org' },
    ],
    formats: ['image/avif', 'image/webp'],
  },

  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns', '@radix-ui/react-dropdown-menu', '@radix-ui/react-dialog', '@radix-ui/react-select'],
    serverActions: {
      allowedOrigins: ['localhost:3000'],
    },
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: buildSecurityHeaders(),
      },
    ];
  },

  async redirects() {
    return [];
  },

  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = [...(Array.isArray(config.externals) ? config.externals : [config.externals].filter(Boolean)), 'undici'];
    }
    return config;
  },

  env: {
    NEXT_PUBLIC_APP_NAME: 'Prism',
    // The browser demo runs its own service worker (browser-demo/worker.ts).
    NEXT_PUBLIC_BROWSER_DEMO: process.env.DEMO_BASE_PATH ? '1' : '',
    NEXT_PUBLIC_APP_VERSION: require('./package.json').version,
  },
};

module.exports = withBundleAnalyzer(nextConfig);
