import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { validateLoginInput } from '@/lib/security/validator';
import { checkAccountBackoff, recordAuthAttempt } from '@/lib/security/rateLimit';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/security/session';
import { getCloudRegistry, sanitizeUserRecord, SyncedUserRecord } from '@/lib/serverSyncRegistry';
import { verifyPasswordHash } from '@/lib/security/password';
import { isSupabaseServerConfigured, supabaseServer } from '@/lib/supabaseServer';

function matchesIdentifier(
  candidate: { email?: string | null; mobile?: string | null; phone?: string | null },
  emailOrMobile: string
): boolean {
  const normalized = emailOrMobile.trim().toLowerCase();
  const digits = emailOrMobile.replace(/\D/g, '');

  if (candidate.email && candidate.email.trim().toLowerCase() === normalized) {
    return true;
  }
  if (candidate.mobile && candidate.mobile.trim().toLowerCase() === normalized) {
    return true;
  }
  if (digits.length >= 7) {
    if (candidate.mobile && candidate.mobile.replace(/\D/g, '') === digits) {
      return true;
    }
    if (candidate.phone && candidate.phone.replace(/\D/g, '') === digits) {
      return true;
    }
  }
  return false;
}

function timingSafePasswordEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function findUserAccount(
  emailOrMobile: string,
  role: SyncedUserRecord['role']
): Promise<SyncedUserRecord | null> {
  const registry = await getCloudRegistry();
  const fromRegistry = registry.users.find(
    (u) => u.role === role && matchesIdentifier(u, emailOrMobile)
  );
  if (fromRegistry) {
    return fromRegistry;
  }

  if (!isSupabaseServerConfigured) {
    return null;
  }

  try {
    const { data: userAccounts, error: uaError } = await supabaseServer
      .from('user_accounts')
      .select('*')
      .eq('role', role);

    if (!uaError && Array.isArray(userAccounts)) {
      const matched = userAccounts.find((row: any) => matchesIdentifier(row, emailOrMobile));
      if (matched) {
        return {
          ...matched,
          id: String(matched.id),
          name: matched.name || matched.email,
          email: String(matched.email).trim().toLowerCase(),
          role: matched.role,
          status: matched.status || 'active',
        };
      }
    }
  } catch {
    // Table may not exist; ignore and continue fallback
  }

  if (role === 'student') {
    try {
      const { data: students, error: stError } = await supabaseServer
        .from('students')
        .select('*');

      if (!stError && Array.isArray(students)) {
        const matched = students.find((row: any) => matchesIdentifier(row, emailOrMobile));
        if (matched) {
          return {
            ...matched,
            id: String(matched.id),
            name: matched.name || matched.email,
            email: String(matched.email).trim().toLowerCase(),
            role: 'student',
            status: matched.status || 'active',
          };
        }
      }
    } catch {
      // Table may not exist; ignore
    }
  }

  return null;
}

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

    // 4. Account Lookup & Role/Status Verification
    const matchedUser = await findUserAccount(emailOrMobile, role);
    if (!matchedUser) {
      recordAuthAttempt(emailOrMobile, false);
      return NextResponse.json(
        { error: `No active ${role} account found matching these credentials.` },
        { status: 401 }
      );
    }

    const statusLower = (matchedUser.status || '').toLowerCase();
    if (statusLower === 'pending_approval') {
      return NextResponse.json(
        { error: 'Your account is pending administrator approval.' },
        { status: 403 }
      );
    }
    if (statusLower === 'disabled') {
      return NextResponse.json(
        { error: 'Your account has been disabled. Please contact an administrator.' },
        { status: 403 }
      );
    }

    // 5. Server-side Password Verification
    if (matchedUser.passwordHash) {
      if (!verifyPasswordHash(password, matchedUser.passwordHash)) {
        recordAuthAttempt(emailOrMobile, false);
        return NextResponse.json(
          { error: 'Invalid password. Please check your password or use Forgot Password.' },
          { status: 401 }
        );
      }
    } else if (role === 'admin') {
      const expectedAdminPassword = process.env.ADMIN_PASSWORD || 'Admin@Secure2026';
      if (!timingSafePasswordEqual(password, expectedAdminPassword)) {
        recordAuthAttempt(emailOrMobile, false);
        return NextResponse.json(
          { error: 'Invalid administrator credentials.' },
          { status: 401 }
        );
      }
    }

    // Auth Success: Reset consecutive failure records
    recordAuthAttempt(emailOrMobile, true);

    const token = signSessionToken({
      userId: matchedUser.id,
      email: matchedUser.email,
      role: matchedUser.role,
    });

    const res = NextResponse.json({
      success: true,
      message: `Successfully authenticated for ${matchedUser.role} portal.`,
      role: matchedUser.role,
      user: sanitizeUserRecord(matchedUser),
    });

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return res;
  } catch (error: any) {
    return safeErrorResponse(error, 'Authentication processing failed', 500);
  }
}
