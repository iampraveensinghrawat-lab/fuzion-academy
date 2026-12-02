import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { validateResetPasswordInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import {
  consumePasswordResetToken,
  getCloudRegistry,
  patchCloudUser,
} from '@/lib/serverSyncRegistry';
import { hashPassword } from '@/lib/security/password';
import { computePasswordTag, verifyPasswordResetToken } from '@/lib/security/resetToken';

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

    let targetEmail: string | null = null;

    // 1. Primary path: verify stateless HMAC-SHA256 reset token bound to current pwTag
    const hmacPayload = verifyPasswordResetToken(token);
    if (hmacPayload) {
      const cloud = await getCloudRegistry();
      const user = cloud.users.find(
        (u) => u.email.toLowerCase() === hmacPayload.email.toLowerCase()
      );
      if (!user) {
        return NextResponse.json(
          { error: 'Associated user account could not be found.' },
          { status: 404 }
        );
      }
      const currentPwTag = computePasswordTag(user.passwordHash);
      if (currentPwTag !== hmacPayload.pwTag) {
        return NextResponse.json(
          {
            error:
              'This password reset link has already been used. Please request a fresh link if needed.',
          },
          { status: 400 }
        );
      }
      targetEmail = user.email;
    } else {
      // 2. Legacy fallback: check stored single-use SHA-256 token if still in storage
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const stored = await consumePasswordResetToken(tokenHash);
      if (stored) {
        targetEmail = stored.email;
      }
    }

    if (!targetEmail) {
      return NextResponse.json(
        { error: 'Invalid or expired password reset token. Please request a fresh link.' },
        { status: 400 }
      );
    }

    const passwordHash = hashPassword(newPassword);
    const updated = await patchCloudUser({ email: targetEmail }, { passwordHash });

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
