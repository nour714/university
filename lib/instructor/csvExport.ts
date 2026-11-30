import { InstructorExamSubmissionRow } from '@/types/instructor';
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
    const grade = getGradeLabel(row.percentage).label;
    const statusLabel = row.percentage >= 50 ? 'ناجح' : 'راسب';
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
