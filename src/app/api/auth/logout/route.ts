import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/security/session';

export async function POST() {
  const res = NextResponse.json({
    success: true,
    message: 'Logged out successfully.',
  });

  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 0,
  });

  return res;
}
