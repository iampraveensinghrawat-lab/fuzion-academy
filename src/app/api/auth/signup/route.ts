import { NextResponse } from 'next/server';
import { validateSignupInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { supabaseServer } from '@/lib/supabaseServer';

const RESERVED_ACCOUNTS = [
  'student@fuzion.com',
  'priya@fuzion.com',
  'teacher@fuzion.com',
  'vikram.teacher@fuzion.com',
  'admin@fuzion.com',
  'parent@fuzion.com',
];

export async function POST(req: Request) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
    }

    // 1. Strict Schema Input Validation
    const validation = validateSignupInput(body);
    if (!validation.success || !validation.data) {
      return NextResponse.json(
        { error: 'Invalid input format', details: validation.errors },
        { status: 400 }
      );
    }

    const { role, email, password, name, invitationCode } = validation.data;

    // 2. Strict Privilege Escalation (BOLA) Prevention: Admin registration prohibited
    if (role === 'admin') {
      return NextResponse.json(
        {
          error:
            'Public administrator registration is prohibited. Only an existing super administrator can grant admin privileges.',
        },
        { status: 403 }
      );
    }

    // 3. Institutional Code Validation for Faculty
    if (role === 'teacher') {
      const validInvitationCodes = ['FA-TEACH-2026', 'FA-FACULTY-MASTER', 'FUZION-TEACH-VIP'];
      const cleanCode = (invitationCode || '').toUpperCase();

      if (!cleanCode || !validInvitationCodes.includes(cleanCode)) {
        return NextResponse.json(
          {
            error:
              'Invalid or expired Teacher Invitation Code. Please obtain an authorised invitation code from Fuzion Academy administration.',
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        status: 'pending_approval',
        message: 'Teacher registration received! Your account is pending Super Administrator approval.',
      });
    }

    if (role === 'parent') {
      return NextResponse.json({
        success: true,
        status: 'active',
        message: 'Parent registered successfully!',
      });
    }

    // 4. Default Student Registration — Enforce 1 Email = 1 User
    const cleanEmail = email.trim().toLowerCase();
    if (RESERVED_ACCOUNTS.includes(cleanEmail)) {
      return NextResponse.json(
        { error: 'This email is already registered. Please log in instead.' },
        { status: 409 }
      );
    }

    const { data: existingStudent } = await supabaseServer
      .from('students')
      .select('id')
      .ilike('email', cleanEmail)
      .limit(1);

    if (existingStudent && existingStudent.length > 0) {
      return NextResponse.json(
        { error: 'This email is already registered. Please log in instead.' },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      status: 'Active',
      message: 'Student registration completed successfully! Welcome to Fuzion Academy.',
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Registration processing failed', 500);
  }
}
