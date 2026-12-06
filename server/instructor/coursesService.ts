import 'server-only';
import crypto from 'node:crypto';
import { z } from 'zod';
import { instructorSql } from '@/lib/db/instructor.server';
import { AppError } from '@/lib/errors';
import { isSafePublicHttpsUrl } from '@/lib/safeUrl';
import { assertInstructorOwnsCourse } from '@/server/instructor/service';
import {
  InstructorCourseContentItem,
  InstructorCourseDetail,
} from '@/types/instructor';

const MATERIAL_KEY_REGEX = /^courses\/[a-zA-Z0-9_-]+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|webp)$/i;

export const CreateCourseMaterialSchema = z.object({
  courseId: z
    .string()
    .trim()
    .min(1, 'معرف المقرر مطلوب.')
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/, 'معرف المقرر غير صالح.'),
  title: z.string().trim().min(2, 'عنوان المحتوى يجب أن لا يقل عن حرفين.').max(200),
  description: z.string().trim().max(1000).optional().default(''),
  type: z.enum(['file', 'image', 'video', 'link']),
  format: z.string().trim().max(20).optional(),
  sizeLabel: z.string().trim().max(30).optional().default(''),
  duration: z.string().trim().max(30).optional().default(''),
  storageKey: z.string().trim().max(500).optional(),
  externalUrl: z.string().trim().max(2000).optional(),
});

export const UpdateCourseMaterialSchema = z.object({
  courseId: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/),
  contentId: z.string().trim().min(1).max(50),
  title: z.string().trim().min(2, 'عنوان المحتوى يجب أن لا يقل عن حرفين.').max(200),
  description: z.string().trim().max(1000).optional(),
  duration: z.string().trim().max(30).optional(),
  externalUrl: z.string().trim().max(2000).optional(),
});

function deriveFormat(
  type: 'file' | 'image' | 'video' | 'link',
  rawFormat?: string,
  storageKey?: string
): string {
  if (type === 'file') return 'PDF';
  if (type === 'link') return 'LINK';
  if (type === 'video') {
    const clean = (rawFormat || 'MP4').toUpperCase();
    return clean === 'LINK' || clean === 'MP4' || clean === 'VIDEO' ? clean : 'MP4';
  }
  const ext = storageKey?.split('.').pop()?.toUpperCase();
  if (ext === 'PNG' || ext === 'JPG' || ext === 'WEBP') return ext;
  const clean = (rawFormat || 'PNG').toUpperCase();
  return clean === 'PNG' || clean === 'JPG' || clean === 'WEBP' ? clean : 'PNG';
}

function formatDateLabel(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Fetches an owned course and all its materials (including archived) for the instructor.
 */
export async function getInstructorCourseDetail(
  instructorId: string,
  courseId: string
): Promise<InstructorCourseDetail> {
  await assertInstructorOwnsCourse(instructorId, courseId);

  const [course] = await instructorSql`
    SELECT
      c.id,
      c.code,
      c.title,
      c.english_title,
      c.description,
      c.department,
      c.semester,
      c.level,
      c.credit_hours,
      (
        SELECT count(DISTINCT sc.student_id)::int
        FROM public.academic_student_codes sc
        WHERE sc.course_id = c.id AND sc.status = 'active'
      ) AS enrolled_count,
      (
        SELECT count(*)::int
        FROM public.academic_exams e
        WHERE e.course_id = c.id
      ) AS exams_count,
      (
        SELECT count(*)::int
        FROM public.academic_exams e
        WHERE e.course_id = c.id AND e.status = 'published'
      ) AS published_exams_count
    FROM public.academic_courses c
    WHERE c.id = ${courseId}
    LIMIT 1
  `;

  if (!course) {
    throw new AppError('not_found', 'المقرر غير موجود.', 404);
  }

  const rows = await instructorSql`
    SELECT
      id,
      course_id,
      title,
      description,
      type,
      format,
      size_label,
      duration,
      date_label,
      storage_key,
      external_url,
      sort_order,
      is_archived,
      uploaded_at
    FROM public.academic_course_contents
    WHERE course_id = ${courseId}
    ORDER BY is_archived ASC, sort_order ASC, uploaded_at DESC, id ASC
  `;

  const contents: InstructorCourseContentItem[] = rows.map((r) => ({
    id: r.id,
    courseId: r.course_id,
    title: r.title,
    description: r.description || null,
    type: r.type as InstructorCourseContentItem['type'],
    format: r.format,
    sizeLabel: r.size_label || '',
    duration: r.duration || null,
    dateLabel: r.date_label || '',
    storageKey: r.storage_key || null,
    externalUrl: r.external_url || null,
    sortOrder: Number(r.sort_order) || 0,
    isArchived: Boolean(r.is_archived),
    uploadedAt: new Date(r.uploaded_at).toISOString(),
  }));

  return {
    id: course.id,
    code: course.code,
    title: course.title,
    englishTitle: course.english_title || null,
    description: course.description,
    department: course.department,
    semester: course.semester,
    level: Number(course.level) || 1,
    creditHours: Number(course.credit_hours) || 3,
    enrolledCount: Number(course.enrolled_count) || 0,
    materialsCount: contents.filter((c) => !c.isArchived).length,
    examsCount: Number(course.exams_count) || 0,
    publishedExamsCount: Number(course.published_exams_count) || 0,
    contents,
  };
}

/**
 * Publishes a new course material, notifies all active enrolled students ('lecture'),
 * and logs an audit entry.
 */
export async function createCourseMaterial(
  instructorId: string,
  rawInput: unknown
): Promise<{ contentId: string; notifiedStudentsCount: number }> {
  const parsed = CreateCourseMaterialSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      parsed.error.issues[0]?.message || 'بيانات المحتوى غير صالحة.',
      400
    );
  }

  const data = parsed.data;
  await assertInstructorOwnsCourse(instructorId, data.courseId);

  let finalStorageKey: string | null = null;
  let finalExternalUrl: string | null = null;

  if (data.type === 'file' || data.type === 'image') {
    if (!data.storageKey || !MATERIAL_KEY_REGEX.test(data.storageKey)) {
      throw new AppError('invalid_storage_key', 'مفتاح تخزين الملف غير صالح.', 400);
    }
    if (!data.storageKey.startsWith(`courses/${data.courseId}/`)) {
      throw new AppError('forbidden', 'مفتاح الملف لا يتبع هذا المقرر.', 403);
    }
    if (data.type === 'file' && !data.storageKey.toLowerCase().endsWith('.pdf')) {
      throw new AppError('invalid_file_type', 'ملفات المحاضرات يجب أن تكون بصيغة PDF فقط.', 400);
    }
    if (data.type === 'image' && !/\.(png|jpg|webp)$/i.test(data.storageKey)) {
      throw new AppError('invalid_image_type', 'الصور يجب أن تكون بصيغة PNG أو JPG أو WEBP.', 400);
    }
    finalStorageKey = data.storageKey;
  } else {
    if (!data.externalUrl || !isSafePublicHttpsUrl(data.externalUrl)) {
      throw new AppError(
        'invalid_external_url',
        'الرابط الخارجي غير صالح. يجب استخدام رابط HTTPS عام وآمن.',
        400
      );
    }
    finalExternalUrl = data.externalUrl.trim();
  }

  const contentId = `mat-${crypto.randomUUID().slice(0, 12)}`;
  const finalFormat = deriveFormat(data.type, data.format, finalStorageKey || undefined);
  const dateLabel = formatDateLabel(new Date());

  const result = await instructorSql.begin(async (tx) => {
    const [courseInfo] = await tx`
      SELECT code, title FROM public.academic_courses WHERE id = ${data.courseId} LIMIT 1
    `;
    const [maxRow] = await tx`
      SELECT COALESCE(MAX(sort_order), 0)::int AS max_order
      FROM public.academic_course_contents
      WHERE course_id = ${data.courseId}
    `;
    const nextOrder = (Number(maxRow?.max_order) || 0) + 1;

    await tx`
      INSERT INTO public.academic_course_contents (
        id, course_id, title, description, type, format, size_label, duration,
        date_label, storage_key, external_url, sort_order, is_archived
      ) VALUES (
        ${contentId},
        ${data.courseId},
        ${data.title},
        ${data.description || null},
        ${data.type},
        ${finalFormat},
        ${data.sizeLabel || (data.type === 'link' || data.type === 'video' ? '-' : '')},
        ${data.type === 'video' ? data.duration || null : null},
        ${dateLabel},
        ${finalStorageKey},
        ${finalExternalUrl},
        ${nextOrder},
        false
      )
    `;

    // Auto-notify all enrolled students in this course with type='lecture'
    const notifTitle = `محتوى جديد في ${courseInfo?.code || data.courseId}: ${data.title}`.slice(0, 200);
    const notifMessage = `تمت إضافة "${data.title}" إلى مقرر ${courseInfo?.title || data.courseId}.`.slice(0, 1000);

    const insertedNotifs = await tx`
      INSERT INTO public.academic_notifications (
        student_id, title, message, type, priority, action_url, action_label
      )
      SELECT
        sc.student_id,
        ${notifTitle},
        ${notifMessage},
        'lecture',
        'normal',
        ${'/courses/' + data.courseId},
        'عرض المحتوى'
      FROM public.academic_student_codes sc
      WHERE sc.course_id = ${data.courseId}
        AND sc.status = 'active'
      RETURNING id
    `;

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'MATERIAL_CREATED',
        ${tx.json({
          courseId: data.courseId,
          contentId,
          type: data.type,
          title: data.title,
          notifiedStudentsCount: insertedNotifs.length,
        })}
      )
    `;

    return { contentId, notifiedStudentsCount: insertedNotifs.length };
  });

  return result;
}

/**
 * Updates metadata (title, description, duration, or external URL) of a course material.
 */
export async function updateCourseMaterial(
  instructorId: string,
  rawInput: unknown
): Promise<void> {
  const parsed = UpdateCourseMaterialSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      parsed.error.issues[0]?.message || 'بيانات التعديل غير صالحة.',
      400
    );
  }

  const data = parsed.data;
  await assertInstructorOwnsCourse(instructorId, data.courseId);

  await instructorSql.begin(async (tx) => {
    const [existing] = await tx`
      SELECT id, type, description, duration, external_url
      FROM public.academic_course_contents
      WHERE id = ${data.contentId} AND course_id = ${data.courseId}
      LIMIT 1
    `;
    if (!existing) {
      throw new AppError('not_found', 'المحتوى غير موجود في هذا المقرر.', 404);
    }

    let updatedExternalUrl = existing.external_url as string | null;
    if (existing.type === 'video' || existing.type === 'link') {
      if (data.externalUrl !== undefined) {
        if (!isSafePublicHttpsUrl(data.externalUrl)) {
          throw new AppError(
            'invalid_external_url',
            'الرابط الخارجي غير صالح. يجب استخدام رابط HTTPS عام وآمن.',
            400
          );
        }
        updatedExternalUrl = data.externalUrl.trim();
      }
    }

    const updatedDescription =
      data.description !== undefined ? data.description || null : (existing.description as string | null);
    const updatedDuration =
      existing.type === 'video'
        ? data.duration !== undefined
          ? data.duration || null
          : (existing.duration as string | null)
        : null;

    await tx`
      UPDATE public.academic_course_contents
         SET title = ${data.title},
             description = ${updatedDescription},
             duration = ${updatedDuration},
             external_url = ${updatedExternalUrl}
       WHERE id = ${data.contentId}
         AND course_id = ${data.courseId}
    `;

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'MATERIAL_UPDATED',
        ${tx.json({ courseId: data.courseId, contentId: data.contentId, title: data.title })}
      )
    `;
  });
}

/**
 * Archives or unarchives a course material with audit logging.
 */
export async function setCourseMaterialArchived(
  instructorId: string,
  courseId: string,
  contentId: string,
  archived: boolean
): Promise<void> {
  await assertInstructorOwnsCourse(instructorId, courseId);

  await instructorSql.begin(async (tx) => {
    const [updated] = await tx`
      UPDATE public.academic_course_contents
         SET is_archived = ${archived}
       WHERE id = ${contentId}
         AND course_id = ${courseId}
       RETURNING id, title
    `;
    if (!updated) {
      throw new AppError('not_found', 'المحتوى غير موجود في هذا المقرر.', 404);
    }

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        ${archived ? 'MATERIAL_ARCHIVED' : 'MATERIAL_RESTORED'},
        ${tx.json({ courseId, contentId, title: updated.title })}
      )
    `;
  });
}

/**
 * Permanently deletes a course material with audit logging.
 */
export async function deleteCourseMaterial(
  instructorId: string,
  courseId: string,
  contentId: string
): Promise<void> {
  await assertInstructorOwnsCourse(instructorId, courseId);

  await instructorSql.begin(async (tx) => {
    const [deleted] = await tx`
      DELETE FROM public.academic_course_contents
       WHERE id = ${contentId}
         AND course_id = ${courseId}
       RETURNING id, title, type
    `;
    if (!deleted) {
      throw new AppError('not_found', 'المحتوى غير موجود في هذا المقرر.', 404);
    }

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'MATERIAL_DELETED',
        ${tx.json({ courseId, contentId, title: deleted.title, type: deleted.type })}
      )
    `;
  });
}

/**
 * Reorders materials within an owned course and logs the action.
 */
export async function reorderCourseMaterials(
  instructorId: string,
  courseId: string,
  orderedIds: string[]
): Promise<void> {
  await assertInstructorOwnsCourse(instructorId, courseId);

  if (!Array.isArray(orderedIds) || orderedIds.length === 0 || orderedIds.length > 200) {
    throw new AppError('validation_error', 'قائمة الترتيب غير صالحة.', 400);
  }

  await instructorSql.begin(async (tx) => {
    for (let i = 0; i < orderedIds.length; i++) {
      const id = String(orderedIds[i] || '').trim();
      if (!id) continue;
      await tx`
        UPDATE public.academic_course_contents
           SET sort_order = ${i + 1}
         WHERE id = ${id}
           AND course_id = ${courseId}
      `;
    }

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'MATERIAL_REORDERED',
        ${tx.json({ courseId, count: orderedIds.length })}
      )
    `;
  });
}
