import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';
import { LanguageProvider } from '@/components/LanguageProvider';
import AppInstallBridge from '@/components/AppInstallBridge';
import GlobalBarcodeScannerListener from '@/components/GlobalBarcodeScannerListener';
import MotherboardBackdrop from '@/components/MotherboardBackdrop';
import Navbar from '@/components/Navbar';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'UniversSolder | Reparación Electrónica y Gestión de Taller · Omaha & UPS',
  description:
    'Plataforma de diagnóstico técnico, envío prepagado UPS, recogida local y seguimiento de reparaciones electrónicas en tiempo real.',
  applicationName: 'UniversSolder',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'UniversSolder',
    statusBarStyle: 'default',
  },
  formatDetection: {
    telephone: false,
  },
  other: {
    google: 'notranslate',
    'mobile-web-app-capable': 'yes',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#090D16' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" translate="no" className={`notranslate ${inter.variable}`}>
      <body className="relative min-h-screen font-sans text-slate-950 selection:bg-snap-green/30">
        <MotherboardBackdrop />
        <LanguageProvider>
          <AuthProvider>
            <AppInstallBridge />
            <GlobalBarcodeScannerListener />
            <Navbar />
            <main className="mobile-app-main relative z-10 mx-auto max-w-6xl px-3.5 pb-24 pt-4 sm:px-6 md:pb-16 md:pt-8">
              {children}
            </main>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
