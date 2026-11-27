import { NextResponse } from 'next/server';

/**
 * Android Digital Asset Links para que Android App Links abra directamente
 * la app nativa instalada (com.snapfix.repair) al tocar enlaces del correo.
 */
export async function GET() {
  const fingerprints = (process.env.ANDROID_APP_SHA256_CERT_FINGERPRINTS || '')
    .split(',')
    .map((fp) => fp.trim())
    .filter(Boolean);

  const payload = [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'com.snapfix.repair',
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];

  return NextResponse.json(payload, {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
