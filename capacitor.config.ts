import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.snapfix.repair',
  appName: 'UniversSolder',
  webDir: 'out',
  server: {
    // En producción móvil, apunta a tu backend Next.js desplegado (Vercel / Cloud Run)
    // url: 'https://app.snapfix.io',
    androidScheme: 'https',
  },
  plugins: {
    Camera: {
      presentationStyle: 'fullscreen',
    },
  },
};

export default config;
