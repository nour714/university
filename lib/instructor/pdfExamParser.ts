import { InstructorExamQuestionDraft } from '@/types/instructor';
import { ImportedQuestionNormalizedSchema } from './examImport';

const OPTION_IDS = ['opt_a', 'opt_b', 'opt_c', 'opt_d', 'opt_e', 'opt_f'] as const;

const ARABIC_LETTER_MAP: Record<string, number> = {
  أ: 0,
  ا: 0,
  إ: 0,
  آ: 0,
  ب: 1,
  ت: 2,
  ج: 2,
  ث: 3,
  د: 3,
  ه: 4,
  هـ: 4,
  و: 5,
};

const LATIN_LETTER_MAP: Record<string, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
  E: 4,
  F: 5,
};

export interface PdfExamParseResult {
  questions: InstructorExamQuestionDraft[];
  warnings: string[];
}

interface RawParsedQuestion {
  number: number | null;
  questionText: string;
  options: string[];
  correctIndex: number;
  points: number;
  explanation: string;
  isTrueFalseHint: boolean;
}

function cleanCorrectMarker(text: string): { cleaned: string; isMarkedCorrect: boolean } {
  let cleaned = text.trim();
  let isMarkedCorrect = false;

  const prefixPattern = /^([*✓✔✅]+)\s*/;
  if (prefixPattern.test(cleaned)) {
    isMarkedCorrect = true;
    cleaned = cleaned.replace(prefixPattern, '').trim();
  }

  const suffixPatterns = [
    /[*✓✔✅]+$/,
    /[\[(]\s*(?:correct|right|true|صح|صحيح|الإجابة الصحيحة|اجابة صحيحة)\s*[\])]$/i,
    /--\s*(?:correct|صح|صحيح)$/i,
  ];

  for (const pattern of suffixPatterns) {
    if (pattern.test(cleaned)) {
      isMarkedCorrect = true;
      cleaned = cleaned.replace(pattern, '').trim();
    }
  }

  return { cleaned, isMarkedCorrect };
}

function resolveLetterOrBooleanAnswer(
  token: string,
  options: string[],
  isTrueFalseHint: boolean
): number {
  const trimmed = token.trim();
  if (!trimmed) return -1;

  // Check Latin letter A-F
  const upper = trimmed.toUpperCase();
  if (upper in LATIN_LETTER_MAP) {
    const idx = LATIN_LETTER_MAP[upper];
    if (idx < options.length) return idx;
  }

  // Check Arabic letter أ/ب/ج/د
  if (trimmed in ARABIC_LETTER_MAP) {
    const idx = ARABIC_LETTER_MAP[trimmed];
    if (idx < options.length) return idx;
  }

  // Check numeric 1..6
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (num >= 1 && num <= options.length) return num - 1;
  }

  // Check True / False
  const lower = trimmed.toLowerCase();
  if (
    isTrueFalseHint ||
    options.length === 0 ||
    options.length === 2
  ) {
    if (['true', 't', 'صح', 'صواب', 'صحيح'].includes(lower)) return 0;
    if (['false', 'f', 'خطأ', 'خطا', 'خاطئ'].includes(lower)) return 1;
  }

  // Exact text match against options
  const matchIdx = options.findIndex(
    (opt) => opt.trim().toLowerCase() === lower
  );
  return matchIdx;
}

function extractPointsFromText(text: string): { text: string; points: number } {
  let points = 1;
  let cleaned = text;

  const pointsRegex = /[\[(]\s*(\d+)\s*(?:marks?|pts?|points?|درج[ةه]|درجات)\s*[\])]/i;
  const match = cleaned.match(pointsRegex);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 100) {
      points = parsed;
    }
    cleaned = cleaned.replace(pointsRegex, '').trim();
  }

  return { text: cleaned, points };
}

function splitAnswerKeySection(lines: string[]): {
  bodyLines: string[];
  answerKey: Map<number, string>;
} {
  const keyHeaderRegex =
    /^(?:#+\s*)?(?:answer\s*key|answers|solutions?|model\s*answers?|نموذج\s*الإجاب(?:ة|ات)|مفتاح\s*الإجاب(?:ة|ات)|الإجابات\s*النموذجية):?$/i;

  const headerIdx = lines.findIndex((line) => keyHeaderRegex.test(line.trim()));
  if (headerIdx === -1) {
    return { bodyLines: lines, answerKey: new Map() };
  }

  const bodyLines = lines.slice(0, headerIdx);
  const keyLines = lines.slice(headerIdx + 1);
  const answerKey = new Map<number, string>();

  // Parse entries like "1. B", "2) A", "3: True", "4 - ب" (possibly multiple per line)
  const entryRegex = /(?:^|\s)(\d{1,3})\s*[.):\-–]\s*([A-Fa-fأإآابتجدهو]|True|False|صح|خطأ|صواب)(?=\s|$|[;,،])/gi;
  for (const line of keyLines) {
    let m: RegExpExecArray | null;
    while ((m = entryRegex.exec(line)) !== null) {
      const qNum = Number(m[1]);
      const ans = m[2].trim();
      if (qNum > 0 && ans) {
        answerKey.set(qNum, ans);
      }
    }
  }

  return { bodyLines, answerKey };
}

const MAX_PDF_TEXT_LENGTH = 512 * 1024; // 512 KB cap to prevent DoS
const MAX_PDF_LINES = 10000;

export function parseSolvedExamPdfText(rawText: string): PdfExamParseResult {
  const boundedText =
    rawText.length > MAX_PDF_TEXT_LENGTH ? rawText.slice(0, MAX_PDF_TEXT_LENGTH) : rawText;

  const normalizedText = boundedText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ');

  const allLines = normalizedText
    .split('\n')
    .slice(0, MAX_PDF_LINES)
    .map((l) => l.trim().slice(0, 4000))
    .filter((l) => l.length > 0);

  const { bodyLines, answerKey } = splitAnswerKeySection(allLines);

  // Regexes for question start, option start, answer line, explanation line (linear-time, no adjacent \s*)
  const questionStartRegex =
    /^(?:(?:Q|Question|س|سؤال|السؤال)(?:\s+|#|\s+#)?(\d{1,3})\s*[.):\-–]|(\d{1,3})\s*[.):\-–])\s*(.+)$/i;

  const optionStartRegex =
    /^(?:([*✓✔✅])\s*)?(?:\(([A-Fa-fأإآابتجدهو])\)|([A-Fa-fأإآابتجدهو])\s*[.):\-–])\s*(.+)$/;

  const answerLineRegex =
    /^(?:correct\s*answer|answer|ans|correct|solution|الإجابة\s*الصحيحة|الاجابة\s*الصحيحة|الإجابة|الاجابة|الجواب|الحل)\s*[:\-–]\s*(.+)$/i;

  const explanationLineRegex =
    /^(?:explanation|reason|note|الشرح|التوضيح|التفسير|ملاحظة)\s*[:\-–]\s*(.+)$/i;

  const rawQuestions: RawParsedQuestion[] = [];
  let current: RawParsedQuestion | null = null;
  let pendingAnswerToken = '';

  const flushCurrent = () => {
    if (!current) return;
    if (pendingAnswerToken && current.correctIndex === -1) {
      const idx = resolveLetterOrBooleanAnswer(
        pendingAnswerToken,
        current.options,
        current.isTrueFalseHint
      );
      if (idx >= 0) current.correctIndex = idx;
    }
    rawQuestions.push(current);
    current = null;
    pendingAnswerToken = '';
  };

  for (const line of bodyLines) {
    // 1. Check Answer line
    const ansMatch = line.match(answerLineRegex);
    if (ansMatch && current) {
      const rawAns = ansMatch[1].trim();
      // Extract leading letter or True/False word or full text
      const tokenMatch = rawAns.match(
        /^([A-Fa-fأإآابتجدهو])(?:\s*[.):\-–]|\s|$)/
      );
      const token = tokenMatch ? tokenMatch[1] : rawAns;
      const idx = resolveLetterOrBooleanAnswer(
        token,
        current.options,
        current.isTrueFalseHint
      );
      if (idx >= 0) {
        current.correctIndex = idx;
      } else {
        pendingAnswerToken = token;
      }
      continue;
    }

    // 2. Check Explanation line
    const expMatch = line.match(explanationLineRegex);
    if (expMatch && current) {
      current.explanation = current.explanation
        ? `${current.explanation} ${expMatch[1].trim()}`
        : expMatch[1].trim();
      continue;
    }

    // 3. Check Option line (only if inside a question)
    const optMatch = current ? line.match(optionStartRegex) : null;
    if (optMatch && current) {
      const leadingMark = Boolean(optMatch[1]);
      const optRawText = optMatch[4].trim();
      const { cleaned, isMarkedCorrect } = cleanCorrectMarker(optRawText);

      if (cleaned) {
        const optIdx = current.options.length;
        current.options.push(cleaned);
        if ((leadingMark || isMarkedCorrect) && current.correctIndex === -1) {
          current.correctIndex = optIdx;
        }
      }
      continue;
    }

    // 4. Check Question start line
    const qMatch = line.match(questionStartRegex);
    if (qMatch) {
      const qNum = Number(qMatch[1] || qMatch[2]);
      const rawQText = qMatch[3].trim();

      // Avoid treating a numbered sub-item inside options as a new question if it looks like True/False option
      flushCurrent();

      const { text: cleanedQText, points } = extractPointsFromText(rawQText);
      const isTf =
        /(?:true\s*\/\s*false|t\s*\/\s*f|صح\s*[\/\\و]\s*خطأ|صواب\s*[\/\\و]\s*خطأ)/i.test(
          cleanedQText
        );

      current = {
        number: Number.isFinite(qNum) ? qNum : null,
        questionText: cleanedQText,
        options: [],
        correctIndex: -1,
        points,
        explanation: '',
        isTrueFalseHint: isTf,
      };
      continue;
    }

    // 5. Continuation line for current question text (before options start)
    if (current && current.options.length === 0) {
      current.questionText = `${current.questionText} ${line}`.trim();
    }
  }

  flushCurrent();

  // Apply end-of-document Answer Key if available
  for (let i = 0; i < rawQuestions.length; i++) {
    const rq = rawQuestions[i];
    const keyNum = rq.number ?? i + 1;
    if (rq.correctIndex === -1 && answerKey.has(keyNum)) {
      const token = answerKey.get(keyNum)!;
      const idx = resolveLetterOrBooleanAnswer(token, rq.options, rq.isTrueFalseHint);
      if (idx >= 0) rq.correctIndex = idx;
    }
  }

  const warnings: string[] = [];
  const questions: InstructorExamQuestionDraft[] = [];

  for (let i = 0; i < rawQuestions.length; i++) {
    const rq = rawQuestions[i];
    if (rq.questionText.length < 3) continue;

    let options = rq.options;
    let questionType: 'mcq' | 'true_false' = 'mcq';
    let correctIndex = rq.correctIndex;

    // Detect True/False questions and preserve semantic truth value regardless of option order (DOC-01)
    if (
      options.length === 2 &&
      options.every((o) =>
        /^(?:true|false|t|f|صح|خطأ|خطا|صواب|خاطئ)$/i.test(o.trim())
      )
    ) {
      questionType = 'true_false';
      if (correctIndex === 0 || correctIndex === 1) {
        const chosenText = options[correctIndex].trim();
        if (/^(?:true|t|صح|صواب)$/i.test(chosenText)) {
          correctIndex = 0;
        } else if (/^(?:false|f|خطأ|خطا|خاطئ)$/i.test(chosenText)) {
          correctIndex = 1;
        }
      }
      options = ['صح', 'خطأ'];
    } else if (options.length === 0 && rq.isTrueFalseHint) {
      questionType = 'true_false';
      options = ['صح', 'خطأ'];
    }

    // Skip lines that had no options and aren't true/false (likely headings/headers)
    if (options.length < 2) {
      continue;
    }

    options = options.slice(0, 6);

    if (correctIndex < 0 || correctIndex >= options.length) {
      correctIndex = 0;
      warnings.push(
        `السؤال ${questions.length + 1}: لم يتم العثور على علامة إجابة واضحة، تم تحديد الخيار الأول مؤقتاً للمراجعة.`
      );
    }

    const mappedOptions = options.map((text, idx) => ({
      id: OPTION_IDS[idx],
      text: text.slice(0, 500),
    }));

    const candidate: InstructorExamQuestionDraft = {
      questionType,
      questionText: rq.questionText.slice(0, 2000),
      codeSnippet: '',
      options: mappedOptions,
      correctOptionId: mappedOptions[correctIndex].id,
      points: rq.points,
      explanation: rq.explanation.slice(0, 1000),
    };

    const validated = ImportedQuestionNormalizedSchema.safeParse(candidate);
    if (validated.success) {
      if (questions.length >= 100) {
        warnings.push('تم بلوغ الحد الأقصى المسموح به للاستيراد (100 سؤال) وتجاهل الأسئلة الزائدة.');
        break;
      }
      questions.push(validated.data);
    } else {
      warnings.push(
        `تم استبعاد السؤال رقم ${i + 1} لعدم استيفائه شروط الصياغة المطلوبة (${validated.error.issues[0]?.message || 'بيانات غير مكتملة'}).`
      );
    }
  }

  return { questions, warnings };
}
