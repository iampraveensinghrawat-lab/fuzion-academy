import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import {
  memoryUsersRegistry,
  deletedUserKeysRegistry,
  upsertMemoryUser,
  deleteMemoryUser,
  SyncedUserRecord,
} from '@/lib/serverSyncRegistry';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const combined: SyncedUserRecord[] = [];
    const seenEmails = new Set<string>();

    // 1. Fetch from user_accounts table if present
    const { data: accountsData } = await supabaseServer
      .from('user_accounts')
      .select('*')
      .order('created_at', { ascending: false });

    if (accountsData && Array.isArray(accountsData)) {
      for (const a of accountsData) {
        const emailLower = (a.email || '').trim().toLowerCase();
        if (!emailLower || seenEmails.has(emailLower)) continue;
        if (deletedUserKeysRegistry.has(a.id) || deletedUserKeysRegistry.has(emailLower)) continue;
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

    // 2. Also fetch from students table to ensure all student signups appear in Admin Roster
    const { data: studentsData } = await supabaseServer
      .from('students')
      .select('*')
      .order('created_at', { ascending: false });

    if (studentsData && Array.isArray(studentsData)) {
      for (const s of studentsData) {
        const emailLower = (s.email || '').trim().toLowerCase();
        if (!emailLower || seenEmails.has(emailLower)) continue;
        if (deletedUserKeysRegistry.has(s.id) || deletedUserKeysRegistry.has(emailLower)) continue;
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

    // 3. Merge server memory registry
    for (const m of memoryUsersRegistry) {
      const emailLower = m.email.toLowerCase();
      if (seenEmails.has(emailLower)) continue;
      if (deletedUserKeysRegistry.has(m.id) || deletedUserKeysRegistry.has(emailLower)) continue;
      seenEmails.add(emailLower);
      combined.push(m);
    }

    return NextResponse.json(
      {
        users: combined,
        deletedKeys: Array.from(deletedUserKeysRegistry),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to fetch user roster', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
    const role = body.role === 'teacher' || body.role === 'parent' || body.role === 'admin' ? body.role : 'student';

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }

    const record: SyncedUserRecord = {
      id: typeof body.id === 'string' ? body.id : `usr-${role.slice(0, 3)}-${Date.now()}`,
      name,
      email,
      mobile: typeof body.mobile === 'string' ? body.mobile.trim().slice(0, 20) : '',
      role,
      status: typeof body.status === 'string' ? body.status : role === 'teacher' ? 'pending_approval' : 'active',
      studentCode: body.studentCode,
      batch: body.batch || 'B1-Evening',
      cefrLevel: body.cefrLevel || 'B1 Intermediate',
      xp: typeof body.xp === 'number' ? body.xp : 200,
      attendanceRate: typeof body.attendanceRate === 'number' ? body.attendanceRate : 100,
      qualification: body.qualification,
      experienceYears: body.experienceYears,
      specialisation: body.specialisation,
      invitationCodeUsed: body.invitationCodeUsed,
      createdDate:
        body.createdDate ||
        new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    };

    upsertMemoryUser(record);

    await supabaseServer.from('user_accounts').upsert(
      [
        {
          id: record.id,
          name: record.name,
          email: record.email,
          mobile: record.mobile,
          role: record.role,
          status: record.status,
          student_code: record.studentCode,
          batch: record.batch,
          cefr_level: record.cefrLevel,
          qualification: record.qualification,
          experience_years: record.experienceYears,
          specialisation: record.specialisation,
          invitation_code_used: record.invitationCodeUsed,
          created_date: record.createdDate,
        },
      ],
      { onConflict: 'email' }
    );

    return NextResponse.json({ success: true, user: record });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to sync user account', 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const status = typeof body.status === 'string' ? body.status.trim() : '';

    if ((!id && !email) || !status) {
      return NextResponse.json({ error: 'User id/email and status are required' }, { status: 400 });
    }

    for (const u of memoryUsersRegistry) {
      if ((id && u.id === id) || (email && u.email.toLowerCase() === email)) {
        u.status = status;
      }
    }

    if (id) {
      await supabaseServer.from('user_accounts').update({ status }).eq('id', id);
    }
    if (email) {
      await supabaseServer.from('user_accounts').update({ status }).ilike('email', email);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to update user status', 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id')?.trim() || '';
    const email = req.nextUrl.searchParams.get('email')?.trim().toLowerCase() || '';

    if (!id && !email) {
      return NextResponse.json({ error: 'User id or email is required' }, { status: 400 });
    }

    deleteMemoryUser(id, email);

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
      deletedKeys: Array.from(deletedUserKeysRegistry),
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to delete user account', 500);
  }
}
