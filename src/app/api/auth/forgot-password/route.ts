import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { validateForgotPasswordInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { getCloudRegistry, savePasswordResetToken } from '@/lib/serverSyncRegistry';
import { isEmailDeliveryConfigured, sendPasswordResetEmail } from '@/lib/emailSender';

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

function resolveAppOrigin(req: Request): string {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, '');
  }
  const originHeader = req.headers.get('origin');
  if (originHeader) {
    return originHeader.replace(/\/+$/, '');
  }
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  if (host) {
    return `${proto}://${host}`;
  }
  return 'https://fuzion-academy.vercel.app';
}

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
        { error: 'Please enter a valid registered email address.', details: validation.errors },
        { status: 400 }
      );
    }

    if (!isEmailDeliveryConfigured()) {
      console.error(
        '[forgot-password] Mail transport not configured: set GMAIL_USER & GMAIL_APP_PASSWORD (or RESEND_API_KEY) in environment variables.'
      );
      return NextResponse.json(
        {
          error:
            'Automated password reset emails are currently unavailable while email service setup is pending. Please contact Fuzion Academy Helpline at 9582774387 for instant assistance.',
          needsEmailConfig: true,
        },
        { status: 503 }
      );
    }

    const { email, role } = validation.data;
    const cloud = await getCloudRegistry();

    const matchedUser =
      (role
        ? cloud.users.find((u) => u.email.toLowerCase() === email && u.role === role)
        : undefined) || cloud.users.find((u) => u.email.toLowerCase() === email);

    if (!matchedUser) {
      // Prevent email enumeration while avoiding false positive delivery claims
      return NextResponse.json({
        success: true,
        message: `If an account exists for ${email}, a password reset link has been sent to your email. Please check Inbox and Spam.`,
      });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await savePasswordResetToken({
      tokenHash,
      email: matchedUser.email.toLowerCase(),
      role: matchedUser.role,
      expiresAt: Date.now() + RESET_TOKEN_TTL_MS,
    });

    const origin = resolveAppOrigin(req);
    const resetUrl = `${origin}/auth/reset-password?token=${rawToken}&email=${encodeURIComponent(
      matchedUser.email
    )}&role=${encodeURIComponent(matchedUser.role)}`;

    const mailResult = await sendPasswordResetEmail({
      to: matchedUser.email,
      name: matchedUser.name,
      resetUrl,
      role: matchedUser.role,
    });

    if (!mailResult.sent) {
      return NextResponse.json(
        {
          error:
            mailResult.error ||
            'Could not dispatch password reset email. Please check mail server configuration or contact helpline 9582774387.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Password reset link sent to ${matchedUser.email}. Please check your Gmail Inbox (and Spam/Promotions folder). Link expires in 15 minutes.`,
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Password reset request failed', 500);
  }
}
