import 'server-only';
import crypto from 'node:crypto';
import { z } from 'zod';
import { instructorSql } from '@/lib/db/instructor.server';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { computeCodeHash, maskCode, normalizeCode } from '@/lib/security/codeHash';
import { assertInstructorOwnsCourse } from '@/server/instructor/service';
import {
  GeneratedCourseCodeItem,
  InstructorCourseCodeTrackingRow,
  InstructorEnrolledStudentRow,
} from '@/types/instructor';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GenerateCodesBatchSchema = z.object({
  courseId: z
    .string()
    .trim()
    .min(1, 'يجب اختيار المقرر.')
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/, 'معرف المقرر غير صالح.'),
  count: z.coerce
    .number()
    .int('عدد الأكواد يجب أن يكون عدداً صحيحاً.')
    .min(1, 'الحد الأدنى 1 كود.')
    .max(100, 'الحد الأقصى للدفعة الواحدة 100 كود.'),
  semester: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .optional()
    .default('الفصل الدراسي الأول 2026/2027'),
});

function randomSegment(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

/**
 * Lists read-only enrolled students across courses owned by the authenticated instructor.
 */
export async function listInstructorEnrolledStudents(
  instructorId: string,
  courseIdFilter?: string
): Promise<InstructorEnrolledStudentRow[]> {
  if (courseIdFilter) {
    await assertInstructorOwnsCourse(instructorId, courseIdFilter);
  }

  const rows = courseIdFilter
    ? await instructorSql`
        SELECT
          sc.id AS enrollment_id,
          COALESCE(p.student_code, a.national_id) AS student_code,
          COALESCE(p.full_name, 'طالب جامعي') AS full_name,
          COALESCE(p.email, '') AS email,
          COALESCE(p.department, '') AS department,
          COALESCE(p.level, '') AS level,
          c.id AS course_id,
          c.code AS course_code,
          c.title AS course_title,
          sc.created_at,
          sc.status
        FROM public.academic_student_codes sc
        JOIN public.academic_courses c ON c.id = sc.course_id
        JOIN public.instructor_courses ic ON ic.course_id = c.id
        JOIN public.academic_accounts a ON a.id = sc.student_id
        LEFT JOIN public.academic_profiles p ON p.id = sc.student_id
        WHERE ic.instructor_id = ${instructorId}
          AND c.id = ${courseIdFilter}
        ORDER BY sc.created_at DESC
      `
    : await instructorSql`
        SELECT
          sc.id AS enrollment_id,
          COALESCE(p.student_code, a.national_id) AS student_code,
          COALESCE(p.full_name, 'طالب جامعي') AS full_name,
          COALESCE(p.email, '') AS email,
          COALESCE(p.department, '') AS department,
          COALESCE(p.level, '') AS level,
          c.id AS course_id,
          c.code AS course_code,
          c.title AS course_title,
          sc.created_at,
          sc.status
        FROM public.academic_student_codes sc
        JOIN public.academic_courses c ON c.id = sc.course_id
        JOIN public.instructor_courses ic ON ic.course_id = c.id
        JOIN public.academic_accounts a ON a.id = sc.student_id
        LEFT JOIN public.academic_profiles p ON p.id = sc.student_id
        WHERE ic.instructor_id = ${instructorId}
        ORDER BY sc.created_at DESC
      `;

  return rows.map((r) => ({
    enrollmentId: r.enrollment_id,
    studentCode: r.student_code,
    fullName: r.full_name,
    email: r.email,
    department: r.department,
    level: r.level,
    courseId: r.course_id,
    courseCode: r.course_code,
    courseTitle: r.course_title,
    activatedAt: new Date(r.created_at).toISOString(),
    status: (r.status === 'expired' ? 'expired' : 'active') as 'active' | 'expired',
  }));
}

/**
 * Lists redeemable course access codes scoped to the instructor's owned courses.
 */
export async function listInstructorCourseCodes(
  instructorId: string,
  courseIdFilter?: string
): Promise<InstructorCourseCodeTrackingRow[]> {
  if (courseIdFilter) {
    await assertInstructorOwnsCourse(instructorId, courseIdFilter);
  }

  const rows = courseIdFilter
    ? await instructorSql`
        SELECT
          rc.id,
          rc.course_id,
          c.code AS course_code,
          rc.masked_code,
          rc.receipt_number,
          rc.semester,
          rc.is_redeemed,
          p.full_name AS redeemed_by_name,
          p.student_code AS redeemed_by_code,
          rc.redeemed_at,
          rc.created_at
        FROM academic_private.redeemable_codes rc
        JOIN public.academic_courses c ON c.id = rc.course_id
        JOIN public.instructor_courses ic ON ic.course_id = c.id
        LEFT JOIN public.academic_profiles p ON p.id = rc.redeemed_by
        WHERE ic.instructor_id = ${instructorId}
          AND rc.is_bundle = false
          AND rc.course_id = ${courseIdFilter}
        ORDER BY rc.created_at DESC
        LIMIT 300
      `
    : await instructorSql`
        SELECT
          rc.id,
          rc.course_id,
          c.code AS course_code,
          rc.masked_code,
          rc.receipt_number,
          rc.semester,
          rc.is_redeemed,
          p.full_name AS redeemed_by_name,
          p.student_code AS redeemed_by_code,
          rc.redeemed_at,
          rc.created_at
        FROM academic_private.redeemable_codes rc
        JOIN public.academic_courses c ON c.id = rc.course_id
        JOIN public.instructor_courses ic ON ic.course_id = c.id
        LEFT JOIN public.academic_profiles p ON p.id = rc.redeemed_by
        WHERE ic.instructor_id = ${instructorId}
          AND rc.is_bundle = false
        ORDER BY rc.created_at DESC
        LIMIT 300
      `;

  return rows.map((r) => ({
    id: r.id,
    courseId: r.course_id,
    courseCode: r.course_code,
    maskedCode: r.masked_code,
    receiptNumber: r.receipt_number,
    semester: r.semester,
    isRedeemed: Boolean(r.is_redeemed),
    redeemedByName: r.redeemed_by_name || null,
    redeemedByCode: r.redeemed_by_code || null,
    redeemedAt: r.redeemed_at ? new Date(r.redeemed_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/**
 * Generates a batch of course access codes (1-100) hashed with HMAC-SHA256 + CODE_PEPPER.
 * Plaintext codes are returned ONCE in the response and never persisted in plaintext.
 */
export async function generateCourseCodesBatch(
  instructorId: string,
  rawInput: unknown
): Promise<{ codes: GeneratedCourseCodeItem[] }> {
  const parsed = GenerateCodesBatchSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      parsed.error.issues[0]?.message || 'بيانات إنشاء الأكواد غير صالحة.',
      400
    );
  }

  const { courseId, count, semester } = parsed.data;
  await assertInstructorOwnsCourse(instructorId, courseId);

  const pepper = env.CODE_PEPPER;

  return await instructorSql.begin(async (tx) => {
    const [course] = await tx`
      SELECT id, code, level FROM public.academic_courses WHERE id = ${courseId} LIMIT 1
    `;
    if (!course) {
      throw new AppError('not_found', 'المقرر غير موجود.', 404);
    }

    const prefix = String(course.code || 'CRS')
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6);

    const prepared = Array.from({ length: count }, () => {
      const plaintext = `${prefix}-${randomSegment(4)}-${randomSegment(4)}`;
      const normalized = normalizeCode(plaintext);
      const codeHash = computeCodeHash(normalized, pepper);
      const masked = maskCode(normalized);
      const receipt = `INS-${prefix}-${randomSegment(6)}`;
      return {
        plaintext,
        masked,
        receipt,
        row: {
          code_hash: codeHash,
          masked_code: masked,
          course_id: courseId,
          receipt_number: receipt,
          semester,
          is_redeemed: false,
          is_bundle: false,
          target_level: Number(course.level) || 3,
        },
      };
    });

    const insertedRows = await tx`
      INSERT INTO academic_private.redeemable_codes ${tx(
        prepared.map((p) => p.row),
        'code_hash',
        'masked_code',
        'course_id',
        'receipt_number',
        'semester',
        'is_redeemed',
        'is_bundle',
        'target_level'
      )}
      RETURNING id
    `;

    const generated: GeneratedCourseCodeItem[] = prepared.map((p, idx) => ({
      id: insertedRows[idx].id,
      code: p.plaintext,
      maskedCode: p.masked,
      receiptNumber: p.receipt,
      courseCode: course.code,
    }));

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'COURSE_CODES_GENERATED',
        ${tx.json({ courseId, count, semester })}
      )
    `;

    return { codes: generated };
  });
}

/**
 * Revokes an unredeemed course access code owned by the instructor.
 */
export async function revokeUnusedCourseCode(
  instructorId: string,
  courseId: string,
  codeId: string
): Promise<void> {
  if (!UUID_REGEX.test(codeId)) {
    throw new AppError('validation_error', 'معرف الكود غير صالح.', 400);
  }

  await assertInstructorOwnsCourse(instructorId, courseId);

  await instructorSql.begin(async (tx) => {
    const [deleted] = await tx`
      DELETE FROM academic_private.redeemable_codes
      WHERE id = ${codeId}
        AND course_id = ${courseId}
        AND is_redeemed = false
        AND is_bundle = false
      RETURNING id, masked_code
    `;

    if (!deleted) {
      throw new AppError(
        'cannot_revoke',
        'تعذر إلغاء الكود: إما أنه مُفعَّل بالفعل أو غير موجود في هذا المقرر.',
        409
      );
    }

    await tx`
      INSERT INTO academic_private.audit_log (actor, action, details)
      VALUES (
        ${instructorId},
        'COURSE_CODE_REVOKED',
        ${tx.json({ courseId, codeId, maskedCode: deleted.masked_code })}
      )
    `;
  });
}
