import { NextResponse } from 'next/server';

/**
 * iOS Apple App Site Association (Universal Links) para abrir enlaces
 * de avisos directamente dentro de la app nativa instalada (com.snapfix.repair).
 */
export async function GET() {
  const teamId = (process.env.APPLE_TEAM_ID || 'TEAMID').trim();
  const appId = `${teamId}.com.snapfix.repair`;

  const payload = {
    applinks: {
      apps: [],
      details: [
        {
          appID: appId,
          appIDs: [appId],
          paths: ['/client-access*', '/dashboard*', '/track*', '/'],
        },
      ],
    },
    webcredentials: {
      apps: [appId],
    },
  };

  return NextResponse.json(payload, {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
