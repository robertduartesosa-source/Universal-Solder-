import type { MetadataRoute } from 'next';

type UniversSolderManifest = MetadataRoute.Manifest & {
  handle_links?: 'auto' | 'preferred' | 'not-preferred';
  display_override?: string[];
  launch_handler?: {
    client_mode: string | string[];
  };
};

export default function manifest(): UniversSolderManifest {
  return {
    name: 'UniversSolder · Reparación Electrónica y Taller',
    short_name: 'UniversSolder',
    description:
      'App móvil UniversSolder: cotiza tu equipo, rastrea reparaciones en tiempo real, gestiona garantías y coordina envíos UPS o recogida local.',
    id: '/',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait-primary',
    background_color: '#090D16',
    theme_color: '#090D16',
    categories: ['utilities', 'productivity', 'business'],
    handle_links: 'preferred',
    launch_handler: {
      client_mode: ['focus-existing', 'auto'],
    },
    shortcuts: [
      {
        name: 'Cotizar mi Equipo',
        short_name: 'Cotizar',
        description: 'Toma una foto de la falla y recibe tu cotización directa',
        url: '/diagnose?quote=1',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Portal Cliente',
        short_name: 'Mi Portal',
        description: 'Consulta tus órdenes activas, recibos y garantías',
        url: '/dashboard',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Rastrear Orden',
        short_name: 'Rastrear',
        description: 'Sigue el estado de tu reparación en tiempo real',
        url: '/track',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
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
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
