import 'server-only';
import { redirect } from 'next/navigation';
import { getSessionCookie } from './cookies';
import { validateSession, AuthenticatedStudent } from './session';
import { AppError } from '@/lib/errors';
import { InstructorProfile } from '@/types/instructor';
import { assertInstructorOwnsCourse } from '@/server/instructor/service';

export { assertInstructorOwnsCourse };

export interface RequireAuthOptions {
  allowMustChangePassword?: boolean;
}

export interface RequireInstructorOptions extends RequireAuthOptions {
  throwOnUnauthorized?: boolean;
  throwOnForbidden?: boolean;
}

export type AuthenticatedInstructor = AuthenticatedStudent & {
  role: 'instructor';
  instructorProfile: InstructorProfile;
};

/**
 * Enforces session authentication for Server Actions and Server Components.
 * Redirects or throws if unauthenticated or account is locked/inactive.
 */
export async function requireAuth(options: RequireAuthOptions = {}): Promise<AuthenticatedStudent> {
  const token = await getSessionCookie();

  // No cookie present -> user is unauthenticated
  if (!token) {
    redirect('/login');
  }

  const account = await validateSession(token);

  // Cookie is present but maps to an invalid, expired, or revoked session -> clear cookie to prevent loops
  if (!account) {
    redirect('/auth/clear');
  }

  // Account requires forced password change
  if (account.mustChangePassword && !options.allowMustChangePassword) {
    redirect('/account/change-password');
  }

  return account;
}

/**
 * Enforces student-only access on student portal routes, redirecting instructors to `/doctor`.
 */
export async function requireStudent(options: RequireAuthOptions = {}): Promise<AuthenticatedStudent> {
  const account = await requireAuth(options);
  if (account.role === 'instructor') {
    redirect('/doctor');
  }
  return account;
}

/**
 * Enforces instructor-only access (`role === 'instructor'`).
 * - In Server Components (`throwOnForbidden` false): redirects students to `/`.
 * - In API routes / Server Actions (`throwOnForbidden` true): throws 401/403 `AppError`.
 */
export async function requireInstructor(
  options: RequireInstructorOptions = {}
): Promise<AuthenticatedInstructor> {
  let account: AuthenticatedStudent;

  if (options.throwOnUnauthorized) {
    const token = await getSessionCookie();
    if (!token) {
      throw new AppError('unauthorized', 'يرجى تسجيل الدخول للمتابعة.', 401);
    }
    const validated = await validateSession(token);
    if (!validated) {
      throw new AppError('unauthorized', 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً.', 401);
    }
    if (validated.mustChangePassword && !options.allowMustChangePassword) {
      throw new AppError('must_change_password', 'يجب تحديث كلمة المرور أولاً.', 403);
    }
    account = validated;
  } else {
    account = await requireAuth(options);
  }

  if (account.role !== 'instructor') {
    if (options.throwOnForbidden) {
      throw new AppError('forbidden', 'غير مصرح: هذه الصفحة مخصصة لأعضاء هيئة التدريس فقط.', 403);
    }
    redirect('/');
  }

  const instructorProfile: InstructorProfile = account.instructorProfile ?? {
    id: account.accountId,
    fullName: account.profile.fullName || 'عضو هيئة التدريس',
    title: 'عضو هيئة التدريس',
    email: account.profile.email || '',
    department: account.profile.department || 'الذكاء الاصطناعي',
    faculty: 'كلية الذكاء الاصطناعي',
    avatarUrl: account.profile.avatarUrl,
    assignedCoursesCount: 0,
  };

  return {
    ...account,
    role: 'instructor',
    instructorProfile,
  };
}

/**
 * Convenience guard for `/api/doctor/*` route handlers and instructor Server Actions.
 */
export async function requireInstructorApi(): Promise<AuthenticatedInstructor> {
  return requireInstructor({ throwOnUnauthorized: true, throwOnForbidden: true });
}

/**
 * Safe auth check that does not throw or redirect (for public / conditionally authenticated views).
 */
export async function getOptionalAuth(): Promise<AuthenticatedStudent | null> {
  const token = await getSessionCookie();
  if (!token) return null;
  return validateSession(token);
}
