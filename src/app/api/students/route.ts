import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { safeErrorResponse } from '@/lib/security/errorHandler';

export const dynamic = 'force-dynamic';

// In-memory fallback when Supabase table is not yet created
let memoryStudents: any[] = [];

export async function GET() {
  try {
    const { data, error } = await supabaseServer
      .from('students')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ students: memoryStudents });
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
    }));

    return NextResponse.json({ students: [...mapped, ...memoryStudents] });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to fetch enrolled students', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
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
    };

    const { error } = await supabaseServer.from('students').upsert([
      {
        id: record.id,
        name: record.name,
        email: record.email,
        mobile: record.mobile,
        batch: record.batch,
        cefr_level: record.cefrLevel,
        xp: record.xp,
        attendance_rate: record.attendanceRate,
      },
    ]);

    if (error) {
      if (!memoryStudents.some((s) => s.email === record.email)) {
        memoryStudents.unshift(record);
      }
    }

    return NextResponse.json({ success: true, student: record });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to register student record', 500);
  }
}
