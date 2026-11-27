import type { MetadataRoute } from 'next';

type SnapFixManifest = MetadataRoute.Manifest & {
  handle_links?: 'auto' | 'preferred' | 'not-preferred';
  launch_handler?: {
    client_mode: string | string[];
  };
};

export default function manifest(): SnapFixManifest {
  return {
    name: 'UniversSolder · Portal de Reparación y Taller',
    short_name: 'UniversSolder',
    description:
      'Portal de clientes y gestión de taller UniversSolder: seguimiento en tiempo real, citas de mantenimiento, recibos y garantías.',
    id: '/',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#090D16',
    theme_color: '#00D64F',
    handle_links: 'preferred',
    launch_handler: {
      client_mode: ['focus-existing', 'auto'],
    },
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
