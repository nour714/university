import { z } from 'zod';
import { InstructorExamQuestionDraft } from '@/types/instructor';

const OPTION_IDS = ['opt_a', 'opt_b', 'opt_c', 'opt_d', 'opt_e', 'opt_f'] as const;

export const ImportedQuestionNormalizedSchema = z.object({
  questionType: z.enum(['mcq', 'true_false']).default('mcq'),
  questionText: z
    .string()
    .trim()
    .min(3, 'نص السؤال يجب أن لا يقل عن 3 أحرف.')
    .max(2000, 'نص السؤال طويل جداً.'),
  codeSnippet: z.string().max(4000).optional().default(''),
  options: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(20),
        text: z.string().trim().min(1, 'نص الخيار لا يمكن أن يكون فارغاً.').max(500),
      })
    )
    .min(2, 'يجب أن يحتوي السؤال على خيارين على الأقل.')
    .max(6, 'الحد الأقصى للخيارات هو 6 خيارات.'),
  correctOptionId: z.string().trim().min(1, 'يجب تحديد الإجابة الصحيحة.'),
  points: z.coerce
    .number()
    .int('درجة السؤال يجب أن تكون عدداً صحيحاً.')
    .min(1, 'درجة السؤال يجب أن تكون 1 على الأقل.')
    .max(100, 'درجة السؤال يجب أن لا تتجاوز 100.'),
  explanation: z.string().trim().max(1000).optional().default(''),
});

export type ImportQuestionsResult =
  | { success: true; questions: InstructorExamQuestionDraft[] }
  | { success: false; error: string };

function resolveCorrectIndex(raw: unknown, options: string[], isTrueFalse: boolean): number {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    if (raw >= 0 && raw < options.length) return raw;
    if (raw >= 1 && raw <= options.length) return raw - 1;
    return -1;
  }

  const s = String(raw ?? '').trim();
  if (!s) return -1;

  // Numeric string (1-based preferred in CSV, or 0-based if '0')
  if (/^\d+$/.test(s)) {
    const num = Number(s);
    if (num >= 1 && num <= options.length) return num - 1;
    if (num === 0 && options.length > 0) return 0;
    return -1;
  }

  const upper = s.toUpperCase();
  const letterIdx = ['A', 'B', 'C', 'D', 'E', 'F'].indexOf(upper);
  if (letterIdx >= 0 && letterIdx < options.length) {
    return letterIdx;
  }

  const optIdIdx = OPTION_IDS.indexOf(s.toLowerCase() as (typeof OPTION_IDS)[number]);
  if (optIdIdx >= 0 && optIdIdx < options.length) {
    return optIdIdx;
  }

  if (isTrueFalse) {
    const lower = s.toLowerCase();
    if (lower === 'true' || lower === 't' || lower === 'صح' || lower === 'صواب') return 0;
    if (lower === 'false' || lower === 'f' || lower === 'خطأ' || lower === 'خاطئ') return 1;
  }

  // Exact option text match
  const textIdx = options.findIndex((o) => o.trim().toLowerCase() === s.toLowerCase());
  return textIdx;
}

function normalizeRawQuestion(raw: Record<string, unknown>, index: number): InstructorExamQuestionDraft {
  const rowNum = index + 1;
  const rawType = String(raw.questionType ?? raw.type ?? 'mcq').trim().toLowerCase();
  const isTrueFalse =
    rawType === 'true_false' || rawType === 'tf' || rawType === 'boolean' || rawType === 'true/false';

  const questionText = String(raw.questionText ?? raw.question_text ?? raw.question ?? '').trim();
  const codeSnippet = String(raw.codeSnippet ?? raw.code_snippet ?? raw.code ?? '').trim();
  const explanation = String(raw.explanation ?? '').trim();
  const points = raw.points !== undefined && raw.points !== '' ? Number(raw.points) : 1;

  let optionTexts: string[] = [];
  if (Array.isArray(raw.options)) {
    optionTexts = raw.options
      .map((o) => (typeof o === 'object' && o !== null && 'text' in o ? String((o as { text: unknown }).text) : String(o)))
      .map((t) => t.trim())
      .filter(Boolean);
  } else {
    const candidates = [
      raw.option1 ?? raw.a ?? raw.option_a,
      raw.option2 ?? raw.b ?? raw.option_b,
      raw.option3 ?? raw.c ?? raw.option_c,
      raw.option4 ?? raw.d ?? raw.option_d,
      raw.option5 ?? raw.e ?? raw.option_e,
      raw.option6 ?? raw.f ?? raw.option_f,
    ];
    optionTexts = candidates
      .filter((v) => v !== undefined && v !== null && String(v).trim().length > 0)
      .map((v) => String(v).trim());
  }

  if (isTrueFalse && optionTexts.length === 0) {
    optionTexts = ['صح', 'خطأ'];
  }

  if (optionTexts.length < 2 || optionTexts.length > 6) {
    throw new Error(`السؤال رقم ${rowNum}: يجب أن يحتوي على خيارين إلى 6 خيارات.`);
  }

  const options = optionTexts.map((text, idx) => ({
    id: OPTION_IDS[idx],
    text,
  }));

  const rawCorrect =
    raw.correctIndex !== undefined
      ? raw.correctIndex
      : raw.correctOptionId ?? raw.correctOption ?? raw.correct_option ?? raw.correct ?? raw.answer;

  const correctIdx = resolveCorrectIndex(rawCorrect, optionTexts, isTrueFalse);
  if (correctIdx < 0 || correctIdx >= options.length) {
    throw new Error(`السؤال رقم ${rowNum}: الإجابة الصحيحة غير صالحة أو خارج نطاق الخيارات.`);
  }

  const candidate: InstructorExamQuestionDraft = {
    questionType: isTrueFalse ? 'true_false' : 'mcq',
    questionText,
    codeSnippet: codeSnippet || undefined,
    options,
    correctOptionId: options[correctIdx].id,
    points,
    explanation: explanation || undefined,
  };

  const validated = ImportedQuestionNormalizedSchema.safeParse(candidate);
  if (!validated.success) {
    throw new Error(`السؤال رقم ${rowNum}: ${validated.error.issues[0]?.message || 'بيانات غير صالحة'}`);
  }

  return {
    questionType: validated.data.questionType,
    questionText: validated.data.questionText,
    codeSnippet: validated.data.codeSnippet || undefined,
    options: validated.data.options,
    correctOptionId: validated.data.correctOptionId,
    points: validated.data.points,
    explanation: validated.data.explanation || undefined,
  };
}

/**
 * Parses RFC-4180 CSV text into rows of string cells.
 */
function parseCsvRows(rawCsv: string): string[][] {
  const text = rawCsv.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (inQuotes) {
    throw new Error('ملف CSV غير مكتمل (علامة اقتباس غير مغلقة).');
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

export function parseExamQuestionsImport(
  format: 'json' | 'csv',
  rawText: string
): ImportQuestionsResult {
  try {
    const cleaned = rawText.replace(/^\uFEFF/, '').trim();
    if (!cleaned) {
      return { success: false, error: 'يرجى لصق أو رفع محتوى الأسئلة أولاً.' };
    }

    if (cleaned.length > 512 * 1024) {
      return { success: false, error: 'حجم الملف يتجاوز الحد المسموح به (512 كيلوبايت).' };
    }

    let rawItems: Record<string, unknown>[] = [];

    if (format === 'json') {
      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        return { success: false, error: 'صيغة JSON غير صالحة. يرجى التحقق من الأقواس والفواصل.' };
      }

      if (Array.isArray(parsed)) {
        rawItems = parsed as Record<string, unknown>[];
      } else if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { questions?: unknown[] }).questions)
      ) {
        rawItems = (parsed as { questions: Record<string, unknown>[] }).questions;
      } else {
        return {
          success: false,
          error: 'يجب أن يكون ملف JSON عبارة عن مصفوفة أسئلة أو كائن يحتوي على مصفوفة questions.',
        };
      }
    } else {
      const rows = parseCsvRows(cleaned);
      if (rows.length < 2) {
        return {
          success: false,
          error: 'ملف CSV يجب أن يحتوي على سطر العناوين وسؤال واحد على الأقل.',
        };
      }

      const headers = rows[0].map((h) => h.trim());
      for (let r = 1; r < rows.length; r++) {
        const obj: Record<string, unknown> = {};
        for (let c = 0; c < headers.length; c++) {
          if (headers[c]) {
            obj[headers[c]] = rows[r][c] ?? '';
          }
        }
        rawItems.push(obj);
      }
    }

    if (rawItems.length === 0) {
      return { success: false, error: 'لم يتم العثور على أي أسئلة للاستيراد.' };
    }

    if (rawItems.length > 100) {
      return { success: false, error: 'الحد الأقصى للاستيراد في الدفعة الواحدة هو 100 سؤال.' };
    }

    const questions = rawItems.map((item, idx) => {
      if (!item || typeof item !== 'object') {
        throw new Error(`العنصر رقم ${idx + 1} غير صالح.`);
      }
      return normalizeRawQuestion(item, idx);
    });

    return { success: true, questions };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر تحليل ملف الأسئلة.',
    };
  }
}
