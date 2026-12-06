import 'server-only';
import { NextResponse } from 'next/server';
import { extractText } from 'unpdf';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import { checkRateLimit } from '@/server/security/rateLimit';
import { AppError } from '@/lib/errors';
import { parseSolvedExamPdfText } from '@/lib/instructor/pdfExamParser';

export const maxDuration = 30;

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_CONTENT_LENGTH_BYTES = MAX_PDF_BYTES + 256 * 1024; // Multipart boundary overhead
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  try {
    const instructor = await requireInstructorApi();

    const rateLimit = await checkRateLimit(`parse_pdf:${instructor.accountId}`, 'api', 20, 600);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'تم تجاوز الحد المسموح به لتحليل ملفات PDF. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.' },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    const contentLengthHeader = request.headers.get('content-length');
    if (contentLengthHeader) {
      const parsedLength = Number(contentLengthHeader);
      if (Number.isFinite(parsedLength) && parsedLength > MAX_CONTENT_LENGTH_BYTES) {
        return NextResponse.json(
          { error: 'حجم ملف PDF يجب أن يكون بين 1 بايت و 10 ميجابايت.' },
          { status: 413, headers: NO_STORE_HEADERS }
        );
      }
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { error: 'صيغة الطلب غير صالحة. يرجى إرسال ملف PDF.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'لم يتم إرفاق ملف PDF.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (file.size === 0 || file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: 'حجم ملف PDF يجب أن يكون بين 1 بايت و 10 ميجابايت.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const isPdfMime =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime) {
      return NextResponse.json(
        { error: 'يرجى اختيار ملف بصيغة PDF فقط.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    // Verify %PDF- magic header
    const header = String.fromCharCode(...bytes.slice(0, 5));
    if (header !== '%PDF-') {
      return NextResponse.json(
        { error: 'الملف المرفوع ليس ملف PDF صالحاً.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const extracted = await extractText(bytes, { mergePages: true });
    const rawText = Array.isArray(extracted.text)
      ? extracted.text.join('\n')
      : String(extracted.text ?? '');

    if (rawText.trim().length < 20) {
      return NextResponse.json(
        {
          error:
            'تعذر استخراج نص من ملف PDF (قد يكون الملف عبارة عن صور ممسوحة ضوئياً). يرجى رفع ملف PDF نصي أو استخدام المحرر اليدوي.',
        },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    const { questions, warnings } = parseSolvedExamPdfText(rawText);

    if (questions.length === 0) {
      return NextResponse.json(
        {
          error:
            'لم يتم التعرف على أسئلة بصيغة قياسية داخل الملف. تأكد من ترقيم الأسئلة (1. / Q1.) ووجود الخيارات (A) B) C) D) أو أ) ب) ج) د)) مع تحديد الإجابة.',
        },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { questions, warnings },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.safeMessage, code: err.code },
        { status: err.statusCode, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: 'حدث خطأ أثناء تحليل ملف PDF.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
