import 'server-only';
import { NextResponse } from 'next/server';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import { getInstructorExamResults } from '@/server/instructor/resultsService';
import { buildExamResultsCsv } from '@/lib/instructor/csvExport';
import { AppError } from '@/lib/errors';

export const maxDuration = 30;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const instructor = await requireInstructorApi();
    const { id: examId } = await params;

    const results = await getInstructorExamResults(instructor.accountId, examId);
    const csvContent = buildExamResultsCsv(results.submissions);
    const csvBytes = new TextEncoder().encode(csvContent);
    const safeFilename = examId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);

    return new NextResponse(csvBytes, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="exam-${safeFilename}-results.csv"`,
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
      { error: 'حدث خطأ أثناء تصدير ملف النتائج.' },
      {
        status: 500,
        headers: { 'Cache-Control': 'private, no-store' },
      }
    );
  }
}
