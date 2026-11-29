import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { safeErrorResponse } from '@/lib/security/errorHandler';

export const dynamic = 'force-dynamic';

// In-memory fallback when Supabase table is not yet created
let memoryStudents: any[] = [];
let deletedStudentKeys: Set<string> = new Set();

const BUILTIN_STUDENT_EMAILS = ['student@fuzion.com', 'priya@fuzion.com'];

export async function GET() {
  try {
    const { data, error } = await supabaseServer
      .from('students')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      const activeMemory = memoryStudents.filter(
        (s) =>
          !deletedStudentKeys.has(s.id) &&
          !(s.email && deletedStudentKeys.has(s.email.toLowerCase()))
      );
      return NextResponse.json({
        students: activeMemory,
        deletedKeys: Array.from(deletedStudentKeys),
      });
    }

    const mapped = (data || []).map((s: any) => ({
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
    const combined = [...mapped];
    for (const ms of memoryStudents) {
      const e = ms.email?.toLowerCase();
      if (e && seen.has(e)) continue;
      if (deletedStudentKeys.has(ms.id) || (e && deletedStudentKeys.has(e))) continue;
      combined.push(ms);
    }

    return NextResponse.json({
      students: combined,
      deletedKeys: Array.from(deletedStudentKeys),
    });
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
      if (BUILTIN_STUDENT_EMAILS.includes(email) || memoryStudents.some((s) => s.email?.toLowerCase() === email)) {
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
      batch: typeof body.batch === 'string' ? body.batch.trim().slice(0, 50) : 'B1-Evening',
      cefrLevel: typeof body.cefrLevel === 'string' ? body.cefrLevel.trim().slice(0, 50) : 'B1 Intermediate',
      xp: typeof body.xp === 'number' ? body.xp : 200,
      attendanceRate: typeof body.attendanceRate === 'number' ? body.attendanceRate : 100,
      status: body.status === 'Pending' || body.status === 'Approved' ? body.status : 'Active',
    };

    // Un-delete if re-created explicitly
    deletedStudentKeys.delete(record.id);
    deletedStudentKeys.delete(record.email);

    const { error } = await supabaseServer.from('students').upsert(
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

    if (error) {
      const idx = memoryStudents.findIndex((s) => s.email === record.email);
      if (idx >= 0) {
        memoryStudents[idx] = record;
      } else {
        memoryStudents.unshift(record);
      }
    }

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

    if (id) deletedStudentKeys.add(id);
    if (email) deletedStudentKeys.add(email);

    memoryStudents = memoryStudents.filter((s) => {
      if (id && s.id === id) return false;
      if (email && s.email?.toLowerCase() === email) return false;
      return true;
    });

    if (id) {
      await supabaseServer.from('students').delete().eq('id', id);
    }
    if (email) {
      await supabaseServer.from('students').delete().ilike('email', email);
    }

    return NextResponse.json({
      success: true,
      deletedKeys: Array.from(deletedStudentKeys),
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to delete student record', 500);
  }
}
