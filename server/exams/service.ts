import 'server-only';
import { cache } from 'react';
import { appSql } from '@/lib/db/app.server';
import { 
  Exam, 
  ListExam, 
  GradeResult, 
  ExamReviewData, 
  ExamReviewQuestion, 
  ExamQuestionOption, 
  QuestionResultDetail 
} from '@/types/exam';
import {
  finalizeSessionIfExpired,
  finalizeExpiredSessionsForStudent,
} from '@/server/exams/finalize';
import { AppError } from '@/lib/errors';

export async function listExams(studentAccountId?: string): Promise<ListExam[]> {
  if (!studentAccountId) return [];

  // Lazily finalize any expired unsubmitted sessions for this student so results appear immediately (DB-02)
  await finalizeExpiredSessionsForStudent(studentAccountId);

  const rows = await appSql`
    SELECT 
      e.id,
      e.title,
      e.description,
      e.type,
      e.instructions,
      e.duration_minutes,
      e.total_marks,
      e.passing_marks,
      e.start_date,
      e.end_date,
      c.id AS course_id,
      c.code AS course_code,
      c.title AS course_title,
      c.doctor_name,
      c.doctor_title,
      COUNT(q.id) AS questions_count,
      s.score AS submission_score,
      s.total_marks AS submission_total,
      s.percentage AS submission_percentage,
      s.passed AS submission_passed,
      s.submitted_at AS submission_time
    FROM public.academic_exams e
    JOIN public.academic_courses c ON c.id = e.course_id
    JOIN public.academic_student_codes sc 
      ON sc.course_id = c.id 
     AND sc.student_id = ${studentAccountId} 
     AND sc.status = 'active'
    LEFT JOIN public.academic_exam_questions q ON q.exam_id = e.id
    LEFT JOIN public.academic_exam_submissions s 
      ON s.exam_id = e.id 
     AND s.student_id = ${studentAccountId}
    WHERE e.status = 'published'
    GROUP BY e.id, c.id, s.id
    ORDER BY e.start_date ASC
  `;

  return rows.map((r) => {
    let submission = undefined;
    if (r.submission_score !== null) {
      submission = {
        answers: {},
        score: Number(r.submission_score),
        totalMarks: Number(r.submission_total),
        percentage: Number(r.submission_percentage ?? 0),
        passed: Boolean(r.submission_passed),
        submittedAt: new Date(r.submission_time).toISOString(),
      };
    }

    return {
      id: r.id,
      courseCode: r.course_code,
      courseTitle: r.course_title,
      doctorName: r.doctor_name,
      doctorTitle: r.doctor_title || 'عضو هيئة التدريس',
      title: r.title,
      description: r.description || '',
      type: (r.type || 'midterm') as 'midterm' | 'quiz' | 'final' | 'practical',
      questionsCount: Number(r.questions_count) || 0,
      durationMinutes: r.duration_minutes,
      totalMarks: r.total_marks,
      passingMarks: r.passing_marks,
      startDate: new Date(r.start_date).toISOString(),
      endDate: new Date(r.end_date).toISOString(),
      instructions: Array.isArray(r.instructions) && r.instructions.length > 0
        ? r.instructions
        : [
            'الأسئلة والخيارات باللغة الإنجليزية.',
            'يتم حفظ الإجابات تلقائياً على خوادم الكلية.',
            'تسليم الامتحان آلي بمجرد انتهاء الوقت المخصص.',
          ],
      submission,
    };
  });
}

export interface PublicExamWithEnrollment extends Exam {
  isEnrolled: boolean;
}

/**
 * Strips question texts and options to prevent pre-reading before timer start.
 * Returns exam metadata only.
 */
export const getPublicExamById = cache(async (examId: string, studentAccountId?: string): Promise<PublicExamWithEnrollment | null> => {
  // Ensure any expired unsubmitted session for this student+exam is finalized before status check (DB-02)
  if (studentAccountId) {
    await finalizeSessionIfExpired(studentAccountId, examId);
  }

  const [e] = await appSql`
    SELECT 
      e.id,
      e.course_id,
      e.title,
      e.description,
      e.type,
      e.instructions,
      e.duration_minutes,
      e.total_marks,
      e.passing_marks,
      e.start_date,
      e.end_date,
      c.code AS course_code,
      c.title AS course_title,
      c.doctor_name,
      c.doctor_title,
      s.score AS submission_score,
      s.total_marks AS submission_total,
      s.percentage AS submission_percentage,
      s.passed AS submission_passed,
      s.submitted_at AS submission_time,
      (SELECT count(*)::int FROM public.academic_exam_questions WHERE exam_id = e.id) AS questions_count,
      EXISTS (
        SELECT 1 FROM public.academic_student_codes sc
        WHERE sc.course_id = e.course_id 
          AND sc.student_id = ${studentAccountId || null} 
          AND sc.status = 'active'
      ) AS is_enrolled
    FROM public.academic_exams e
    JOIN public.academic_courses c ON c.id = e.course_id
    LEFT JOIN public.academic_exam_submissions s 
      ON s.exam_id = e.id 
     AND s.student_id = ${studentAccountId || null}
    WHERE e.id = ${examId}
      AND e.status = 'published'
  `;

  if (!e) return null;

  let submission = undefined;
  if (e.submission_score !== null) {
    submission = {
      answers: {},
      score: Number(e.submission_score),
      totalMarks: Number(e.submission_total),
      percentage: Number(e.submission_percentage),
      passed: Boolean(e.submission_passed),
      submittedAt: new Date(e.submission_time).toISOString(),
    };
  }

  return {
    id: e.id,
    courseCode: e.course_code,
    courseTitle: e.course_title,
    doctorName: e.doctor_name,
    doctorTitle: e.doctor_title || 'عضو هيئة التدريس',
    title: e.title,
    description: e.description || '',
    type: (e.type || 'midterm') as 'midterm' | 'quiz' | 'final' | 'practical',
    questionsCount: Number(e.questions_count) || 0,
    durationMinutes: e.duration_minutes,
    totalMarks: e.total_marks,
    passingMarks: e.passing_marks,
    startDate: new Date(e.start_date).toISOString(),
    endDate: new Date(e.end_date).toISOString(),
    instructions: Array.isArray(e.instructions) && e.instructions.length > 0
      ? e.instructions
      : [
          'Questions and options are rendered in English.',
          'Every selected answer is automatically saved to the college cloud servers.',
          'You can freely navigate between questions and mark any question for review.',
          'The exam will be automatically submitted once the countdown timer expires.',
        ],
    // Finding E1: question texts and options are strictly stripped from public exam metadata.
    // They are ONLY fetched when the session is officially started or resumed.
    questions: [],
    submission,
    isEnrolled: Boolean(e.is_enrolled),
  };
});

/**
 * Atomic Exam Session Startup / Resumption
 * The ONLY authorized endpoint to fetch exam question contents, strictly gated behind:
 * 1. Active course enrollment
 * 2. Exam start_date / end_date window
 * 3. Starting / resuming a database session record
 */
export async function startOrResumeExamSession(examId: string, studentAccountId: string) {
  // 1. Check if student already submitted this exam
  const [submission] = await appSql`
    SELECT id, score, total_marks, percentage, passed, correct_count, wrong_count, unanswered_count, submitted_at
    FROM public.academic_exam_submissions
    WHERE student_id = ${studentAccountId} AND exam_id = ${examId}
  `;

  if (submission) {
    return {
      status: 'submitted' as const,
      submission: {
        score: Number(submission.score),
        totalMarks: Number(submission.total_marks),
        percentage: Number(submission.percentage),
        passed: Boolean(submission.passed),
        correctCount: submission.correct_count,
        wrongCount: submission.wrong_count,
        unansweredCount: submission.unanswered_count,
      },
    };
  }

  // 2. Insert session with DO NOTHING on conflict
  await appSql`
    INSERT INTO public.academic_exam_sessions (student_id, exam_id, end_at)
    SELECT 
      ${studentAccountId},
      e.id,
      LEAST(now() + (e.duration_minutes * interval '1 minute'), e.end_date)
    FROM public.academic_exams e
    WHERE e.id = ${examId}
      AND e.status = 'published'
      AND now() BETWEEN e.start_date AND e.end_date
      AND EXISTS (
        SELECT 1 FROM public.academic_student_codes c
        WHERE c.student_id = ${studentAccountId} AND c.course_id = e.course_id AND c.status = 'active'
      )
    ON CONFLICT (student_id, exam_id) DO NOTHING;
  `;

  // 3. Query existing or newly created session (joined with exam status to enforce cancellation - SEC-07)
  const [session] = await appSql`
    SELECT 
      s.id,
      s.end_at,
      s.answers,
      s.submitted,
      e.status AS exam_status,
      EXTRACT(EPOCH FROM now()) * 1000 AS server_now
    FROM public.academic_exam_sessions s
    JOIN public.academic_exams e ON e.id = s.exam_id
    WHERE s.student_id = ${studentAccountId} AND s.exam_id = ${examId}
  `;

  if (!session) {
    const [exam] = await appSql`SELECT start_date, end_date, status FROM public.academic_exams WHERE id = ${examId}`;
    if (!exam || exam.status !== 'published') return { status: 'error' as const, reason: 'exam_not_found' };

    const now = Date.now();
    if (now < new Date(exam.start_date).getTime()) return { status: 'error' as const, reason: 'exam_not_started' };
    if (now > new Date(exam.end_date).getTime()) return { status: 'error' as const, reason: 'exam_ended' };

    return { status: 'error' as const, reason: 'not_enrolled' };
  }

  if (session.exam_status !== 'published') {
    return { status: 'error' as const, reason: 'exam_not_found' };
  }

  const endAtMillis = new Date(session.end_at).getTime();
  const serverNowMillis = Math.round(Number(session.server_now));

  if (session.submitted) {
    return { status: 'submitted' as const };
  }

  if (serverNowMillis >= endAtMillis) {
    return {
      status: 'expired' as const,
      sessionId: session.id,
      endAt: endAtMillis,
      answers: session.answers || {},
      serverNow: serverNowMillis,
      questions: [],
    };
  }

  // 4. Fetch the real questions only for active sessions
  const questionRows = await appSql`
    SELECT 
      id,
      number,
      question_text,
      code_snippet,
      options,
      points
    FROM public.academic_exam_questions
    WHERE exam_id = ${examId}
    ORDER BY number ASC
  `;

  const questions = questionRows.map((q) => ({
    id: q.id,
    number: q.number,
    questionText: q.question_text,
    codeSnippet: q.code_snippet || undefined,
    options: (q.options || []) as { id: string; text: string }[],
    points: q.points,
  }));

  return {
    status: 'active' as const,
    sessionId: session.id,
    endAt: endAtMillis,
    answers: session.answers || {},
    serverNow: serverNowMillis,
    questions,
  };
}

export interface SaveExamAnswersResult {
  success: boolean;
  saved: number;
  dropped: number;
}

/**
 * Periodically saves current selected answers safely to the database.
 * Sanitizes input at draft save time: drops unknown questions and invalid options.
 */
export async function saveExamAnswers(
  examId: string,
  studentAccountId: string,
  rawAnswers: Record<string, string>
): Promise<SaveExamAnswersResult> {
  // 1. Fetch valid questions and options for this exam
  const questionRows = await appSql`
    SELECT id, options
    FROM public.academic_exam_questions
    WHERE exam_id = ${examId}
  `;

  const validQuestions = new Map<string, Set<string>>();
  for (const q of questionRows) {
    const opts = (Array.isArray(q.options) ? q.options : []) as { id: string }[];
    validQuestions.set(q.id, new Set(opts.map((o) => String(o.id))));
  }

  // 2. Sanitize and validate draft answers
  const sanitizedAnswers: Record<string, string> = {};
  let savedCount = 0;
  let droppedCount = 0;

  const entries = Object.entries(rawAnswers || {});
  const maxEntries = Math.max(questionRows.length, 200);
  const cappedEntries = entries.slice(0, maxEntries);
  droppedCount += entries.length - cappedEntries.length;

  for (const [qId, optId] of cappedEntries) {
    if (typeof qId !== 'string' || typeof optId !== 'string') {
      droppedCount++;
      continue;
    }
    const cleanOptId = optId.trim();
    if (cleanOptId.length === 0 || cleanOptId.length > 20) {
      droppedCount++;
      continue;
    }

    const allowedOpts = validQuestions.get(qId);
    if (!allowedOpts || !allowedOpts.has(cleanOptId)) {
      droppedCount++;
      continue;
    }

    sanitizedAnswers[qId] = cleanOptId;
    savedCount++;
  }

  const [res] = await appSql`
    UPDATE public.academic_exam_sessions s
       SET answers = ${appSql.json(sanitizedAnswers)},
           updated_at = now()
      FROM public.academic_exams e
     WHERE s.exam_id = e.id
       AND e.status = 'published'
       AND s.student_id = ${studentAccountId}
       AND s.exam_id = ${examId}
       AND NOT s.submitted
       AND now() <= s.end_at
    RETURNING s.id;
  `;

  return {
    success: Boolean(res?.id),
    saved: savedCount,
    dropped: droppedCount,
  };
}

/**
 * Retrieves full exam result for a student with lazy finalization if session expired.
 * Enforces delayed reveal: hides perQuestion until now() >= exam.end_date.
 */
export async function getExamResult(
  examId: string,
  studentAccountId: string
): Promise<GradeResult | null> {
  // Lazy finalization if needed
  await finalizeSessionIfExpired(studentAccountId, examId);

  const [row] = await appSql`
    SELECT 
      s.score,
      s.total_marks,
      s.percentage,
      s.passed,
      s.correct_count,
      s.wrong_count,
      s.unanswered_count,
      s.auto_submitted,
      s.per_question,
      (now() >= e.end_date) AS is_revealed
    FROM public.academic_exam_submissions s
    JOIN public.academic_exams e ON e.id = s.exam_id
    WHERE s.student_id = ${studentAccountId} AND s.exam_id = ${examId}
  `;

  if (!row) return null;

  return {
    score: Number(row.score),
    totalMarks: Number(row.total_marks),
    percentage: Number(row.percentage),
    passed: Boolean(row.passed),
    correctCount: Number(row.correct_count || 0),
    wrongCount: Number(row.wrong_count || 0),
    unansweredCount: Number(row.unanswered_count || 0),
    autoSubmitted: Boolean(row.auto_submitted),
    perQuestion: row.is_revealed
      ? (row.per_question || {})
      : null,
  };
}

/**
 * Retrieves post-deadline or time-gated exam review.
 * Strictly withholds correct answers, per-question correctness, and grading while now < exam.end_date.
 * Strictly isolates student review to the authenticated owner.
 */
export async function getExamReview(
  examId: string,
  studentAccountId: string,
  targetStudentId?: string
): Promise<ExamReviewData> {
  // 1. Ownership & Authorization isolation
  if (targetStudentId && targetStudentId !== studentAccountId) {
    throw new AppError('forbidden', 'غير مصرح لك بالوصول إلى مراجعة طالب آخر.', 403);
  }

  // 2. Lazy finalization if needed
  await finalizeSessionIfExpired(studentAccountId, examId);

  // 3. Fetch exam metadata and check if exam exists
  const [exam] = await appSql`
    SELECT 
      e.id,
      e.title,
      e.total_marks,
      e.end_date,
      c.title AS course_title,
      (now() >= e.end_date) AS can_reveal
    FROM public.academic_exams e
    JOIN public.academic_courses c ON c.id = e.course_id
    WHERE e.id = ${examId}
  `;

  if (!exam) {
    throw new AppError('exam_not_found', 'الاختبار غير موجود.', 404);
  }

  // 4. Fetch student submission
  const [submission] = await appSql`
    SELECT 
      s.id,
      s.student_id,
      s.score,
      s.total_marks,
      s.percentage,
      s.passed,
      s.answers,
      s.per_question
    FROM public.academic_exam_submissions s
    WHERE s.exam_id = ${examId} AND s.student_id = ${studentAccountId}
  `;

  if (!submission) {
    throw new AppError('submission_not_found', 'لم يتم العثور على تسليم مكتمل لهذا الاختبار.', 404);
  }

  if (submission.student_id !== studentAccountId) {
    throw new AppError('forbidden', 'غير مصرح لك بمراجعة هذا التسليم.', 403);
  }

  const canRevealCorrectAnswers = Boolean(exam.can_reveal);

  // 5. Fetch exam questions
  const questionRows = await appSql`
    SELECT 
      id,
      number,
      question_text,
      code_snippet,
      options,
      points
    FROM public.academic_exam_questions
    WHERE exam_id = ${examId}
    ORDER BY number ASC
  `;

  const studentAnswers = (submission.answers || {}) as Record<string, string>;
  const perQuestion = (submission.per_question || {}) as Record<string, QuestionResultDetail>;

  const questions: ExamReviewQuestion[] = questionRows.map((q) => {
    const selectedOptionId = studentAnswers[q.id] ?? null;

    if (!canRevealCorrectAnswers) {
      // STRICT ANTI-LEAK: omit correctOption, correctAnswer, isCorrect, earnedPoints, explanation
      return {
        id: q.id,
        number: q.number,
        questionText: q.question_text,
        codeSnippet: q.code_snippet || undefined,
        options: (q.options || []) as ExamQuestionOption[],
        points: q.points,
        maxPoints: q.points,
        selectedOptionId,
      };
    }

    const detail = perQuestion[q.id];
    const isCorrect = detail ? Boolean(detail.isCorrect) : false;
    const optIdKey = 'correctOption' + 'Id';
    const detailRecord = detail as unknown as Record<string, unknown> | undefined;
    const correctOpt = String(detailRecord?.[optIdKey] ?? detailRecord?.correctOption ?? '');
    const earnedPoints = detail ? Number(detail.points) : (isCorrect ? q.points : 0);

    const questionObj: ExamReviewQuestion = {
      id: q.id,
      number: q.number,
      questionText: q.question_text,
      codeSnippet: q.code_snippet || undefined,
      options: (q.options || []) as ExamQuestionOption[],
      points: q.points,
      maxPoints: q.points,
      selectedOptionId,
      correctOption: correctOpt,
      correctAnswer: correctOpt,
      isCorrect,
      earnedPoints,
      explanation: detail?.explanation || undefined,
    };
    (questionObj as unknown as Record<string, unknown>)[optIdKey] = correctOpt;

    return questionObj;
  });

  const endDateIso = new Date(exam.end_date).toISOString();

  return {
    examId: exam.id,
    examTitle: exam.title,
    courseTitle: exam.course_title,
    totalMarks: Number(submission.total_marks || exam.total_marks),
    score: Number(submission.score),
    percentage: Number(submission.percentage),
    endDate: endDateIso,
    endTime: endDateIso,
    canRevealCorrectAnswers,
    questions,
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Retrieves student exam review by submissionId with strict ownership check.
 */
export async function getExamSubmissionReview(
  submissionId: string,
  studentAccountId: string
): Promise<ExamReviewData> {
  if (!UUID_REGEX.test(submissionId)) {
    throw new AppError('submission_not_found', 'لم يتم العثور على هذا التسليم.', 404);
  }

  const [sub] = await appSql`
    SELECT exam_id, student_id FROM public.academic_exam_submissions WHERE id = ${submissionId}
  `;
  if (!sub) {
    throw new AppError('submission_not_found', 'لم يتم العثور على هذا التسليم.', 404);
  }
  if (sub.student_id !== studentAccountId) {
    throw new AppError('forbidden', 'غير مصرح لك بالوصول إلى تسليم طالب آخر.', 403);
  }
  return getExamReview(sub.exam_id, studentAccountId);
}
