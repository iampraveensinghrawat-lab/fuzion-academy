import { NextRequest, NextResponse } from 'next/server';
import {
  getClientIp,
  checkIpRateLimit,
  createRateLimitResponse,
  EndpointTier,
} from '@/lib/security/rateLimit';

export const config = {
  matcher: ['/api/:path*'],
};

export function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;

  // Determine endpoint tier
  let tier: EndpointTier = 'public';

  if (pathname.startsWith('/api/auth/')) {
    tier = 'auth';
  } else if (
    pathname.startsWith('/api/quizzes') ||
    pathname.startsWith('/api/speaking-evaluate') ||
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
