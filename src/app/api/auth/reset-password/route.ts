import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { validateResetPasswordInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { consumePasswordResetToken, patchCloudUser } from '@/lib/serverSyncRegistry';
import { hashPassword } from '@/lib/security/password';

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
        { error: 'Invalid password reset request.', details: validation.errors },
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
    const record = await consumePasswordResetToken(tokenHash);

    if (!record) {
      return NextResponse.json(
        { error: 'Invalid or expired password reset token. Please request a fresh link.' },
        { status: 400 }
      );
    }

    const passwordHash = hashPassword(newPassword);
    const updated = await patchCloudUser({ email: record.email }, { passwordHash });

    if (!updated.user) {
      return NextResponse.json(
        { error: 'Associated user account could not be found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      role: updated.user.role,
      message: 'Password successfully updated! You may now log in with your new password.',
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Password update failed', 500);
  }
}
