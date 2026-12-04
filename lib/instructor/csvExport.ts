import {
  InstructorCourseCodeTrackingRow,
  InstructorExamSubmissionRow,
} from '@/types/instructor';
import { getGradeLabel } from '@/lib/exams/grade';

const FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

/**
 * Neutralizes CSV/Excel formula injection (DDE / CWE-1236) and formats RFC-4180 CSV cell.
 */
export function sanitizeCsvCell(rawValue: unknown): string {
  if (rawValue === null || rawValue === undefined) {
    return '""';
  }
  let text = String(rawValue);
  if (FORMULA_PREFIX_REGEX.test(text) || /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  const escaped = text.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Generates an Arabic-safe UTF-8 BOM CSV export for exam submissions.
 */
export function buildExamResultsCsv(rows: InstructorExamSubmissionRow[]): string {
  const headers = [
    'اسم الطالب',
    'الرقم الأكاديمي',
    'الدرجة',
    'الدرجة الكلية',
    'النسبة المئوية',
    'التقدير',
    'حالة النجاح',
    'نوع التسليم',
    'تاريخ التسليم',
  ];

  const lines: string[] = [headers.map((h) => sanitizeCsvCell(h)).join(',')];

  for (const row of rows) {
    const grade = getGradeLabel(row.percentage, row.passed).label;
    const statusLabel = row.passed ? 'ناجح' : 'راسب';
    const submitMode = row.autoSubmitted ? 'تسليم تلقائي' : 'تسليم يدوي';
    const submittedFormatted = new Date(row.submittedAt).toISOString();

    const cells = [
      row.studentName,
      row.studentCode,
      row.score,
      row.totalMarks,
      `${row.percentage}%`,
      grade,
      statusLabel,
      submitMode,
      submittedFormatted,
    ];

    lines.push(cells.map((c) => sanitizeCsvCell(c)).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Generates an Arabic-safe UTF-8 BOM CSV export for course access code tracking.
 */
export function buildCourseCodesCsv(rows: InstructorCourseCodeTrackingRow[]): string {
  const headers = [
    'المقرر',
    'الكود المقنّع',
    'رقم الإيصال',
    'الفصل الدراسي',
    'الحالة',
    'الطالب المفعّل',
    'الرقم الأكاديمي',
    'تاريخ التفعيل',
  ];

  const lines: string[] = [headers.map((h) => sanitizeCsvCell(h)).join(',')];

  for (const row of rows) {
    const cells = [
      row.courseCode,
      row.maskedCode,
      row.receiptNumber,
      row.semester,
      row.isRedeemed ? 'مُفعَّل' : 'متاح',
      row.redeemedByName || '-',
      row.redeemedByCode || '-',
      row.redeemedAt ? new Date(row.redeemedAt).toISOString() : '-',
    ];
    lines.push(cells.map((c) => sanitizeCsvCell(c)).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
