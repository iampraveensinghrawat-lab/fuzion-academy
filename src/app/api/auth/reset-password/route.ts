import { NextResponse } from 'next/server';
import { validateResetPasswordInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';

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

    const { newPassword } = validation.data;
    const confirmPassword = body.confirmPassword;

    if (confirmPassword && newPassword !== confirmPassword) {
      return NextResponse.json(
        { error: 'New password and confirmation password do not match.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Password successfully updated! You may now log in with your new credentials.',
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Password update failed', 500);
  }
}
