import 'server-only';
import { NextResponse } from 'next/server';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import { listInstructorCourseCodes } from '@/server/instructor/studentsService';
import { buildCourseCodesCsv } from '@/lib/instructor/csvExport';
import { AppError } from '@/lib/errors';

export const maxDuration = 30;

export async function GET(request: Request) {
  try {
    const instructor = await requireInstructorApi();
    const { searchParams } = new URL(request.url);
    const courseId = searchParams.get('courseId')?.trim() || undefined;

    const codes = await listInstructorCourseCodes(instructor.accountId, courseId);
    const csvContent = buildCourseCodesCsv(codes);
    const csvBytes = new TextEncoder().encode(csvContent);
    const safeCourse = (courseId || 'all').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);

    return new NextResponse(csvBytes, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="course-${safeCourse}-codes.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.safeMessage, code: err.code },
        {
          status: err.statusCode,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      );
    }

    return NextResponse.json(
      { error: 'حدث خطأ أثناء تصدير سجل الأكواد.' },
      {
        status: 500,
        headers: { 'Cache-Control': 'private, no-store' },
      }
    );
  }
}
