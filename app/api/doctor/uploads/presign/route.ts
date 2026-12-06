import 'server-only';
import { NextResponse } from 'next/server';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import { checkRateLimit } from '@/server/security/rateLimit';
import { createCourseMaterialPresignedUpload } from '@/server/instructor/uploads';
import { AppError } from '@/lib/errors';

export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    const instructor = await requireInstructorApi();

    const rateLimit = await checkRateLimit(`presign:${instructor.accountId}`, 'api', 30, 600);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'تم تجاوز الحد المسموح به لطلبات رفع الملفات. يرجى الانتظار بضع دقائق.' },
        {
          status: 429,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      );
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return NextResponse.json(
        { error: 'يجب إرسال الطلب بصيغة application/json.' },
        {
          status: 415,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      );
    }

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
