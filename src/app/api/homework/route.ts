import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/security/session';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import {
  CloudHomeworkItem,
  createCloudHomework,
  deleteCloudHomework,
  getCloudHomeworks,
  toggleCloudHomeworkCompletion,
} from '@/lib/homeworkSyncRegistry';

export const dynamic = 'force-dynamic';

function matchesTarget(
  hw: CloudHomeworkItem,
  batch?: string,
  studentCode?: string
): boolean {
  const hwTargetCode = (hw.studentCode || 'ALL').trim().toUpperCase();
  const reqCode = studentCode?.trim().toUpperCase() || '';
  const reqBatch = batch?.trim() || '';

  // Specific student assignment matches only that student
  if (hwTargetCode && hwTargetCode !== 'ALL') {
    return Boolean(reqCode && hwTargetCode === reqCode);
  }

  // Batch-level assignment matches 'All Batches' or the student's batch
  if (hw.batch === 'All Batches') return true;
  if (!reqBatch) return true;
  return hw.batch.toLowerCase() === reqBatch.toLowerCase();
}

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    const mode = req.nextUrl.searchParams.get('mode')?.trim().toLowerCase();
    const batch = req.nextUrl.searchParams.get('batch')?.trim();
    const studentCode = req.nextUrl.searchParams.get('studentCode')?.trim().toUpperCase();

    const all = await getCloudHomeworks();

    // Faculty / Admin view returns all homework items
    if (
      (session && (session.role === 'teacher' || session.role === 'admin')) ||
      mode === 'faculty'
    ) {
      return NextResponse.json(
        { homeworks: all },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const filtered = all.filter((hw) => matchesTarget(hw, batch, studentCode));

    // Attach convenient per-student `completed` boolean when studentCode is supplied
    const mapped = filtered.map((hw) => ({
      ...hw,
      completed: Boolean(
        studentCode &&
          (hw.completedByCodes || []).some((k) => k.trim().toUpperCase() === studentCode)
      ),
    }));

    return NextResponse.json(
      { homeworks: mapped },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to fetch homework assignments', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'teacher' && session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden: only teachers or administrators can assign homework' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 600) : '';
    const batch =
      typeof body.batch === 'string' && body.batch.trim()
        ? body.batch.trim().slice(0, 60)
        : 'All Batches';
    const studentCodeRaw =
      typeof body.studentCode === 'string' && body.studentCode.trim()
        ? body.studentCode.trim().toUpperCase().slice(0, 40)
        : 'ALL';
    const studentName =
      typeof body.studentName === 'string' ? body.studentName.trim().slice(0, 100) : undefined;
    const dueDate =
      typeof body.dueDate === 'string' && body.dueDate.trim()
        ? body.dueDate.trim().slice(0, 40)
        : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });

    if (title.length < 3) {
      return NextResponse.json(
        { error: 'Homework title must be at least 3 characters.' },
        { status: 400 }
      );
    }

    const newItem: CloudHomeworkItem = {
      id: `hw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      description: description || undefined,
      batch,
      studentCode: studentCodeRaw,
      studentName: studentCodeRaw !== 'ALL' ? studentName : undefined,
      dueDate,
      assignedBy: 'Praveen Sir',
      createdAt: new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      completedByCodes: [],
    };

    const { homeworks } = await createCloudHomework(newItem);

    return NextResponse.json({
      success: true,
      homework: newItem,
      homeworks,
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to create homework assignment', 500);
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
    const studentKey =
      (typeof body.studentKey === 'string' && body.studentKey.trim()) || session.email;
    const completed = typeof body.completed === 'boolean' ? body.completed : undefined;

    if (!id || !studentKey) {
      return NextResponse.json(
        { error: 'Homework id and student identifier are required' },
        { status: 400 }
      );
    }

    const { item } = await toggleCloudHomeworkCompletion({ id, studentKey, completed });
    if (!item) {
      return NextResponse.json({ error: 'Homework assignment not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, homework: item });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to update homework status', 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'teacher' && session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden: teacher or admin access required' },
        { status: 403 }
      );
    }

    const id = req.nextUrl.searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'Homework id is required' }, { status: 400 });
    }

    const { homeworks } = await deleteCloudHomework(id);
    return NextResponse.json({ success: true, homeworks });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to delete homework assignment', 500);
  }
}
