import type { NextConfig } from 'next';

const isCapacitorBuild = process.env.CAPACITOR_BUILD === 'true';

const nextConfig: NextConfig = {
  // Permite generar bundle estático para Capacitor iOS/Android con CAPACITOR_BUILD=true
  ...(isCapacitorBuild ? { output: 'export' } : {}),
  serverExternalPackages: [
    'firebase-admin',
    'firebase',
    'nodemailer',
    'bcryptjs',
    'web-push',
  ],
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  ...(!isCapacitorBuild
    ? {
        async headers() {
          return [
            {
              source: '/sw.js',
              headers: [
                { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
                { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
                { key: 'Service-Worker-Allowed', value: '/' },
              ],
            },
            {
              source: '/manifest.webmanifest',
              headers: [
                { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
              ],
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
