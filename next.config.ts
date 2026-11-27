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
};

export default nextConfig;
