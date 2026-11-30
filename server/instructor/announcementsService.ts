import 'server-only';
import { z } from 'zod';
import { instructorSql } from '@/lib/db/instructor.server';
import { AppError } from '@/lib/errors';
import { checkRateLimit } from '@/server/security/rateLimit';
import { assertInstructorOwnsCourse } from '@/server/instructor/service';

export const CourseAnnouncementSchema = z.object({
  courseId: z
    .string()
    .trim()
    .min(1, 'يجب اختيار المقرر.')
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/, 'معرف المقرر غير صالح.'),
  title: z
    .string()
    .trim()
    .min(3, 'عنوان الإعلان يجب أن لا يقل عن 3 أحرف.')
    .max(200, 'عنوان الإعلان طويل جداً.'),
  body: z
    .string()
    .trim()
    .min(5, 'نص الإعلان يجب أن لا يقل عن 5 أحرف.')
    .max(1000, 'نص الإعلان يجب ألا يتجاوز 1000 حرف.'),
});

/**
 * Sends an announcement notification to all active enrolled students in an owned course.
 * Strictly rate-limited to 5 announcements / hour / course via PostgreSQL sliding-window rate limiter.
 */
export async function sendCourseAnnouncement(
  instructorId: string,
  rawInput: unknown
): Promise<{ notifiedStudentsCount: number }> {
  const parsed = CourseAnnouncementSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      parsed.error.issues[0]?.message || 'بيانات الإعلان غير صالحة.',
      400
    );
  }

  const { courseId, title, body } = parsed.data;
  await assertInstructorOwnsCourse(instructorId, courseId);

  // Rate limit: 5 announcements / hour / course
  const rateLimit = await checkRateLimit(`course:${courseId}`, 'announcement', 5, 3600);
  if (!rateLimit.allowed) {
    throw new AppError(
      'rate_limited',
      'تم تجاوز الحد الأقصى لإرسال الإعلانات لهذا المقرر (5 إعلانات في الساعة). يرجى المحاولة لاحقاً.',
      429
    );
  }

  return await instructorSql.begin(async (tx) => {
    const [course] = await tx`
      SELECT code, title FROM public.academic_courses WHERE id = ${courseId} LIMIT 1
    `;
    const fullTitle = `[${course?.code || courseId}] ${title}`.slice(0, 200);

    const inserted = await tx`
      INSERT INTO public.academic_notifications (
        student_id, title, message, type, priority, action_url, action_label
      )
      SELECT
        sc.student_id,
        ${fullTitle},
        ${body},
        'announcement',
        'normal',
        ${'/courses/' + courseId},
        'عرض المقرر'
      FROM public.academic_student_codes sc
      WHERE sc.course_id = ${courseId}
        AND sc.status = 'active'
      RETURNING id
    `;

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'COURSE_ANNOUNCEMENT_SENT',
        ${tx.json({
          courseId,
          title: fullTitle,
          notifiedStudentsCount: inserted.length,
        })}
      )
    `;

    return { notifiedStudentsCount: inserted.length };
  });
}
