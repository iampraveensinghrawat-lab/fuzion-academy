import { NextRequest, NextResponse } from 'next/server';
import { getCloudRegistry } from '@/lib/serverSyncRegistry';
import { safeErrorResponse } from '@/lib/security/errorHandler';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const rawCode = req.nextUrl.searchParams.get('code')?.trim().toUpperCase() || '';
    if (!rawCode || !/^FA-STU-\d{2,8}$/.test(rawCode)) {
      return NextResponse.json(
        { valid: false, error: 'Please enter a valid Student ID Code (e.g. FA-STU-107).' },
        { status: 400 }
      );
    }

    const cloud = await getCloudRegistry();
    const matched = cloud.users.find(
      (u) => u.role === 'student' && u.studentCode?.trim().toUpperCase() === rawCode
    );

    if (!matched) {
      return NextResponse.json(
        {
          valid: false,
          error: `No student was found with Student ID "${rawCode}". Please ask the student to check their Dashboard top bar for their exact code.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        valid: true,
        student: {
          id: matched.id,
          name: matched.name,
          studentCode: matched.studentCode,
          batch: matched.batch || 'B1-Evening',
          cefrLevel: matched.cefrLevel || 'B1 Intermediate',
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to verify student code', 500);
  }
}
