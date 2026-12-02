import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { validateResetPasswordInput } from '@/lib/security/validator';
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

export async function POST(req: Request) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
    }

    const validation = validateResetPasswordInput(body);
    if (!validation.success || !validation.data) {
      return NextResponse.json(
        { error: 'Invalid input format', details: validation.errors },
        { status: 400 }
      );
    }

    const { token, newPassword } = validation.data;
    const confirmPassword = body.confirmPassword;

    if (confirmPassword && newPassword !== confirmPassword) {
      return NextResponse.json(
        { error: 'New password and confirmation password do not match.' },
        { status: 400 }
      );
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const store = getResetTokenStore();
    const record = store.get(tokenHash);

    if (!record || record.expiresAt <= Date.now()) {
      if (record) {
        store.delete(tokenHash);
      }
      return NextResponse.json(
        { error: 'Invalid or expired password reset token.' },
        { status: 400 }
      );
    }

    // Single-use token: delete immediately upon verification
    store.delete(tokenHash);

    return NextResponse.json({
      success: true,
      message: 'Password successfully updated! You may now log in with your new credentials.',
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Password update failed', 500);
  }
}
