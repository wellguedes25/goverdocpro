import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth-guard';
import { SESSION_COOKIE_NAME } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireSession();
  if (auth.errorResponse) {
    const res = NextResponse.json({ authenticated: false }, { status: 401 });
    res.cookies.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return res;
  }

  return NextResponse.json({
    authenticated: true,
    session: auth.session,
    user: auth.user,
  });
}
