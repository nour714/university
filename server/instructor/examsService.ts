import 'server-only';
import crypto from 'node:crypto';
import { z } from 'zod';
import { instructorSql } from '@/lib/db/instructor.server';
import { AppError } from '@/lib/errors';
import { assertInstructorOwnsCourse } from '@/server/instructor/service';
import { ImportedQuestionNormalizedSchema } from '@/lib/instructor/examImport';
import {
  InstructorExamDetail,
  InstructorExamLifecycleStatus,
  InstructorExamQuestionDraft,
  InstructorExamSummary,
} from '@/types/instructor';

export const ExamBuilderSchema = z
  .object({
    courseId: z
      .string()
      .trim()
      .min(1, 'يجب اختيار المقرر.')
      .max(50)
      .regex(/^[a-zA-Z0-9_-]+$/, 'معرف المقرر غير صالح.'),
    title: z.string().trim().min(3, 'عنوان الامتحان يجب أن لا يقل عن 3 أحرف.').max(200),
    description: z.string().trim().max(2000).optional().default(''),
    type: z.enum(['quiz', 'midterm', 'practical', 'final']),
    durationMinutes: z.coerce
      .number()
      .int('المدة يجب أن تكون عدداً صحيحاً بالدقائق.')
      .min(5, 'الحد الأدنى لمدة الامتحان 5 دقائق.')
      .max(300, 'الحد الأقصى لمدة الامتحان 300 دقيقة.'),
    passingMarks: z.coerce.number().int().positive().optional(),
    startDate: z.string().trim().min(1, 'تاريخ بداية الامتحان مطلوب.'),
    endDate: z.string().trim().min(1, 'تاريخ نهاية الامتحان مطلوب.'),
    status: z.enum(['draft', 'published']),
    questions: z.array(ImportedQuestionNormalizedSchema).max(100, 'الحد الأقصى 100 سؤال.'),
  })
  .superRefine((data, ctx) => {
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    if (Number.isNaN(start.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'تاريخ بداية الامتحان غير صالح.',
      });
    }
    if (Number.isNaN(end.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'تاريخ نهاية الامتحان غير صالح.',
      });
    }
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end <= start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية.',
      });
    }
    if (data.status === 'published' && data.questions.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['questions'],
        message: 'لا يمكن نشر امتحان بدون سؤال واحد على الأقل.',
      });
    }

    for (let i = 0; i < data.questions.length; i++) {
      const q = data.questions[i];
      const optionIds = new Set(q.options.map((o) => o.id));
      if (!optionIds.has(q.correctOptionId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['questions', i, 'correctOptionId'],
          message: `السؤال رقم ${i + 1}: الإجابة الصحيحة غير مطابقة للخيارات المتاحة.`,
        });
      }
    }
  });

function computeMarks(
  questions: { points: number }[],
  requestedPassingMarks?: number
): { totalMarks: number; passingMarks: number } {
  const totalMarks =
    questions.length > 0 ? questions.reduce((sum, q) => sum + Number(q.points), 0) : 10;
  const defaultPassing = Math.max(1, Math.ceil(totalMarks * 0.5));
  const passingMarks =
    requestedPassingMarks !== undefined
      ? Math.min(Math.max(1, requestedPassingMarks), totalMarks)
      : defaultPassing;
  return { totalMarks, passingMarks };
}

function isExamImmutable(
  status: string,
  startDate: Date | string,
  attemptsCount: number,
  nowMs: number = Date.now()
): boolean {
  if (status === 'cancelled') return true;
  if (attemptsCount > 0) return true;
  if (status === 'published' && new Date(startDate).getTime() <= nowMs) return true;
  return false;
}

/**
 * Lists all exams belonging to courses owned by the authenticated instructor.
 */
export async function listInstructorExams(
  instructorId: string
): Promise<InstructorExamSummary[]> {
  const rows = await instructorSql`
    SELECT
      e.id,
      e.course_id,
      c.code AS course_code,
      c.title AS course_title,
      e.title,
      e.description,
      e.type,
      e.status,
      e.duration_minutes,
      e.total_marks,
      e.passing_marks,
      e.start_date,
      e.end_date,
      (SELECT count(*)::int FROM public.academic_exam_questions q WHERE q.exam_id = e.id) AS questions_count,
      (SELECT count(*)::int FROM public.academic_exam_sessions s WHERE s.exam_id = e.id) AS sessions_count,
      (SELECT count(*)::int FROM public.academic_exam_submissions sub WHERE sub.exam_id = e.id) AS submissions_count
    FROM public.academic_exams e
    JOIN public.academic_courses c ON c.id = e.course_id
    JOIN public.instructor_courses ic ON ic.course_id = c.id
    WHERE ic.instructor_id = ${instructorId}
    ORDER BY e.created_at DESC, e.start_date DESC
  `;

  const nowMs = Date.now();
  return rows.map((r) => {
    const attemptsCount = Math.max(Number(r.sessions_count || 0), Number(r.submissions_count || 0));
    const status = (r.status || 'published') as InstructorExamLifecycleStatus;
    return {
      id: r.id,
      courseId: r.course_id,
      courseCode: r.course_code,
      courseTitle: r.course_title,
      title: r.title,
      description: r.description || '',
      type: (r.type || 'midterm') as InstructorExamSummary['type'],
      status,
      durationMinutes: Number(r.duration_minutes),
      totalMarks: Number(r.total_marks),
      passingMarks: Number(r.passing_marks),
      startDate: new Date(r.start_date).toISOString(),
      endDate: new Date(r.end_date).toISOString(),
      questionsCount: Number(r.questions_count) || 0,
      attemptsCount,
      submissionsCount: Number(r.submissions_count) || 0,
      isLocked: isExamImmutable(status, r.start_date, attemptsCount, nowMs),
    };
  });
}

/**
 * Fetches full exam detail including questions and answer keys (via academic_instructor)
 * strictly scoped to courses owned by the authenticated instructor.
 */
export async function getInstructorExamDetail(
  instructorId: string,
  examId: string
): Promise<InstructorExamDetail> {
  const [exam] = await instructorSql`
    SELECT
      e.id,
      e.course_id,
      c.code AS course_code,
      c.title AS course_title,
      e.title,
      e.description,
      e.type,
      e.status,
      e.instructions,
      e.duration_minutes,
      e.total_marks,
      e.passing_marks,
      e.start_date,
      e.end_date,
      (SELECT count(*)::int FROM public.academic_exam_sessions s WHERE s.exam_id = e.id) AS sessions_count,
      (SELECT count(*)::int FROM public.academic_exam_submissions sub WHERE sub.exam_id = e.id) AS submissions_count
    FROM public.academic_exams e
    JOIN public.academic_courses c ON c.id = e.course_id
    WHERE e.id = ${examId}
    LIMIT 1
  `;

  if (!exam) {
    throw new AppError('not_found', 'الامتحان غير موجود.', 404);
  }

  await assertInstructorOwnsCourse(instructorId, exam.course_id);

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

  const questions: InstructorExamQuestionDraft[] = qRows.map((q) => {
    const options = Array.isArray(q.options)
      ? (q.options as { id: string; text: string }[])
      : [];
    const isTf =
      options.length === 2 &&
      ((options[0]?.text === 'صح' && options[1]?.text === 'خطأ') ||
        (options[0]?.text?.toLowerCase() === 'true' &&
          options[1]?.text?.toLowerCase() === 'false'));

    return {
      id: q.id,
      questionType: isTf ? 'true_false' : 'mcq',
      questionText: q.question_text,
      codeSnippet: q.code_snippet || undefined,
      options,
      correctOptionId: q.correct_option_id || options[0]?.id || 'opt_a',
      points: Number(q.points) || 1,
      explanation: q.explanation || undefined,
    };
  });

  const attemptsCount = Math.max(Number(exam.sessions_count || 0), Number(exam.submissions_count || 0));
  const status = (exam.status || 'published') as InstructorExamLifecycleStatus;

  return {
    id: exam.id,
    courseId: exam.course_id,
    courseCode: exam.course_code,
    courseTitle: exam.course_title,
    title: exam.title,
    description: exam.description || '',
    type: (exam.type || 'midterm') as InstructorExamSummary['type'],
    status,
    durationMinutes: Number(exam.duration_minutes),
    totalMarks: Number(exam.total_marks),
    passingMarks: Number(exam.passing_marks),
    startDate: new Date(exam.start_date).toISOString(),
    endDate: new Date(exam.end_date).toISOString(),
    questionsCount: questions.length,
    attemptsCount,
    submissionsCount: Number(exam.submissions_count) || 0,
    isLocked: isExamImmutable(status, exam.start_date, attemptsCount),
    instructions: Array.isArray(exam.instructions) ? exam.instructions : [],
    questions,
  };
}

/**
 * Creates a new draft or published exam with questions and answer keys (in academic_private.exam_keys).
 * If status === 'published', notifies all active enrolled students ('exam').
 */
export async function createInstructorExam(
  instructorId: string,
  rawInput: unknown
): Promise<{ examId: string; notifiedStudentsCount: number }> {
  const parsed = ExamBuilderSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      parsed.error.issues[0]?.message || 'بيانات الامتحان غير صالحة.',
      400
    );
  }

  const data = parsed.data;
  await assertInstructorOwnsCourse(instructorId, data.courseId);

  const examId = `exam-${crypto.randomUUID().slice(0, 12)}`;
  const { totalMarks, passingMarks } = computeMarks(data.questions, data.passingMarks);

  return await instructorSql.begin(async (tx) => {
    const [courseInfo] = await tx`
      SELECT code, title FROM public.academic_courses WHERE id = ${data.courseId} LIMIT 1
    `;

    await tx`
      INSERT INTO public.academic_exams (
        id, course_id, title, description, type, status,
        duration_minutes, total_marks, passing_marks, start_date, end_date
      ) VALUES (
        ${examId},
        ${data.courseId},
        ${data.title},
        ${data.description || ''},
        ${data.type},
        ${data.status},
        ${data.durationMinutes},
        ${totalMarks},
        ${passingMarks},
        ${new Date(data.startDate).toISOString()},
        ${new Date(data.endDate).toISOString()}
      )
    `;

    const questionInsertRows = data.questions.map((q, i) => ({
      id: `q-${crypto.randomUUID().slice(0, 12)}`,
      exam_id: examId,
      number: i + 1,
      question_text: q.questionText,
      code_snippet: q.codeSnippet || null,
      options: tx.json(q.options),
      points: q.points,
    }));

    const keyInsertRows = data.questions.map((q, i) => ({
      question_id: questionInsertRows[i].id,
      correct_option_id: q.correctOptionId,
      explanation: q.explanation || '',
    }));

    if (questionInsertRows.length > 0) {
      await tx`
        INSERT INTO public.academic_exam_questions ${tx(
          questionInsertRows,
          'id',
          'exam_id',
          'number',
          'question_text',
          'code_snippet',
          'options',
          'points'
        )}
      `;

      await tx`
        INSERT INTO academic_private.exam_keys ${tx(
          keyInsertRows,
          'question_id',
          'correct_option_id',
          'explanation'
        )}
      `;
    }

    let notifiedStudentsCount = 0;
    if (data.status === 'published') {
      const notifTitle = `امتحان جديد منشور في ${courseInfo?.code || data.courseId}: ${data.title}`.slice(0, 200);
      const notifMsg = `تم نشر امتحان "${data.title}" في مقرر ${courseInfo?.title || data.courseId}. مدة الامتحان ${data.durationMinutes} دقيقة.`.slice(0, 1000);

      const inserted = await tx`
        INSERT INTO public.academic_notifications (
          student_id, title, message, type, priority, action_url, action_label
        )
        SELECT
          sc.student_id,
          ${notifTitle},
          ${notifMsg},
          'exam',
          'urgent',
          '/exams',
          'عرض الاختبارات'
        FROM public.academic_student_codes sc
        WHERE sc.course_id = ${data.courseId}
          AND sc.status = 'active'
        RETURNING id
      `;
      notifiedStudentsCount = inserted.length;
    }

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        ${data.status === 'published' ? 'EXAM_PUBLISHED' : 'EXAM_CREATED'},
        ${tx.json({
          examId,
          courseId: data.courseId,
          status: data.status,
          questionsCount: data.questions.length,
          notifiedStudentsCount,
        })}
      )
    `;

    return { examId, notifiedStudentsCount };
  });
}

/**
 * Updates an exam while strictly enforcing post-attempt immutability (409 Conflict).
 */
export async function updateInstructorExam(
  instructorId: string,
  examId: string,
  rawInput: unknown
): Promise<{ notifiedStudentsCount: number }> {
  const parsed = ExamBuilderSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      parsed.error.issues[0]?.message || 'بيانات الامتحان غير صالحة.',
      400
    );
  }

  const data = parsed.data;

  return await instructorSql.begin(async (tx) => {
    const [existing] = await tx`
      SELECT
        e.id,
        e.course_id,
        e.status,
        e.start_date,
        e.end_date,
        now() AS db_now,
        (SELECT count(*)::int FROM public.academic_exam_sessions s WHERE s.exam_id = e.id) AS sessions_count,
        (SELECT count(*)::int FROM public.academic_exam_submissions sub WHERE sub.exam_id = e.id) AS submissions_count
      FROM public.academic_exams e
      WHERE e.id = ${examId}
      FOR UPDATE
    `;

    if (!existing) {
      throw new AppError('not_found', 'الامتحان غير موجود.', 404);
    }

    await assertInstructorOwnsCourse(instructorId, existing.course_id, tx);
    if (data.courseId !== existing.course_id) {
      await assertInstructorOwnsCourse(instructorId, data.courseId, tx);
    }

    const attemptsCount = Math.max(Number(existing.sessions_count || 0), Number(existing.submissions_count || 0));
    const dbNowMs = new Date(existing.db_now).getTime();

    if (isExamImmutable(existing.status, existing.start_date, attemptsCount, dbNowMs)) {
      throw new AppError(
        'exam_locked',
        'لا يمكن تعديل أسئلة الامتحان أو إعداداته بعد بدء محاولات الطلاب أو انطلاق موعده.',
        409
      );
    }

    const { totalMarks, passingMarks } = computeMarks(data.questions, data.passingMarks);

    await tx`
      UPDATE public.academic_exams
         SET course_id = ${data.courseId},
             title = ${data.title},
             description = ${data.description || ''},
             type = ${data.type},
             status = ${data.status},
             duration_minutes = ${data.durationMinutes},
             total_marks = ${totalMarks},
             passing_marks = ${passingMarks},
             start_date = ${new Date(data.startDate).toISOString()},
             end_date = ${new Date(data.endDate).toISOString()}
       WHERE id = ${examId}
    `;

    // Replace questions and answer keys atomically
    await tx`
      DELETE FROM public.academic_exam_questions WHERE exam_id = ${examId}
    `;

    const questionInsertRows = data.questions.map((q, i) => ({
      id: `q-${crypto.randomUUID().slice(0, 12)}`,
      exam_id: examId,
      number: i + 1,
      question_text: q.questionText,
      code_snippet: q.codeSnippet || null,
      options: tx.json(q.options),
      points: q.points,
    }));

    const keyInsertRows = data.questions.map((q, i) => ({
      question_id: questionInsertRows[i].id,
      correct_option_id: q.correctOptionId,
      explanation: q.explanation || '',
    }));

    if (questionInsertRows.length > 0) {
      await tx`
        INSERT INTO public.academic_exam_questions ${tx(
          questionInsertRows,
          'id',
          'exam_id',
          'number',
          'question_text',
          'code_snippet',
          'options',
          'points'
        )}
      `;

      await tx`
        INSERT INTO academic_private.exam_keys ${tx(
          keyInsertRows,
          'question_id',
          'correct_option_id',
          'explanation'
        )}
      `;
    }

    let notifiedStudentsCount = 0;
    const transitionedToPublished = existing.status === 'draft' && data.status === 'published';
    if (transitionedToPublished) {
      const [courseInfo] = await tx`
        SELECT code, title FROM public.academic_courses WHERE id = ${data.courseId} LIMIT 1
      `;
      const notifTitle = `امتحان جديد منشور في ${courseInfo?.code || data.courseId}: ${data.title}`.slice(0, 200);
      const notifMsg = `تم نشر امتحان "${data.title}" في مقرر ${courseInfo?.title || data.courseId}. مدة الامتحان ${data.durationMinutes} دقيقة.`.slice(0, 1000);

      const inserted = await tx`
        INSERT INTO public.academic_notifications (
          student_id, title, message, type, priority, action_url, action_label
        )
        SELECT
          sc.student_id,
          ${notifTitle},
          ${notifMsg},
          'exam',
          'urgent',
          '/exams',
          'عرض الاختبارات'
        FROM public.academic_student_codes sc
        WHERE sc.course_id = ${data.courseId}
          AND sc.status = 'active'
        RETURNING id
      `;
      notifiedStudentsCount = inserted.length;
    }

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        ${transitionedToPublished ? 'EXAM_PUBLISHED' : 'EXAM_UPDATED'},
        ${tx.json({
          examId,
          courseId: data.courseId,
          status: data.status,
          questionsCount: data.questions.length,
          notifiedStudentsCount,
        })}
      )
    `;

    return { notifiedStudentsCount };
  });
}

/**
 * Extends an exam's end_date (never shortens past now or current end_date) and logs to audit_log.
 */
export async function extendExamEndDate(
  instructorId: string,
  examId: string,
  newEndDateIso: string
): Promise<{ endDate: string }> {
  const newEndDate = new Date(newEndDateIso);
  if (Number.isNaN(newEndDate.getTime())) {
    throw new AppError('validation_error', 'تاريخ التمديد غير صالح.', 400);
  }

  return await instructorSql.begin(async (tx) => {
    const [existing] = await tx`
      SELECT id, course_id, status, end_date, now() AS db_now
      FROM public.academic_exams
      WHERE id = ${examId}
      FOR UPDATE
    `;

    if (!existing) {
      throw new AppError('not_found', 'الامتحان غير موجود.', 404);
    }

    await assertInstructorOwnsCourse(instructorId, existing.course_id, tx);

    if (existing.status === 'cancelled') {
      throw new AppError('exam_cancelled', 'لا يمكن تمديد امتحان تم إلغاؤه.', 409);
    }

    const currentEnd = new Date(existing.end_date);
    const dbNow = new Date(existing.db_now);

    if (newEndDate <= currentEnd || newEndDate <= dbNow) {
      throw new AppError(
        'invalid_extension',
        'تاريخ التمديد الجديد يجب أن يكون أحدث من موعد الإغلاق الحالي ومن الوقت الحالي.',
        400
      );
    }

    await tx`
      UPDATE public.academic_exams
         SET end_date = ${newEndDate.toISOString()}
       WHERE id = ${examId}
    `;

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'EXAM_END_DATE_EXTENDED',
        ${tx.json({
          examId,
          courseId: existing.course_id,
          previousEndDate: currentEnd.toISOString(),
          newEndDate: newEndDate.toISOString(),
        })}
      )
    `;

    return { endDate: newEndDate.toISOString() };
  });
}

/**
 * Cancels an exam (sets status='cancelled') and logs to audit_log.
 */
export async function cancelInstructorExam(
  instructorId: string,
  examId: string
): Promise<void> {
  await instructorSql.begin(async (tx) => {
    const [existing] = await tx`
      SELECT id, course_id, status
      FROM public.academic_exams
      WHERE id = ${examId}
      FOR UPDATE
    `;

    if (!existing) {
      throw new AppError('not_found', 'الامتحان غير موجود.', 404);
    }

    await assertInstructorOwnsCourse(instructorId, existing.course_id, tx);

    await tx`
      UPDATE public.academic_exams
         SET status = 'cancelled'
       WHERE id = ${examId}
    `;

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'EXAM_CANCELLED',
        ${tx.json({ examId, courseId: existing.course_id, previousStatus: existing.status })}
      )
    `;
  });
}

/**
 * Deletes an exam if and only if no student attempts exist and it is not locked (409 otherwise).
 */
export async function deleteInstructorExam(
  instructorId: string,
  examId: string
): Promise<void> {
  await instructorSql.begin(async (tx) => {
    const [existing] = await tx`
      SELECT
        e.id,
        e.course_id,
        e.title,
        e.status,
        e.start_date,
        now() AS db_now,
        (SELECT count(*)::int FROM public.academic_exam_sessions s WHERE s.exam_id = e.id) AS sessions_count,
        (SELECT count(*)::int FROM public.academic_exam_submissions sub WHERE sub.exam_id = e.id) AS submissions_count
      FROM public.academic_exams e
      WHERE e.id = ${examId}
      FOR UPDATE
    `;

    if (!existing) {
      throw new AppError('not_found', 'الامتحان غير موجود.', 404);
    }

    await assertInstructorOwnsCourse(instructorId, existing.course_id, tx);

    const attemptsCount = Math.max(Number(existing.sessions_count || 0), Number(existing.submissions_count || 0));
    const dbNowMs = new Date(existing.db_now).getTime();

    if (isExamImmutable(existing.status, existing.start_date, attemptsCount, dbNowMs)) {
      throw new AppError(
        'exam_locked',
        'لا يمكن حذف الامتحان بعد بدء محاولات الطلاب أو انطلاق موعده.',
        409
      );
    }

    await tx`
      DELETE FROM public.academic_exams WHERE id = ${examId}
    `;

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'EXAM_DELETED',
        ${tx.json({ examId, courseId: existing.course_id, title: existing.title })}
      )
    `;
  });
}
