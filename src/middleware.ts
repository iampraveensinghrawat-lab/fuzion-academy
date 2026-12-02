import { NextRequest, NextResponse } from 'next/server';
import {
  getClientIp,
  checkIpRateLimit,
  createRateLimitResponse,
  EndpointTier,
} from '@/lib/security/rateLimit';

export const config = {
  matcher: ['/api/:path*', '/admin/:path*', '/teacher/:path*'],
};

const SESSION_COOKIE_NAME = 'fa_session';
const VALID_ROLES = new Set(['student', 'teacher', 'admin', 'parent']);

interface EdgeSessionPayload {
  userId: string;
  email: string;
  role: 'student' | 'teacher' | 'admin' | 'parent';
  exp: number;
}

function base64UrlToUint8Array(base64Url: string): Uint8Array | null {
  try {
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function verifySessionTokenEdge(token?: string): Promise<EdgeSessionPayload | null> {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  const [encodedPayload, providedSig] = parts;
  const sigBytes = base64UrlToUint8Array(providedSig);
  const payloadBytes = base64UrlToUint8Array(encodedPayload);
  if (!sigBytes || !payloadBytes) {
    return null;
  }

  try {
    const secret = process.env.SESSION_SECRET || 'fuzion-dev-ephemeral-secret-change-in-prod';
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      encoder.encode(encodedPayload)
    );

    if (!isValid) {
      return null;
    }

    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as Partial<EdgeSessionPayload>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.role !== 'string' ||
      !VALID_ROLES.has(parsed.role) ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    return parsed as EdgeSessionPayload;
  } catch {
    return null;
  }
}

export async function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;

  if (pathname.startsWith('/admin') || pathname.startsWith('/teacher')) {
    const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionTokenEdge(token);

    if (pathname.startsWith('/admin')) {
      if (!session || session.role !== 'admin') {
        return NextResponse.redirect(new URL('/auth/admin/login', req.url));
      }
    } else if (pathname.startsWith('/teacher')) {
      if (!session || (session.role !== 'teacher' && session.role !== 'admin')) {
        return NextResponse.redirect(new URL('/auth/teacher/login', req.url));
      }
    }

    return NextResponse.next();
  }

  // Determine endpoint tier
  let tier: EndpointTier = 'public';

  if (pathname.startsWith('/api/auth/')) {
    tier = 'auth';
  } else if (
    pathname.startsWith('/api/quizzes') ||
    pathname.startsWith('/api/homework') ||
    pathname.startsWith('/api/speaking-evaluate') ||
    pathname.startsWith('/api/parent/') ||
    pathname.endsWith('-upload')
  ) {
    tier = 'user';
  } else {
    tier = 'public';
  }

  const clientIp = getClientIp(req);
  const result = checkIpRateLimit(clientIp, tier);

  if (!result.allowed) {
    return createRateLimitResponse(
      `Too many requests to ${tier} endpoints. Please wait ${result.retryAfterSeconds}s before retrying.`,
      result.limit,
      result.remaining,
      result.resetSeconds,
      result.retryAfterSeconds
    );
  }

  const res = NextResponse.next();
  res.headers.set('X-RateLimit-Limit', String(result.limit));
  res.headers.set('X-RateLimit-Remaining', String(result.remaining));
  res.headers.set('X-RateLimit-Reset', String(result.resetSeconds));

  return res;
}
