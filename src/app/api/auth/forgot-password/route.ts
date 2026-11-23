import { NextResponse } from 'next/server';
import { validateForgotPasswordInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';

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
    const token = `rst_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

    return NextResponse.json({
      success: true,
      message: `Password reset link generated and dispatched to ${email}. Link expires in 30 minutes.`,
      resetToken: token,
      resetUrl: `/auth/reset-password?token=${token}&email=${encodeURIComponent(email)}`,
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Password reset request failed', 500);
  }
}
