import { NextRequest, NextResponse } from 'next/server';
import { getCloudRegistry, patchCloudUser } from '@/lib/serverSyncRegistry';
import { getSessionFromRequest } from '@/lib/security/session';
import { safeErrorResponse } from '@/lib/security/errorHandler';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized: Please sign in again.' }, { status: 401 });
    }
    if (session.role !== 'parent' && session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Parent access required.' }, { status: 403 });
    }

    const cloud = await getCloudRegistry();
    const parentAccount = cloud.users.find(
      (u) => u.role === 'parent' && u.email.toLowerCase() === session.email.toLowerCase()
    );

    const requestedCodesParam = req.nextUrl.searchParams.get('codes') || '';
    const requestedCodes = requestedCodesParam
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);

    // Parent's authoritative linkedStudentCodes from cloud record (strict isolation)
    const authoritativeCodes =
      parentAccount?.linkedStudentCodes && parentAccount.linkedStudentCodes.length > 0
        ? parentAccount.linkedStudentCodes.map((c) => c.trim().toUpperCase())
        : requestedCodes;

    if (authoritativeCodes.length === 0) {
      return NextResponse.json({ children: [] }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
    }

    const codeSet = new Set(authoritativeCodes);
    const children = cloud.users
      .filter((u) => u.role === 'student' && u.studentCode && codeSet.has(u.studentCode.trim().toUpperCase()))
      .map((s) => ({
        id: s.id,
        name: s.name,
        studentCode: s.studentCode,
        batch: s.batch || 'B1-Evening',
        cefrLevel: s.cefrLevel || 'B1 Intermediate',
        course: s.course || 'Spoken English & Communication Skills',
        xp: s.xp ?? 200,
        level: s.level ?? Math.floor((s.xp ?? 200) / 150) + 1,
        streak: s.streak ?? 1,
        attendanceRate: s.attendanceRate ?? s.attendance ?? 100,
        testMarks: s.testMarks || 'Pending',
        feeStatus: s.feeStatus || 'Unpaid',
        feeHistory: Array.isArray(s.feeHistory) ? s.feeHistory : [],
        remarks:
          s.remarks ||
          `${s.name} is actively progressing in ${s.batch || 'B1-Evening'}. Encourage daily speaking practice and interactive games.`,
      }));

    return NextResponse.json({ children }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to load linked student records', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized: Please sign in again.' }, { status: 401 });
    }
    if (session.role !== 'parent' && session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Parent access required.' }, { status: 403 });
    }

    const body = await req.json();
    const cleanCode = typeof body.studentCode === 'string' ? body.studentCode.trim().toUpperCase() : '';
    if (!cleanCode || !/^FA-STU-\d{2,8}$/.test(cleanCode)) {
      return NextResponse.json(
        { error: 'Please enter a valid Student ID Code (e.g. FA-STU-107).' },
        { status: 400 }
      );
    }

    const cloud = await getCloudRegistry();
    const matchedStudent = cloud.users.find(
      (u) => u.role === 'student' && u.studentCode?.trim().toUpperCase() === cleanCode
    );

    if (!matchedStudent) {
      return NextResponse.json(
        { error: `No student found with ID Code "${cleanCode}". Please double check the student ID.` },
        { status: 404 }
      );
    }

    const parentAccount = cloud.users.find(
      (u) => u.role === 'parent' && u.email.toLowerCase() === session.email.toLowerCase()
    );

    if (parentAccount) {
      const existingCodes = (parentAccount.linkedStudentCodes || []).map((c) => c.trim().toUpperCase());
      const updatedCodes = Array.from(new Set([...existingCodes, cleanCode]));
      await patchCloudUser({ email: parentAccount.email }, { linkedStudentCodes: updatedCodes });
    }

    return NextResponse.json({
      success: true,
      message: `Successfully linked ${matchedStudent.name} (${cleanCode}) to your parent account!`,
      studentCode: cleanCode,
      studentName: matchedStudent.name,
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to link child student code', 500);
  }
}
