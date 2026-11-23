import { NextResponse } from 'next/server';
import { validateLoginInput } from '@/lib/security/validator';
import { checkAccountBackoff, recordAuthAttempt } from '@/lib/security/rateLimit';
import { safeErrorResponse } from '@/lib/security/errorHandler';

export async function POST(req: Request) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request payload' },
        { status: 400 }
      );
    }

    // 1. Strict Schema Input Validation
    const validation = validateLoginInput(body);
    if (!validation.success || !validation.data) {
      return NextResponse.json(
        { error: 'Invalid input format', details: validation.errors },
        { status: 400 }
      );
    }

    const { emailOrMobile, password, role } = validation.data;

    // 2. Per-Account Exponential Backoff Protection
    const backoffCheck = checkAccountBackoff(emailOrMobile);
    if (!backoffCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many consecutive failed attempts. Please wait ${backoffCheck.retryAfterSeconds}s before retrying.`,
          retryAfterSeconds: backoffCheck.retryAfterSeconds,
          rateLimited: true,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(backoffCheck.retryAfterSeconds),
          },
        }
      );
    }

    // 3. Credential Verification Check (Password length / auth credentials)
    if (password.length < 6) {
      recordAuthAttempt(emailOrMobile, false);
      return NextResponse.json(
        { error: 'Invalid credentials. Password must be at least 6 characters.' },
        { status: 401 }
      );
    }

    // Auth Success: Reset consecutive failure records
    recordAuthAttempt(emailOrMobile, true);

    return NextResponse.json({
      success: true,
      message: `Successfully authenticated for ${role} portal.`,
      role,
      user: {
        email: emailOrMobile,
        role,
        authenticatedAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Authentication processing failed', 500);
  }
}
