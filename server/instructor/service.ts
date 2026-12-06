import 'server-only';
import type { Sql, TransactionSql } from 'postgres';
import { instructorSql } from '@/lib/db/instructor.server';
import { AppError } from '@/lib/errors';
import {
  InstructorCourseSummary,
  InstructorDashboardData,
  InstructorRecentSubmission,
} from '@/types/instructor';

type InstructorDbClient = Sql | TransactionSql;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Enforces strict per-course ownership for an authenticated instructor.
 * Accepts an optional transaction client (`tx`) to avoid pool self-deadlocks (DB-04).
 * Throws 403 AppError if the instructor does not own `courseId`.
 */
export async function assertInstructorOwnsCourse(
  instructorId: string,
  courseId: string,
  db: InstructorDbClient = instructorSql
): Promise<void> {
  if (!instructorId || !UUID_REGEX.test(instructorId) || !courseId || typeof courseId !== 'string') {
    throw new AppError('forbidden', 'غير مصرح لك بالوصول إلى هذا المقرر.', 403);
  }

  const cleanCourseId = courseId.trim();
  if (!cleanCourseId) {
    throw new AppError('forbidden', 'غير مصرح لك بالوصول إلى هذا المقرر.', 403);
  }

  const [ownership] = await db`
    SELECT ic.course_id
    FROM public.instructor_courses ic
    JOIN public.academic_accounts a ON a.id = ic.instructor_id
    WHERE ic.instructor_id = ${instructorId}
      AND ic.course_id = ${cleanCourseId}
      AND a.role = 'instructor'
      AND a.is_active = true
    LIMIT 1
  `;

  if (!ownership) {
    throw new AppError('forbidden', 'غير مصرح لك بالوصول إلى هذا المقرر أو تعديل محتواه.', 403);
  }
}

/**
 * Lists only courses assigned to the authenticated instructor.
 */
export async function listInstructorCourses(
  instructorId: string
): Promise<InstructorCourseSummary[]> {
  if (!UUID_REGEX.test(instructorId)) {
    return [];
  }

  const rows = await instructorSql`
    SELECT
      c.id,
      c.code,
      c.title,
      c.english_title,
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
        FROM public.academic_course_contents cc
        WHERE cc.course_id = c.id AND NOT cc.is_archived
      ) AS materials_count,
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
    FROM public.instructor_courses ic
    JOIN public.academic_courses c ON c.id = ic.course_id
    WHERE ic.instructor_id = ${instructorId}
    ORDER BY c.level ASC, c.code ASC
  `;

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
    englishTitle: r.english_title || null,
    department: r.department,
    semester: r.semester,
    level: Number(r.level) || 1,
    creditHours: Number(r.credit_hours) || 3,
    enrolledCount: Number(r.enrolled_count) || 0,
    materialsCount: Number(r.materials_count) || 0,
    examsCount: Number(r.exams_count) || 0,
    publishedExamsCount: Number(r.published_exams_count) || 0,
  }));
}

/**
 * Fetches KPI cards and recent submissions strictly scoped to the instructor's courses.
 */
export async function getInstructorDashboard(
  instructorId: string
): Promise<InstructorDashboardData> {
  if (!UUID_REGEX.test(instructorId)) {
    return {
      assignedCoursesCount: 0,
      totalEnrolledStudents: 0,
      activeOrUpcomingExamsCount: 0,
      totalSubmissionsCount: 0,
      courses: [],
      latestSubmissions: [],
    };
  }

  const [courses, [studentStats], [examStats], [subStats], recentRows] = await Promise.all([
    listInstructorCourses(instructorId),
    instructorSql`
      SELECT count(DISTINCT sc.student_id)::int AS count
      FROM public.academic_student_codes sc
      JOIN public.instructor_courses ic ON ic.course_id = sc.course_id
      WHERE ic.instructor_id = ${instructorId}
        AND sc.status = 'active'
    `,
    instructorSql`
      SELECT count(*)::int AS count
      FROM public.academic_exams e
      JOIN public.instructor_courses ic ON ic.course_id = e.course_id
      WHERE ic.instructor_id = ${instructorId}
        AND e.status = 'published'
        AND e.end_date >= now()
    `,
    instructorSql`
      SELECT count(*)::int AS count
      FROM public.academic_exam_submissions s
      JOIN public.academic_exams e ON e.id = s.exam_id
      JOIN public.instructor_courses ic ON ic.course_id = e.course_id
      WHERE ic.instructor_id = ${instructorId}
    `,
    instructorSql`
      SELECT
        s.id AS submission_id,
        e.id AS exam_id,
        e.title AS exam_title,
        c.id AS course_id,
        c.code AS course_code,
        COALESCE(p.full_name, 'طالب جامعي') AS student_name,
        COALESCE(p.student_code, '') AS student_code,
        s.score,
        s.total_marks,
        s.percentage,
        s.passed,
        s.submitted_at
      FROM public.academic_exam_submissions s
      JOIN public.academic_exams e ON e.id = s.exam_id
      JOIN public.academic_courses c ON c.id = e.course_id
      JOIN public.instructor_courses ic ON ic.course_id = c.id
      LEFT JOIN public.academic_profiles p ON p.id = s.student_id
      WHERE ic.instructor_id = ${instructorId}
      ORDER BY s.submitted_at DESC
      LIMIT 8
    `,
  ]);

  const latestSubmissions: InstructorRecentSubmission[] = recentRows.map((r) => ({
    submissionId: r.submission_id,
    examId: r.exam_id,
    examTitle: r.exam_title,
    courseId: r.course_id,
    courseCode: r.course_code,
    studentName: r.student_name,
    studentCode: r.student_code,
    score: Number(r.score) || 0,
    totalMarks: Number(r.total_marks) || 0,
    percentage: Number(r.percentage) || 0,
    passed: Boolean(r.passed),
    submittedAt: new Date(r.submitted_at).toISOString(),
  }));

  return {
    assignedCoursesCount: courses.length,
    totalEnrolledStudents: Number(studentStats?.count) || 0,
    activeOrUpcomingExamsCount: Number(examStats?.count) || 0,
    totalSubmissionsCount: Number(subStats?.count) || 0,
    courses,
    latestSubmissions,
  };
}
