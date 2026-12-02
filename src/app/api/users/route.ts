import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { getSessionFromRequest } from '@/lib/security/session';
import {
  getCloudRegistry,
  upsertCloudUser,
  patchCloudUser,
  deleteCloudUser,
  sanitizeUserRecord,
  SyncedUserRecord,
} from '@/lib/serverSyncRegistry';
import { hashPassword } from '@/lib/security/password';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: admin access required' }, { status: 403 });
    }

    const [accountsRes, studentsRes, cloud] = await Promise.all([
      supabaseServer.from('user_accounts').select('*').order('created_at', { ascending: false }),
      supabaseServer.from('students').select('*').order('created_at', { ascending: false }),
      getCloudRegistry(),
    ]);

    const deletedSet = new Set(cloud.deletedKeys);
    const combined: SyncedUserRecord[] = [];
    const seenEmails = new Set<string>();

    // 1. Fetch from user_accounts table if present
    if (accountsRes.data && Array.isArray(accountsRes.data)) {
      for (const a of accountsRes.data) {
        const emailLower = (a.email || '').trim().toLowerCase();
        if (!emailLower || seenEmails.has(emailLower)) continue;
        if (deletedSet.has(a.id) || deletedSet.has(emailLower)) continue;
        seenEmails.add(emailLower);
        combined.push({
          id: a.id,
          name: a.name,
          email: emailLower,
          mobile: a.mobile,
          role: a.role || 'student',
          status: a.status || 'active',
          studentCode: a.student_code,
          batch: a.batch,
          cefrLevel: a.cefr_level,
          xp: a.xp,
          attendanceRate: a.attendance_rate,
          qualification: a.qualification,
          experienceYears: a.experience_years,
          specialisation: a.specialisation,
          invitationCodeUsed: a.invitation_code_used,
          createdDate: a.created_date,
        });
      }
    }

    // 2. Fetch from students table if present
    if (studentsRes.data && Array.isArray(studentsRes.data)) {
      for (const s of studentsRes.data) {
        const emailLower = (s.email || '').trim().toLowerCase();
        if (!emailLower || seenEmails.has(emailLower)) continue;
        if (deletedSet.has(s.id) || deletedSet.has(emailLower)) continue;
        seenEmails.add(emailLower);
        combined.push({
          id: s.id,
          name: s.name,
          email: emailLower,
          mobile: s.mobile,
          role: 'student',
          status: (s.status || 'active').toLowerCase() === 'pending' ? 'pending_approval' : 'active',
          batch: s.batch || 'B1-Evening',
          cefrLevel: s.cefr_level || 'B1 Intermediate',
          xp: s.xp ?? 200,
          attendanceRate: s.attendance_rate ?? 100,
        });
      }
    }

    // 3. Merge cloud JSON registry (single source of truth when SQL tables are absent)
    for (const m of cloud.users) {
      const emailLower = m.email.toLowerCase();
      if (seenEmails.has(emailLower)) continue;
      if (deletedSet.has(m.id) || deletedSet.has(emailLower)) continue;
      seenEmails.add(emailLower);
      combined.push(sanitizeUserRecord(m));
    }

    return NextResponse.json(
      {
        users: combined,
        deletedKeys: cloud.deletedKeys,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to fetch user roster', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    const isAdmin = session?.role === 'admin';

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
    const role: SyncedUserRecord['role'] = isAdmin
      ? body.role === 'teacher' || body.role === 'parent' || body.role === 'admin'
        ? body.role
        : 'student'
      : body.role === 'teacher'
        ? 'teacher'
        : body.role === 'parent'
          ? 'parent'
          : 'student';
    const isSignup = body.mode === 'signup';

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }

    // Enforce 1 Email = 1 User on signup
    if (isSignup) {
      const cloud = await getCloudRegistry();
      if (cloud.users.some((u) => u.email.toLowerCase() === email)) {
        return NextResponse.json(
          { error: 'This email is already registered. Please log in instead.' },
          { status: 409 }
        );
      }

      const { data: existingDb } = await supabaseServer
        .from('user_accounts')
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

    const forcedStatus =
      role === 'teacher' ? 'pending_approval' : 'active';

    const record: SyncedUserRecord = {
      id:
        typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `usr-${role.slice(0, 3)}-${Date.now()}`,
      name,
      email,
      mobile: typeof body.mobile === 'string' ? body.mobile.trim().slice(0, 20) : '',
      role,
      status: isAdmin && typeof body.status === 'string' ? body.status : forcedStatus,
      studentCode: body.studentCode,
      batch: body.batch || 'B1-Evening',
      cefrLevel: body.cefrLevel || 'B1 Intermediate',
      course: body.course,
      xp: isAdmin && typeof body.xp === 'number' ? body.xp : 200,
      attendanceRate: isAdmin && typeof body.attendanceRate === 'number' ? body.attendanceRate : 100,
      attendance: isAdmin && typeof body.attendance === 'number' ? body.attendance : undefined,
      testMarks: isAdmin && typeof body.testMarks === 'string' ? body.testMarks : undefined,
      remarks: isAdmin && typeof body.remarks === 'string' ? body.remarks : undefined,
      qualification: body.qualification,
      experienceYears: body.experienceYears,
      specialisation: body.specialisation,
      invitationCodeUsed: body.invitationCodeUsed,
      relationship: body.relationship,
      linkedStudentCodes: Array.isArray(body.linkedStudentCodes)
        ? body.linkedStudentCodes
        : undefined,
      passwordHash:
        typeof body.password === 'string' && body.password.length >= 6
          ? hashPassword(body.password)
          : undefined,
      createdDate:
        body.createdDate ||
        new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    };

    const { user: saved } = await upsertCloudUser(record);

    await supabaseServer.from('user_accounts').upsert(
      [
        {
          id: saved.id,
          name: saved.name,
          email: saved.email,
          mobile: saved.mobile,
          role: saved.role,
          status: saved.status,
          student_code: saved.studentCode,
          batch: saved.batch,
          cefr_level: saved.cefrLevel,
          qualification: saved.qualification,
          experience_years: saved.experienceYears,
          specialisation: saved.specialisation,
          invitation_code_used: saved.invitationCodeUsed,
          created_date: saved.createdDate,
        },
      ],
      { onConflict: 'email' }
    );

    return NextResponse.json({ success: true, user: sanitizeUserRecord(saved) });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to sync user account', 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: admin access required' }, { status: 403 });
    }

    const body = await req.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!id && !email) {
      return NextResponse.json({ error: 'User id or email is required' }, { status: 400 });
    }

    const updates: Partial<SyncedUserRecord> = {};
    if (typeof body.status === 'string' && body.status.trim()) {
      updates.status = body.status.trim();
    }
    if (typeof body.name === 'string' && body.name.trim()) {
      updates.name = body.name.trim().slice(0, 100);
    }
    if (typeof body.mobile === 'string') {
      updates.mobile = body.mobile.trim().slice(0, 20);
    }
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
    if (typeof body.qualification === 'string') {
      updates.qualification = body.qualification.trim();
    }
    if (typeof body.experienceYears === 'string') {
      updates.experienceYears = body.experienceYears.trim();
    }
    if (typeof body.specialisation === 'string') {
      updates.specialisation = body.specialisation.trim();
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided' }, { status: 400 });
    }

    const { user: updated } = await patchCloudUser({ id, email }, updates);

    const dbUpdates: Record<string, unknown> = {};
    if (updates.status !== undefined) dbUpdates.status = updates.status;
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.mobile !== undefined) dbUpdates.mobile = updates.mobile;
    if (updates.batch !== undefined) dbUpdates.batch = updates.batch;
    if (updates.cefrLevel !== undefined) dbUpdates.cefr_level = updates.cefrLevel;

    if (Object.keys(dbUpdates).length > 0) {
      if (id) {
        await supabaseServer.from('user_accounts').update(dbUpdates).eq('id', id);
      }
      if (email) {
        await supabaseServer.from('user_accounts').update(dbUpdates).ilike('email', email);
      }
    }

    return NextResponse.json({ success: true, user: updated ?? undefined });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to update user status', 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: admin access required' }, { status: 403 });
    }

    const id = req.nextUrl.searchParams.get('id')?.trim() || '';
    const email = req.nextUrl.searchParams.get('email')?.trim().toLowerCase() || '';

    if (!id && !email) {
      return NextResponse.json({ error: 'User id or email is required' }, { status: 400 });
    }

    const { deletedKeys } = await deleteCloudUser({ id, email });

    if (id) {
      await supabaseServer.from('user_accounts').delete().eq('id', id);
      await supabaseServer.from('students').delete().eq('id', id);
    }
    if (email) {
      await supabaseServer.from('user_accounts').delete().ilike('email', email);
      await supabaseServer.from('students').delete().ilike('email', email);
    }

    return NextResponse.json({
      success: true,
      deletedKeys,
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to delete user account', 500);
  }
}
