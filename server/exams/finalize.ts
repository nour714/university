import 'server-only';
import { graderSql } from '@/lib/db/grader.server';
import { submitAndGradeExam } from '@/server/exams/submit';
import { GradeResult } from '@/types/exam';
import { logger } from '@/lib/log';

export interface FinalizeSummary {
  attempted: number;
  finalizedCount: number;
  failedCount: number;
}

/**
 * Sweeps unsubmitted sessions that have expired at least 15 seconds ago.
 * - Orders by end_at ASC so oldest expired sessions are processed first.
 * - Filters by finalize_attempts < 5 to prevent poison sessions from starving the queue.
 * - Validates session state before grading to ensure concurrency safety.
 * - Relies on submitAndGradeExam's atomic row lock (SELECT ... FOR UPDATE) and idempotent submission handling.
 */
export async function finalizeExpiredSessions(limit = 200): Promise<FinalizeSummary> {
  const expiredSessions = await graderSql`
    SELECT id, student_id, exam_id
    FROM public.academic_exam_sessions
    WHERE submitted = false
      AND now() > end_at + interval '15 seconds'
      AND finalize_attempts < 5
    ORDER BY end_at ASC
    LIMIT ${limit}
  `;

  let finalizedCount = 0;
  let failedCount = 0;

  for (const s of expiredSessions) {
    // Quick re-check: if submitted already (e.g. by student action or concurrent worker), skip gracefully
    const [fresh] = await graderSql`
      SELECT submitted, finalize_attempts
      FROM public.academic_exam_sessions
      WHERE id = ${s.id}
    `;

    if (!fresh || fresh.submitted || fresh.finalize_attempts >= 5) {
      continue;
    }

    try {
      await submitAndGradeExam(s.exam_id, s.student_id, undefined, true);
      finalizedCount++;
    } catch (err) {
      failedCount++;
      logger.error(`Failed to auto-finalize session ${s.id} for student ${s.student_id}:`, err);

      try {
        await graderSql`
          UPDATE public.academic_exam_sessions
             SET finalize_attempts = finalize_attempts + 1,
                 updated_at = now()
           WHERE id = ${s.id}
        `;

        await graderSql`
          INSERT INTO academic_private.audit_log (actor, action, details)
          VALUES (
            ${s.student_id},
            'FINALIZE_FAILED',
            ${graderSql.json({
              session_id: s.id,
              exam_id: s.exam_id,
              error: err instanceof Error ? err.message : String(err),
            })}
          )
        `;
      } catch (logErr) {
        logger.error('Failed to update finalize_attempts or write audit log:', logErr);
      }
    }
  }

  return {
    attempted: expiredSessions.length,
    finalizedCount,
    failedCount,
  };
}

/**
 * Lazy finalization helper: auto-grades a student's session if time has expired past the
 * 15-second submission grace window and it remains unsubmitted (DB-02).
 */
export async function finalizeSessionIfExpired(
  studentAccountId: string,
  examId: string
): Promise<GradeResult | null> {
  const [session] = await graderSql`
    SELECT id, submitted, end_at, finalize_attempts, now() AS db_now
    FROM public.academic_exam_sessions
    WHERE student_id = ${studentAccountId} AND exam_id = ${examId}
  `;

  if (!session) return null;
  if (session.submitted) return null;
  if (Number(session.finalize_attempts || 0) >= 5) return null;

  const dbNow = new Date(session.db_now).getTime();
  const endAt = new Date(session.end_at).getTime();

  // Wait 15s past end_at so lazy finalization never races with submitAndGradeExam's 10s network grace window
  if (dbNow > endAt + 15_000) {
    try {
      return await submitAndGradeExam(examId, studentAccountId, undefined, true);
    } catch (err) {
      logger.error('Lazy finalization failed:', err);
      return null;
    }
  }

  return null;
}

/**
 * Lazily finalizes all expired unsubmitted sessions for a specific student (DB-02).
 */
export async function finalizeExpiredSessionsForStudent(
  studentAccountId: string,
  limit = 20
): Promise<number> {
  try {
    const expiredSessions = await graderSql`
      SELECT id, exam_id
      FROM public.academic_exam_sessions
      WHERE student_id = ${studentAccountId}
        AND submitted = false
        AND now() > end_at + interval '15 seconds'
        AND finalize_attempts < 5
      ORDER BY end_at ASC
      LIMIT ${limit}
    `;

    let finalized = 0;
    for (const s of expiredSessions) {
      try {
        await submitAndGradeExam(s.exam_id, studentAccountId, undefined, true);
        finalized++;
      } catch (err) {
        logger.error(`Lazy student finalization failed for session ${s.id}:`, err);
      }
    }
    return finalized;
  } catch (err) {
    logger.error('finalizeExpiredSessionsForStudent failed:', err);
    return 0;
  }
}

/**
 * Lazily finalizes expired unsubmitted sessions for a specific exam when an instructor
 * inspects results (DB-02).
 */
export async function finalizeExpiredSessionsForExam(
  examId: string,
  limit = 100
): Promise<number> {
  try {
    const expiredSessions = await graderSql`
      SELECT id, student_id
      FROM public.academic_exam_sessions
      WHERE exam_id = ${examId}
        AND submitted = false
        AND now() > end_at + interval '15 seconds'
        AND finalize_attempts < 5
      ORDER BY end_at ASC
      LIMIT ${limit}
    `;

    let finalized = 0;
    for (const s of expiredSessions) {
      try {
        await submitAndGradeExam(examId, s.student_id, undefined, true);
        finalized++;
      } catch (err) {
        logger.error(`Lazy exam finalization failed for session ${s.id}:`, err);
      }
    }
    return finalized;
  } catch (err) {
    logger.error('finalizeExpiredSessionsForExam failed:', err);
    return 0;
  }
}
