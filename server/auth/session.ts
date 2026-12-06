import 'server-only';
import crypto from 'node:crypto';
import { cache } from 'react';
import type postgres from 'postgres';
import { maskIdentifier } from '@/lib/security/normalizeIdentifier';
import { appSql } from '@/lib/db/app.server';
import { StudentProfile } from '@/types/student';
import { InstructorProfile } from '@/types/instructor';

export type DbClient = postgres.Sql | postgres.TransactionSql;
export type AccountRole = 'student' | 'instructor';

export interface AuthenticatedStudent {
  accountId: string;
  nationalId: string;
  role: AccountRole;
  mustChangePassword: boolean;
  profile: {
    fullName: string;
    email: string;
    studentCode: string;
    department: string;
    level: string;
    currentGpa: number | null;
    maxGpa: number;
    avatarUrl: string | null;
  };
  studentProfile: StudentProfile;
  instructorProfile: InstructorProfile | null;
}

export type AuthenticatedUser = AuthenticatedStudent;

/**
 * Creates a cryptographically secure opaque session (256-bit random).
 * Stores only the SHA-256 hash in the database.
 */
export async function createSession(
  accountId: string,
  meta?: { ip?: string | null; userAgent?: string | null },
  tx: DbClient = appSql
): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest();

  // Validate and sanitize IP for PostgreSQL INET type
  let sanitizedIp: string | null = null;
  if (meta?.ip) {
    const rawIp = meta.ip.trim();
    // Only pass valid IPv4 / IPv6 to avoid postgres INET parse error
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(rawIp) || /^[0-9a-fA-F:]+$/.test(rawIp)) {
      sanitizedIp = rawIp;
    }
  }

  await tx`
    INSERT INTO public.academic_sessions (
      account_id,
      token_hash,
      idle_expires_at,
      absolute_expires_at,
      ip,
      user_agent
    ) VALUES (
      ${accountId},
      ${tokenHash},
      now() + interval '30 minutes',
      now() + interval '12 hours',
      ${sanitizedIp},
      ${meta?.userAgent ? meta.userAgent.slice(0, 500) : null}
    )
  `;

  return token;
}

/**
 * Validates a raw session token against the database with React per-request memoization.
 * Sliding window: extends idle_expires_at by 30 minutes when > 60 seconds have elapsed.
 */
export const validateSession = cache(async (rawToken: string): Promise<AuthenticatedStudent | null> => {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 32) {
    return null;
  }

  const tokenHash = crypto.createHash('sha256').update(rawToken).digest();

  const [row] = await appSql`
    SELECT 
      s.id AS session_id,
      s.account_id,
      s.last_seen_at,
      a.national_id,
      a.role,
      a.must_change_password,
      a.is_active,
      a.locked_until,
      p.full_name,
      p.email,
      p.student_code,
      p.department,
      p.level,
      p.faculty,
      p.level_number,
      p.registered_hours,
      p.academic_year,
      p.semester,
      p.current_gpa,
      p.max_gpa,
      p.avatar_url,
      ip.full_name AS instructor_full_name,
      ip.title AS instructor_title,
      ip.email AS instructor_email,
      ip.department AS instructor_department,
      ip.faculty AS instructor_faculty,
      ip.avatar_url AS instructor_avatar_url,
      (SELECT count(*)::int FROM public.academic_student_codes sc WHERE sc.student_id = p.id AND sc.status = 'active') AS courses_count,
      (SELECT count(*)::int FROM public.instructor_courses ic WHERE ic.instructor_id = s.account_id) AS assigned_courses_count
    FROM public.academic_sessions s
    JOIN public.academic_accounts a ON a.id = s.account_id
    LEFT JOIN public.academic_profiles p ON p.id = s.account_id
    LEFT JOIN public.academic_instructor_profiles ip ON ip.id = s.account_id
    WHERE s.token_hash = ${tokenHash}
      AND s.revoked_at IS NULL
      AND s.absolute_expires_at > now()
      AND s.idle_expires_at > now()
      AND a.is_active = true
      AND (a.locked_until IS NULL OR a.locked_until < now())
  `;

  if (!row) {
    return null;
  }

  // Sliding idle window update: non-blocking write to DB if > 60 seconds elapsed since last seen update
  const lastSeenMs = row.last_seen_at ? new Date(row.last_seen_at).getTime() : 0;
  if (Date.now() - lastSeenMs > 60 * 1000) {
    void appSql`
      UPDATE public.academic_sessions
         SET last_seen_at = now(),
             idle_expires_at = LEAST(now() + interval '30 minutes', absolute_expires_at)
       WHERE id = ${row.session_id}
    `.catch(() => {});
  }

  const gpa = row.current_gpa !== null && row.current_gpa !== undefined && row.current_gpa !== ''
    ? Number(row.current_gpa)
    : null;

  let gpaRating = 'قيد الرصد';
  if (gpa !== null) {
    if (gpa < 2.0) gpaRating = 'مقبول';
    else if (gpa < 3.0) gpaRating = 'جيد';
    else if (gpa < 3.5) gpaRating = 'جيد جداً';
    else gpaRating = 'امتياز مع مرتبة الشرف';
  }

  const role: AccountRole = row.role === 'instructor' ? 'instructor' : 'student';

  const instructorProfile: InstructorProfile | null =
    role === 'instructor'
      ? {
          id: row.account_id,
          fullName: row.instructor_full_name || 'عضو هيئة التدريس',
          title: row.instructor_title || 'عضو هيئة التدريس',
          email: row.instructor_email || '',
          department: row.instructor_department || 'الذكاء الاصطناعي',
          faculty: row.instructor_faculty || 'كلية الذكاء الاصطناعي',
          avatarUrl: row.instructor_avatar_url || null,
          assignedCoursesCount: Number(row.assigned_courses_count) || 0,
        }
      : null;

  const studentProfile: StudentProfile = {
    id: row.account_id,
    fullName: row.full_name || row.instructor_full_name || 'طالب أكاديمي',
    academicId: row.student_code || maskIdentifier(row.national_id),
    department: row.department || row.instructor_department || 'الذكاء الاصطناعي',
    faculty: row.faculty || row.instructor_faculty || 'كلية الذكاء الاصطناعي',
    level: row.level || 'المستوى الأول',
    levelNumber: row.level_number || 1,
    gpa,
    maxGpa: Number(row.max_gpa) || 4.0,
    gpaRating,
    registeredHours: row.registered_hours || 0,
    coursesCount: Number(row.courses_count) || 0,
    academicYear: row.academic_year || '2026/2027',
    semester: row.semester || 'الفصل الدراسي الأول',
    status: 'منتظم',
    avatarUrl: row.avatar_url || row.instructor_avatar_url || null,
  };

  return {
    accountId: row.account_id,
    nationalId: row.national_id,
    role,
    mustChangePassword: Boolean(row.must_change_password),
    profile: {
      fullName: row.full_name || row.instructor_full_name || 'طالب جامعي',
      email: row.email || row.instructor_email || '',
      studentCode: row.student_code || '',
      department: row.department || row.instructor_department || '',
      level: row.level || 'المستوى الأول',
      currentGpa: gpa,
      maxGpa: Number(row.max_gpa) || 4.0,
      avatarUrl: row.avatar_url || row.instructor_avatar_url || null,
    },
    studentProfile,
    instructorProfile,
  };
});

/**
 * Revokes an individual session upon logout.
 */
export async function revokeSession(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest();
  await appSql`
    UPDATE public.academic_sessions
       SET revoked_at = now()
     WHERE token_hash = ${tokenHash}
  `;
}

/**
 * Revokes active sessions for an account (e.g. upon password change).
 * If exceptToken is provided, leaves that token active.
 */
export async function revokeAllAccountSessions(
  accountId: string,
  exceptToken?: string,
  tx: DbClient = appSql
): Promise<void> {
  const exceptHash = exceptToken ? crypto.createHash('sha256').update(exceptToken).digest() : null;

  if (exceptHash) {
    await tx`
      UPDATE public.academic_sessions
         SET revoked_at = now()
       WHERE account_id = ${accountId}
         AND token_hash != ${exceptHash}
         AND revoked_at IS NULL
    `;
  } else {
    await tx`
      UPDATE public.academic_sessions
         SET revoked_at = now()
       WHERE account_id = ${accountId}
         AND revoked_at IS NULL
    `;
  }
}
