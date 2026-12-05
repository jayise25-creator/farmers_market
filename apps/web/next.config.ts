import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname, '../../'),
  async rewrites() {
    const rawTarget =
      process.env.API_INTERNAL_URL ??
      process.env.NEXT_PUBLIC_API_URL ??
      'http://127.0.0.1:3001/api/v1';
    const target = rawTarget.replace(/\/+$/, '');
    const buyerTarget = (
      process.env.BUYER_INTERNAL_URL ?? 'http://127.0.0.1:3002'
    ).replace(/\/+$/, '');
    const adminTarget = (
      process.env.ADMIN_INTERNAL_URL ?? 'http://127.0.0.1:3003'
    ).replace(/\/+$/, '');

    return [
      {
        source: '/api/v1/:path*',
        destination: `${target}/:path*`,
      },
      {
        source: '/buyer-site',
        destination: `${buyerTarget}/buyer-site`,
      },
      {
        source: '/buyer-site/:path*',
        destination: `${buyerTarget}/buyer-site/:path*`,
      },
      {
        source: '/admin-site',
        destination: `${adminTarget}/admin-site`,
      },
      {
        source: '/admin-site/:path*',
        destination: `${adminTarget}/admin-site/:path*`,
      },
    ];
  },
};

export default nextConfig;
