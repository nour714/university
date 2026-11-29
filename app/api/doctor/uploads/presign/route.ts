import 'server-only';
import { NextResponse } from 'next/server';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import { createCourseMaterialPresignedUpload } from '@/server/instructor/uploads';
import { AppError } from '@/lib/errors';

export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    const instructor = await requireInstructorApi();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'صيغة الطلب غير صالحة.' },
        {
          status: 400,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      );
    }

    const result = await createCourseMaterialPresignedUpload(instructor.accountId, body);
    return NextResponse.json(result, {
      status: 200,
      headers: {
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
      { error: 'حدث خطأ أثناء تجهيز رابط الرفع الآمن.' },
      {
        status: 500,
        headers: { 'Cache-Control': 'private, no-store' },
      }
    );
  }
}
