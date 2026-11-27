import { NextResponse } from 'next/server';
import { getActiveDbStatus, getRepository } from '@/lib/db';

export async function GET() {
  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || null;

  try {
    const repo = await getRepository();
    const status = getActiveDbStatus();
    const sample = await repo.findOrderByKey('SFX-2026-84920');
    return NextResponse.json({
      ok: true,
      configuredProvider: status.configuredProvider,
      activeProvider: status.activeProvider,
      fallbackReason: status.fallbackReason ?? null,
      firebaseProjectId: projectId,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      seededSampleFound: Boolean(sample),
      sampleOrderNumber: sample?.orderNumber ?? null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        ok: false,
        firebaseProjectId: projectId,
        error: message,
      },
      { status: 500 }
    );
  }
}
