import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';

export async function GET() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ user: null });
  }
  return NextResponse.json({
    user: {
      id: session.userId,
      email: session.email,
      phone: session.phone,
      phoneVerified: session.phoneVerified,
      name: session.name,
      role: session.role,
      authProvider: session.authProvider,
      emailVerified: session.emailVerified,
      keepSignedIn: session.keepSignedIn,
    },
  });
}
