import type { NextConfig } from 'next';
import path from 'node:path';

const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').trim().replace(/\/+$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(rawBasePath ? { basePath: rawBasePath } : {}),
  outputFileTracingRoot: path.join(__dirname, '../../'),
  async rewrites() {
    const rawTarget =
      process.env.API_INTERNAL_URL ??
      process.env.NEXT_PUBLIC_API_URL ??
      'http://127.0.0.1:3001/api/v1';
    const target = rawTarget.replace(/\/+$/, '');
    return [
      {
        source: '/api/v1/:path*',
        destination: `${target}/:path*`,
      },
    ];
  },
};

export default nextConfig;
