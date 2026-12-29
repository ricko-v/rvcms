import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@rvcms/next'],
  serverExternalPackages: ['@libsql/client', 'pg', 'nodemailer'],
};

export default nextConfig;
