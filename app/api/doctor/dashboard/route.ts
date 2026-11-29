import 'server-only';
import { NextResponse } from 'next/server';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import { getInstructorDashboard } from '@/server/instructor/service';
import { AppError } from '@/lib/errors';

export const maxDuration = 30;

export async function GET() {
  try {
    const instructor = await requireInstructorApi();
    const dashboard = await getInstructorDashboard(instructor.accountId);

    return NextResponse.json(
      {
        instructor: instructor.instructorProfile,
        dashboard,
      },
      {
        headers: {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate',
        },
      }
    );
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.safeMessage, code: err.code },
        {
          status: err.statusCode,
          headers: {
            'Cache-Control': 'private, no-cache, no-store, must-revalidate',
          },
        }
      );
    }

    return NextResponse.json(
      { error: 'حدث خطأ غير متوقع في الخادم.' },
      { status: 500 }
    );
  }
}
