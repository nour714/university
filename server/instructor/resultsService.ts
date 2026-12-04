import 'server-only';
import { z } from 'zod';
import { instructorSql } from '@/lib/db/instructor.server';
import { AppError } from '@/lib/errors';
import { assertInstructorOwnsCourse } from '@/server/instructor/service';
import { finalizeExpiredSessionsForExam } from '@/server/exams/finalize';
import {
  HardestQuestionStat,
  InstructorAttemptReviewQuestion,
  InstructorExamAnalytics,
  InstructorExamLifecycleStatus,
  InstructorExamResultsData,
  InstructorExamSubmissionRow,
  InstructorStudentAttemptDetail,
} from '@/types/instructor';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GrantRetakeSchema = z.object({
  examId: z.string().trim().min(1).max(100),
  submissionId: z.string().trim().regex(UUID_REGEX, 'معرف التسليم غير صالح.'),
  reason: z
    .string()
    .trim()
    .min(10, 'يرجى كتابة سبب واضح لا يقل عن 10 أحرف لمنح محاولة استثنائية.')
    .max(1000, 'السبب طويل جداً.'),
});

/**
 * Computes exam analytics, hardest question, and student submission roster
 * strictly scoped to courses owned by the authenticated instructor.
 */
export async function getInstructorExamResults(
  instructorId: string,
  examId: string
): Promise<InstructorExamResultsData> {
  const [exam] = await instructorSql`
    SELECT
      e.id,
      e.course_id,
      c.code AS course_code,
      c.title AS course_title,
      e.title,
      e.total_marks,
      e.passing_marks,
      e.status
    FROM public.academic_exams e
    JOIN public.academic_courses c ON c.id = e.course_id
    WHERE e.id = ${examId}
    LIMIT 1
  `;

  if (!exam) {
    throw new AppError('not_found', 'الامتحان غير موجود.', 404);
  }

  await assertInstructorOwnsCourse(instructorId, exam.course_id);

  // Lazily finalize expired unsubmitted sessions for this exam before aggregating results (DB-02)
  await finalizeExpiredSessionsForExam(examId);

  const [[enrolledRow], subRows, questionRows] = await Promise.all([
    instructorSql`
      SELECT count(DISTINCT sc.student_id)::int AS count
      FROM public.academic_student_codes sc
      WHERE sc.course_id = ${exam.course_id}
        AND sc.status = 'active'
    `,
    instructorSql`
      SELECT
        s.id AS submission_id,
        s.student_id,
        COALESCE(p.full_name, 'طالب جامعي') AS student_name,
        COALESCE(p.student_code, a.national_id) AS student_code,
        s.score,
        s.total_marks,
        s.percentage,
        s.passed,
        s.auto_submitted,
        s.submitted_at,
        s.per_question
      FROM public.academic_exam_submissions s
      JOIN public.academic_accounts a ON a.id = s.student_id
      LEFT JOIN public.academic_profiles p ON p.id = s.student_id
      WHERE s.exam_id = ${examId}
      ORDER BY s.submitted_at DESC, s.score DESC
    `,
    instructorSql`
      SELECT id, number, question_text
      FROM public.academic_exam_questions
      WHERE exam_id = ${examId}
      ORDER BY number ASC
    `,
  ]);

  const totalEnrolled = Number(enrolledRow?.count) || 0;
  const submittedCount = subRows.length;

  const submissions: InstructorExamSubmissionRow[] = subRows.map((r) => ({
    submissionId: r.submission_id,
    studentId: r.student_id,
    studentName: r.student_name,
    studentCode: r.student_code,
    score: Number(r.score) || 0,
    totalMarks: Number(r.total_marks) || Number(exam.total_marks),
    percentage: Number(r.percentage) || 0,
    passed: Boolean(r.passed),
    autoSubmitted: Boolean(r.auto_submitted),
    submittedAt: new Date(r.submitted_at).toISOString(),
  }));

  let averageScore = 0;
  let averagePercentage = 0;
  let highestScore = 0;
  let lowestScore = 0;
  let passRate = 0;

  if (submittedCount > 0) {
    const scores = submissions.map((s) => s.score);
    const totalScore = scores.reduce((acc, v) => acc + v, 0);
    const totalPct = submissions.reduce((acc, s) => acc + s.percentage, 0);
    const passedCount = submissions.filter((s) => s.passed).length;

    averageScore = Number((totalScore / submittedCount).toFixed(2));
    averagePercentage = Number((totalPct / submittedCount).toFixed(2));
    highestScore = Math.max(...scores);
    lowestScore = Math.min(...scores);
    passRate = Number(((passedCount / submittedCount) * 100).toFixed(1));
  }

  let hardestQuestion: HardestQuestionStat | null = null;
  if (submittedCount > 0 && questionRows.length > 0) {
    for (const q of questionRows) {
      let wrongCount = 0;
      for (const s of subRows) {
        const pq = (s.per_question || {}) as Record<string, unknown>;
        const detail = pq[q.id];
        if (detail === false) {
          wrongCount++;
        } else if (detail && typeof detail === 'object') {
          if (!(detail as { isCorrect?: boolean }).isCorrect) {
            wrongCount++;
          }
        } else {
          // Missing entry treated as unanswered/incorrect
          wrongCount++;
        }
      }

      const errorRate = Number(((wrongCount / submittedCount) * 100).toFixed(1));
      if (
        !hardestQuestion ||
        errorRate > hardestQuestion.errorRate ||
        (errorRate === hardestQuestion.errorRate && Number(q.number) < hardestQuestion.number)
      ) {
        hardestQuestion = {
          questionId: q.id,
          number: Number(q.number),
          questionText: q.question_text,
          wrongCount,
          totalAttempts: submittedCount,
          errorRate,
        };
      }
    }
  }

  const analytics: InstructorExamAnalytics = {
    totalEnrolled,
    submittedCount,
    averageScore,
    averagePercentage,
    highestScore,
    lowestScore,
    passRate,
    hardestQuestion,
  };

  return {
    exam: {
      id: exam.id,
      courseId: exam.course_id,
      courseCode: exam.course_code,
      courseTitle: exam.course_title,
      title: exam.title,
      totalMarks: Number(exam.total_marks),
      passingMarks: Number(exam.passing_marks),
      status: (exam.status || 'published') as InstructorExamLifecycleStatus,
    },
    analytics,
    submissions,
  };
}

/**
 * Retrieves an individual student's full submitted exam paper for instructor inspection.
 */
export async function getInstructorStudentAttempt(
  instructorId: string,
  examId: string,
  submissionId: string
): Promise<InstructorStudentAttemptDetail> {
  if (!UUID_REGEX.test(submissionId)) {
    throw new AppError('not_found', 'التسليم المطلوب غير موجود.', 404);
  }

  const [sub] = await instructorSql`
    SELECT
      s.id AS submission_id,
      s.exam_id,
      s.student_id,
      s.score,
      s.total_marks,
      s.percentage,
      s.passed,
      s.auto_submitted,
      s.submitted_at,
      s.answers,
      s.per_question,
      e.title AS exam_title,
      e.course_id,
      c.code AS course_code,
      COALESCE(p.full_name, 'طالب جامعي') AS student_name,
      COALESCE(p.student_code, a.national_id) AS student_code
    FROM public.academic_exam_submissions s
    JOIN public.academic_exams e ON e.id = s.exam_id
    JOIN public.academic_courses c ON c.id = e.course_id
    JOIN public.academic_accounts a ON a.id = s.student_id
    LEFT JOIN public.academic_profiles p ON p.id = s.student_id
    WHERE s.id = ${submissionId}
      AND s.exam_id = ${examId}
    LIMIT 1
  `;

  if (!sub) {
    throw new AppError('not_found', 'التسليم المطلوب غير موجود.', 404);
  }

  await assertInstructorOwnsCourse(instructorId, sub.course_id);

  const qRows = await instructorSql`
    SELECT
      q.id,
      q.number,
      q.question_text,
      q.code_snippet,
      q.options,
      q.points,
      k.correct_option_id,
      k.explanation
    FROM public.academic_exam_questions q
    LEFT JOIN academic_private.exam_keys k ON k.question_id = q.id
    WHERE q.exam_id = ${examId}
    ORDER BY q.number ASC
  `;

  const answers = (sub.answers || {}) as Record<string, string>;
  const perQuestion = (sub.per_question || {}) as Record<
    string,
    boolean | { isCorrect?: boolean; points?: number; correctOptionId?: string; explanation?: string }
  >;

  const questions: InstructorAttemptReviewQuestion[] = qRows.map((q) => {
    const selectedOptionId = answers[q.id] ?? null;
    const pqEntry = perQuestion[q.id];
    const isCorrect =
      typeof pqEntry === 'boolean'
        ? pqEntry
        : Boolean(pqEntry && pqEntry.isCorrect);
    const earnedPoints =
      pqEntry && typeof pqEntry === 'object' && typeof pqEntry.points === 'number'
        ? Number(pqEntry.points)
        : isCorrect
        ? Number(q.points)
        : 0;

    return {
      id: q.id,
      number: Number(q.number),
      questionText: q.question_text,
      codeSnippet: q.code_snippet || undefined,
      options: Array.isArray(q.options) ? (q.options as { id: string; text: string }[]) : [],
      points: Number(q.points),
      selectedOptionId,
      correctOptionId: String(q.correct_option_id || ''),
      isCorrect,
      earnedPoints,
      explanation: q.explanation || undefined,
    };
  });

  return {
    submissionId: sub.submission_id,
    examId: sub.exam_id,
    examTitle: sub.exam_title,
    courseCode: sub.course_code,
    studentId: sub.student_id,
    studentName: sub.student_name,
    studentCode: sub.student_code,
    score: Number(sub.score) || 0,
    totalMarks: Number(sub.total_marks) || 0,
    percentage: Number(sub.percentage) || 0,
    passed: Boolean(sub.passed),
    autoSubmitted: Boolean(sub.auto_submitted),
    submittedAt: new Date(sub.submitted_at).toISOString(),
    questions,
  };
}

/**
 * Atomically resets a student's attempt (submission + session) inside a DB transaction
 * and logs { instructorId, studentId, examId, reason, previousScore } to academic_private.audit_log.
 */
export async function grantStudentExamRetake(
  instructorId: string,
  rawInput: unknown
): Promise<{ studentId: string; previousScore: number }> {
  const parsed = GrantRetakeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      parsed.error.issues[0]?.message || 'بيانات منح المحاولة الاستثنائية غير صالحة.',
      400
    );
  }

  const { examId, submissionId, reason } = parsed.data;

  return await instructorSql.begin(async (tx) => {
    const [exam] = await tx`
      SELECT id, course_id
      FROM public.academic_exams
      WHERE id = ${examId}
      LIMIT 1
    `;

    if (!exam) {
      throw new AppError('not_found', 'الامتحان غير موجود.', 404);
    }

    await assertInstructorOwnsCourse(instructorId, exam.course_id, tx);

    const [sub] = await tx`
      DELETE FROM public.academic_exam_submissions
      WHERE id = ${submissionId}
        AND exam_id = ${examId}
      RETURNING id, student_id, score
    `;

    if (!sub) {
      throw new AppError('not_found', 'لم يتم العثور على التسليم المطلوب.', 404);
    }

    const previousScore = Number(sub.score) || 0;

    await tx`
      DELETE FROM public.academic_exam_sessions
      WHERE student_id = ${sub.student_id}
        AND exam_id = ${examId}
    `;

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'EXAM_RETAKE_GRANTED',
        ${tx.json({
          instructorId,
          studentId: sub.student_id,
          examId,
          reason,
          previousScore,
        })}
      )
    `;

    return {
      studentId: sub.student_id,
      previousScore,
    };
  });
}
