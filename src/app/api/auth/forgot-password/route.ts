import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { validateForgotPasswordInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';

interface ResetTokenRecord {
  email: string;
  expiresAt: number;
}

const globalForResetTokens = globalThis as typeof globalThis & {
  __fuzionResetTokens?: Map<string, ResetTokenRecord>;
};

function getResetTokenStore(): Map<string, ResetTokenRecord> {
  if (!globalForResetTokens.__fuzionResetTokens) {
    globalForResetTokens.__fuzionResetTokens = new Map<string, ResetTokenRecord>();
  }
  return globalForResetTokens.__fuzionResetTokens;
}

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

export async function POST(req: Request) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
    }

    const validation = validateForgotPasswordInput(body);
    if (!validation.success || !validation.data) {
      return NextResponse.json(
        { error: 'Invalid email format', details: validation.errors },
        { status: 400 }
      );
    }

    const { email } = validation.data;
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const store = getResetTokenStore();
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      if (record.expiresAt <= now) {
        store.delete(key);
      }
    }

    store.set(tokenHash, {
      email,
      expiresAt: now + RESET_TOKEN_TTL_MS,
    });

    return NextResponse.json({
      success: true,
      message: `If an account exists for ${email}, a password reset link has been dispatched. Link expires in 15 minutes.`,
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Password reset request failed', 500);
  }
}
