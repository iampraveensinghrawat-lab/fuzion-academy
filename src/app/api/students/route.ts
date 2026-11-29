import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import {
  memoryUsersRegistry,
  deletedUserKeysRegistry,
  upsertMemoryUser,
  deleteMemoryUser,
} from '@/lib/serverSyncRegistry';

export const dynamic = 'force-dynamic';

const BUILTIN_STUDENT_EMAILS = ['student@fuzion.com', 'priya@fuzion.com'];

export async function GET() {
  try {
    const { data, error } = await supabaseServer
      .from('students')
      .select('*')
      .order('created_at', { ascending: false });

    const memoryStudents = memoryUsersRegistry.filter((u) => u.role === 'student');

    if (error) {
      const activeMemory = memoryStudents.filter(
        (s) =>
          !deletedUserKeysRegistry.has(s.id) &&
          !(s.email && deletedUserKeysRegistry.has(s.email.toLowerCase()))
      );
      return NextResponse.json(
        {
          students: activeMemory,
          deletedKeys: Array.from(deletedUserKeysRegistry),
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const mapped = (data || [])
      .filter(
        (s: any) =>
          !deletedUserKeysRegistry.has(s.id) &&
          !(s.email && deletedUserKeysRegistry.has(s.email.toLowerCase()))
      )
      .map((s: any) => ({
        id: s.id,
        name: s.name,
        email: s.email,
        mobile: s.mobile,
        batch: s.batch || 'B1-Evening',
        cefrLevel: s.cefr_level || 'B1 Intermediate',
        xp: s.xp ?? 200,
        attendanceRate: s.attendance_rate ?? 100,
        status: s.status || 'Active',
      }));

    // Merge without duplicating emails
    const seen = new Set(mapped.map((m: any) => m.email?.toLowerCase()).filter(Boolean));
    const combined: any[] = [...mapped];
    for (const ms of memoryStudents) {
      const e = ms.email?.toLowerCase();
      if (e && seen.has(e)) continue;
      if (deletedUserKeysRegistry.has(ms.id) || (e && deletedUserKeysRegistry.has(e))) continue;
      combined.push(ms);
    }

    return NextResponse.json(
      {
        students: combined,
        deletedKeys: Array.from(deletedUserKeysRegistry),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to fetch enrolled students', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
    const isSignup = body.mode === 'signup';

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }

    // Enforce 1 Email = 1 User on signup
    if (isSignup) {
      if (
        BUILTIN_STUDENT_EMAILS.includes(email) ||
        memoryUsersRegistry.some((s) => s.email?.toLowerCase() === email)
      ) {
        return NextResponse.json(
          { error: 'This email is already registered. Please log in instead.' },
          { status: 409 }
        );
      }

      const { data: existingDb } = await supabaseServer
        .from('students')
        .select('id, email')
        .ilike('email', email)
        .limit(1);

      if (existingDb && existingDb.length > 0) {
        return NextResponse.json(
          { error: 'This email is already registered. Please log in instead.' },
          { status: 409 }
        );
      }
    }

    const record = {
      id: typeof body.id === 'string' ? body.id : `std-${Date.now()}`,
      name,
      email,
      mobile: typeof body.mobile === 'string' ? body.mobile.trim().slice(0, 20) : undefined,
      role: 'student' as const,
      batch: typeof body.batch === 'string' ? body.batch.trim().slice(0, 50) : 'B1-Evening',
      cefrLevel: typeof body.cefrLevel === 'string' ? body.cefrLevel.trim().slice(0, 50) : 'B1 Intermediate',
      xp: typeof body.xp === 'number' ? body.xp : 200,
      attendanceRate: typeof body.attendanceRate === 'number' ? body.attendanceRate : 100,
      status: body.status === 'Pending' || body.status === 'Approved' ? body.status : 'Active',
      studentCode: typeof body.studentCode === 'string' ? body.studentCode : undefined,
    };

    upsertMemoryUser(record);

    await supabaseServer.from('students').upsert(
      [
        {
          id: record.id,
          name: record.name,
          email: record.email,
          mobile: record.mobile,
          batch: record.batch,
          cefr_level: record.cefrLevel,
          xp: record.xp,
          attendance_rate: record.attendanceRate,
          status: record.status,
        },
      ],
      { onConflict: 'email' }
    );

    return NextResponse.json({ success: true, student: record });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to register student record', 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id')?.trim() || '';
    const email = req.nextUrl.searchParams.get('email')?.trim().toLowerCase() || '';

    if (!id && !email) {
      return NextResponse.json({ error: 'Student id or email is required' }, { status: 400 });
    }

    deleteMemoryUser(id, email);

    if (id) {
      await supabaseServer.from('students').delete().eq('id', id);
      await supabaseServer.from('user_accounts').delete().eq('id', id);
    }
    if (email) {
      await supabaseServer.from('students').delete().ilike('email', email);
      await supabaseServer.from('user_accounts').delete().ilike('email', email);
    }

    return NextResponse.json({
      success: true,
      deletedKeys: Array.from(deletedUserKeysRegistry),
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to delete student record', 500);
  }
}
