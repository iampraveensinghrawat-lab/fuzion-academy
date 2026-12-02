import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { getSessionFromRequest } from '@/lib/security/session';
import {
  getCloudRegistry,
  upsertCloudUser,
  patchCloudUser,
  deleteCloudUser,
  SyncedUserRecord,
} from '@/lib/serverSyncRegistry';
import { hashPassword } from '@/lib/security/password';

export const dynamic = 'force-dynamic';

const BUILTIN_STUDENT_EMAILS = ['student@fuzion.com', 'priya@fuzion.com'];

function normalizeStudentStatus(status?: string): 'Active' | 'Pending' | 'Approved' {
  const s = (status || '').trim().toLowerCase();
  if (s === 'pending' || s === 'pending_approval') return 'Pending';
  if (s === 'approved') return 'Approved';
  return 'Active';
}

function normalizeFeeHistory(raw: unknown) {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .slice(0, 50)
    .map((entry: any, idx: number) => ({
      id:
        typeof entry?.id === 'string' && entry.id.trim()
          ? entry.id.trim().slice(0, 60)
          : `fee-${Date.now()}-${idx}`,
      title:
        typeof entry?.title === 'string' && entry.title.trim()
          ? entry.title.trim().slice(0, 120)
          : 'Tuition Installment',
      amount:
        typeof entry?.amount === 'string' && entry.amount.trim()
          ? entry.amount.trim().slice(0, 40)
          : '₹0',
      date:
        typeof entry?.date === 'string' && entry.date.trim()
          ? entry.date.trim().slice(0, 40)
          : new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      method:
        typeof entry?.method === 'string' && entry.method.trim()
          ? entry.method.trim().slice(0, 40)
          : 'UPI',
      status: (entry?.status === 'Unpaid' ? 'Unpaid' : 'Paid') as 'Paid' | 'Unpaid',
    }));
}

function normalizeFeeStatus(raw: unknown): 'Paid' | 'Unpaid' | 'Partial' | undefined {
  if (raw === 'Paid' || raw === 'Unpaid' || raw === 'Partial') return raw;
  return undefined;
}

function mapCloudStudent(u: SyncedUserRecord) {
  const attendance = typeof u.attendance === 'number' ? u.attendance : u.attendanceRate ?? 100;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    mobile: u.mobile,
    phone: u.phone,
    studentCode: u.studentCode,
    batch: u.batch || 'B1-Evening',
    cefrLevel: u.cefrLevel || 'B1 Intermediate',
    xp: u.xp ?? 200,
    attendanceRate: u.attendanceRate ?? attendance,
    attendance,
    testMarks: u.testMarks || 'Pending',
    remarks: u.remarks || '',
    feeStatus: u.feeStatus || 'Unpaid',
    feeHistory: Array.isArray(u.feeHistory) ? u.feeHistory : [],
    status: normalizeStudentStatus(u.status),
  };
}

export async function GET() {
  try {
    const [dbRes, cloud] = await Promise.all([
      supabaseServer.from('students').select('*').order('created_at', { ascending: false }),
      getCloudRegistry(),
    ]);

    const deletedSet = new Set(cloud.deletedKeys);
    const cloudStudents = cloud.users
      .filter((u) => u.role === 'student')
      .filter((s) => !deletedSet.has(s.id) && !(s.email && deletedSet.has(s.email.toLowerCase())))
      .map(mapCloudStudent);

    if (dbRes.error) {
      return NextResponse.json(
        {
          students: cloudStudents,
          deletedKeys: cloud.deletedKeys,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const mappedDb = (dbRes.data || [])
      .filter(
        (s: any) =>
          !deletedSet.has(s.id) && !(s.email && deletedSet.has(String(s.email).toLowerCase()))
      )
      .map((s: any) => ({
        id: s.id,
        name: s.name,
        email: String(s.email || '').toLowerCase(),
        mobile: s.mobile,
        phone: s.phone,
        batch: s.batch || 'B1-Evening',
        cefrLevel: s.cefr_level || 'B1 Intermediate',
        xp: s.xp ?? 200,
        attendanceRate: s.attendance_rate ?? 100,
        attendance: s.attendance ?? s.attendance_rate ?? 100,
        testMarks: s.test_marks || 'Pending',
        remarks: s.remarks || '',
        status: normalizeStudentStatus(s.status),
      }));

    // Merge without duplicating emails; prefer cloud fields if DB lacks them
    const seen = new Set(mappedDb.map((m: any) => m.email?.toLowerCase()).filter(Boolean));
    const combined: any[] = [...mappedDb];
    for (const cs of cloudStudents) {
      const e = cs.email?.toLowerCase();
      if (e && seen.has(e)) continue;
      if (e) seen.add(e);
      combined.push(cs);
    }

    return NextResponse.json(
      {
        students: combined,
        deletedKeys: cloud.deletedKeys,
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

    if (!isSignup) {
      const session = getSessionFromRequest(req);
      if (!session) {
        return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
      }
      if (session.role !== 'admin' && session.role !== 'teacher') {
        return NextResponse.json(
          { error: 'Forbidden: teacher or admin access required' },
          { status: 403 }
        );
      }
    }

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }

    // Enforce 1 Email = 1 User on signup
    if (isSignup) {
      const cloud = await getCloudRegistry();
      if (
        BUILTIN_STUDENT_EMAILS.includes(email) ||
        cloud.users.some((s) => s.email?.toLowerCase() === email)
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

    const attendanceVal = isSignup
      ? 100
      : typeof body.attendance === 'number'
        ? body.attendance
        : typeof body.attendanceRate === 'number'
          ? body.attendanceRate
          : 100;

    const record: SyncedUserRecord = {
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : `std-${Date.now()}`,
      name,
      email,
      mobile: typeof body.mobile === 'string' ? body.mobile.trim().slice(0, 20) : undefined,
      phone: typeof body.phone === 'string' ? body.phone.trim().slice(0, 25) : undefined,
      role: 'student',
      batch: typeof body.batch === 'string' ? body.batch.trim().slice(0, 50) : 'B1-Evening',
      cefrLevel:
        typeof body.cefrLevel === 'string' ? body.cefrLevel.trim().slice(0, 50) : 'B1 Intermediate',
      xp: isSignup ? 200 : typeof body.xp === 'number' ? body.xp : 200,
      attendanceRate: attendanceVal,
      attendance: attendanceVal,
      testMarks:
        !isSignup && typeof body.testMarks === 'string' && body.testMarks.trim()
          ? body.testMarks.trim().slice(0, 40)
          : undefined,
      remarks:
        !isSignup && typeof body.remarks === 'string' ? body.remarks.trim().slice(0, 500) : undefined,
      feeStatus: !isSignup ? normalizeFeeStatus(body.feeStatus) : 'Unpaid',
      feeHistory: !isSignup ? normalizeFeeHistory(body.feeHistory) : undefined,
      status: isSignup
        ? 'Active'
        : body.status === 'Pending' || body.status === 'Approved' || body.status === 'Active'
          ? body.status
          : 'Active',
      studentCode: typeof body.studentCode === 'string' ? body.studentCode : undefined,
      passwordHash:
        isSignup && typeof body.password === 'string' && body.password.length >= 6
          ? hashPassword(body.password)
          : undefined,
    };

    const { user: saved } = await upsertCloudUser(record);

    await supabaseServer.from('students').upsert(
      [
        {
          id: saved.id,
          name: saved.name,
          email: saved.email,
          mobile: saved.mobile,
          batch: saved.batch,
          cefr_level: saved.cefrLevel,
          xp: saved.xp,
          attendance_rate: saved.attendanceRate,
          status: saved.status,
        },
      ],
      { onConflict: 'email' }
    );

    return NextResponse.json({ success: true, student: mapCloudStudent(saved) });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to register student record', 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!id && !email) {
      return NextResponse.json({ error: 'Student id or email is required' }, { status: 400 });
    }

    const isStaff = session.role === 'admin' || session.role === 'teacher';
    if (!isStaff) {
      const sessionEmail = session.email.toLowerCase();
      const isSelf = (email && email === sessionEmail) || (!email && id && id === session.userId);
      if (!isSelf) {
        return NextResponse.json(
          { error: 'Forbidden: you can only update your own profile' },
          { status: 403 }
        );
      }
    }

    const updates: Partial<SyncedUserRecord> = {};
    if (typeof body.name === 'string' && body.name.trim()) {
      updates.name = body.name.trim().slice(0, 100);
    }
    if (typeof body.mobile === 'string') {
      updates.mobile = body.mobile.trim().slice(0, 20);
    }
    if (typeof body.phone === 'string') {
      updates.phone = body.phone.trim().slice(0, 25);
    }
    if (isStaff) {
      if (typeof body.batch === 'string' && body.batch.trim()) {
        updates.batch = body.batch.trim().slice(0, 50);
      }
      if (typeof body.cefrLevel === 'string' && body.cefrLevel.trim()) {
        updates.cefrLevel = body.cefrLevel.trim().slice(0, 50);
      }
      if (typeof body.testMarks === 'string') {
        updates.testMarks = body.testMarks.trim().slice(0, 40);
      }
      if (typeof body.remarks === 'string') {
        updates.remarks = body.remarks.trim().slice(0, 500);
      }
      if (typeof body.status === 'string' && body.status.trim()) {
        updates.status = body.status.trim();
      }
      const nextFeeStatus = normalizeFeeStatus(body.feeStatus);
      if (nextFeeStatus) {
        updates.feeStatus = nextFeeStatus;
      }
      const nextFeeHistory = normalizeFeeHistory(body.feeHistory);
      if (nextFeeHistory !== undefined) {
        updates.feeHistory = nextFeeHistory;
      }
      if (typeof body.xp === 'number' && Number.isFinite(body.xp)) {
        updates.xp = body.xp;
      }
      if (typeof body.attendance === 'number' && Number.isFinite(body.attendance)) {
        updates.attendance = body.attendance;
        updates.attendanceRate = body.attendance;
      } else if (typeof body.attendanceRate === 'number' && Number.isFinite(body.attendanceRate)) {
        updates.attendanceRate = body.attendanceRate;
        updates.attendance = body.attendanceRate;
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided' }, { status: 400 });
    }

    const { user: updated } = await patchCloudUser({ id, email }, updates);

    const dbUpdates: Record<string, unknown> = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.batch !== undefined) dbUpdates.batch = updates.batch;
    if (updates.cefrLevel !== undefined) dbUpdates.cefr_level = updates.cefrLevel;
    if (updates.status !== undefined) dbUpdates.status = updates.status;
    if (updates.xp !== undefined) dbUpdates.xp = updates.xp;
    if (updates.attendanceRate !== undefined) dbUpdates.attendance_rate = updates.attendanceRate;

    let dbError: unknown = null;
    if (Object.keys(dbUpdates).length > 0) {
      if (id) {
        const res = await supabaseServer.from('students').update(dbUpdates).eq('id', id);
        dbError = res.error;
      } else if (email) {
        const res = await supabaseServer.from('students').update(dbUpdates).ilike('email', email);
        dbError = res.error;
      }
    }

    if (!updated && dbError) {
      return NextResponse.json({ error: 'Student record not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      student: updated ? mapCloudStudent(updated) : undefined,
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to update student record', 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin' && session.role !== 'teacher') {
      return NextResponse.json(
        { error: 'Forbidden: teacher or admin access required' },
        { status: 403 }
      );
    }

    const id = req.nextUrl.searchParams.get('id')?.trim() || '';
    const email = req.nextUrl.searchParams.get('email')?.trim().toLowerCase() || '';

    if (!id && !email) {
      return NextResponse.json({ error: 'Student id or email is required' }, { status: 400 });
    }

    const { deletedKeys } = await deleteCloudUser({ id, email });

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
      deletedKeys,
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to delete student record', 500);
  }
}
