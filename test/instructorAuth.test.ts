import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { setupTestDatabase, teardownTestDatabase, TestDbClients } from './setupTestDb';
import { seed } from '@/scripts/seed-data';
import { SEED_INSTRUCTORS } from '@/scripts/data/instructors';
import { DEMO_STUDENT } from '@/scripts/data/student';

const mockCookies = new Map<string, { value: string; options?: Record<string, unknown> }>();

vi.mock('next/headers', () => ({
  headers: async () => ({
    get: (name: string) => {
      const lower = name.toLowerCase();
      if (lower === 'x-forwarded-for') return '10.88.1.1';
      if (lower === 'user-agent') return 'VitestInstructorAgent';
      return null;
    },
  }),
  cookies: async () => ({
    get: (name: string) => mockCookies.get(name),
    set: (name: string, value: string, options?: Record<string, unknown>) =>
      mockCookies.set(name, { value, options }),
    delete: (name: string) => mockCookies.delete(name),
  }),
}));

import { loginAction, logoutAction } from '@/app/auth/actions';
import { GET as doctorDashboardGet } from '@/app/api/doctor/dashboard/route';
import {
  assertInstructorOwnsCourse,
  listInstructorCourses,
  getInstructorDashboard,
} from '@/server/instructor/service';
import { requireInstructor, requireStudent } from '@/server/auth/requireAuth';
import { proxy } from '@/proxy';
import {
  SESSION_COOKIE_NAME,
  ROLE_COOKIE_NAME,
} from '@/server/auth/cookies';
import { AppError } from '@/lib/errors';

describe('Phase 1 — Instructor Auth, Role Isolation & DB Least-Privilege Tests', () => {
  let clients: TestDbClients;
  let drBasmaId = '';
  let drFatimaId = '';
  let demoStudentId = '';
  const seedPassword = process.env.SEED_DEMO_PASSWORD || 'Student@2026';

  beforeAll(async () => {
    clients = await setupTestDatabase();
    process.env.SEED_DEMO_PASSWORD = seedPassword;
    await seed(clients.ownerUrl);

    const [basma] = await clients.ownerSql`
      SELECT id FROM public.academic_accounts WHERE national_id = ${SEED_INSTRUCTORS[0].nationalId}
    `;
    const [fatima] = await clients.ownerSql`
      SELECT id FROM public.academic_accounts WHERE national_id = ${SEED_INSTRUCTORS[1].nationalId}
    `;
    const [student] = await clients.ownerSql`
      SELECT id FROM public.academic_accounts WHERE national_id = ${DEMO_STUDENT.nationalId}
    `;

    drBasmaId = basma.id;
    drFatimaId = fatima.id;
    demoStudentId = student.id;
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Seeded instructors exist with role=instructor, profiles, and isolated course ownership', async () => {
    expect(drBasmaId).toBeTruthy();
    expect(drFatimaId).toBeTruthy();
    expect(demoStudentId).toBeTruthy();

    const basmaCourses = await listInstructorCourses(drBasmaId);
    expect(basmaCourses.map((c) => c.id)).toEqual(['ai-302']);

    const fatimaCourses = await listInstructorCourses(drFatimaId);
    expect(fatimaCourses.map((c) => c.id)).toEqual(['cs-303']);
  });

  it('2. Instructor logs in via unified loginAction and gets role="instructor"', async () => {
    mockCookies.clear();
    const res = await loginAction({
      identifier: SEED_INSTRUCTORS[0].nationalId,
      password: seedPassword,
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.role).toBe('instructor');
      expect(res.mustChangePassword).toBe(false);
    }
    expect(mockCookies.get(SESSION_COOKIE_NAME)?.value).toBeTruthy();
    expect(mockCookies.get(ROLE_COOKIE_NAME)?.value).toBe('instructor');

    // requireInstructor succeeds, requireStudent redirects to /doctor
    const instructor = await requireInstructor();
    expect(instructor.role).toBe('instructor');
    expect(instructor.accountId).toBe(drBasmaId);
    expect(instructor.instructorProfile.fullName).toBe('د/ بسمة حسن');

    await expect(requireStudent()).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it('3. Student hitting /api/doctor/* receives HTTP 403 and unauthenticated receives HTTP 401', async () => {
    // Unauthenticated
    mockCookies.clear();
    const unauthRes = await doctorDashboardGet();
    expect(unauthRes.status).toBe(401);

    // Login as student (set must_change_password=false temporarily for full student session test)
    await clients.ownerSql`
      UPDATE public.academic_accounts SET must_change_password = false WHERE id = ${demoStudentId}
    `;
    try {
      const loginRes = await loginAction({
        identifier: DEMO_STUDENT.nationalId,
        password: seedPassword,
      });
      expect(loginRes.success).toBe(true);
      if (loginRes.success) {
        expect(loginRes.role).toBe('student');
      }
      expect(mockCookies.get(ROLE_COOKIE_NAME)?.value).toBe('student');

      // Student calling /api/doctor/dashboard -> 403
      const forbiddenRes = await doctorDashboardGet();
      expect(forbiddenRes.status).toBe(403);

      // requireInstructor throws AppError 403 when throwOnForbidden=true and redirects when false
      await expect(
        requireInstructor({ throwOnUnauthorized: true, throwOnForbidden: true })
      ).rejects.toMatchObject({ statusCode: 403 });
      await expect(requireInstructor()).rejects.toThrow(/NEXT_REDIRECT/);

      await logoutAction();
    } finally {
      await clients.ownerSql`
        UPDATE public.academic_accounts SET must_change_password = true WHERE id = ${demoStudentId}
      `;
    }
  });

  it('4. Authenticated instructor accesses /api/doctor/dashboard and receives scoped KPIs', async () => {
    mockCookies.clear();
    const loginRes = await loginAction({
      identifier: SEED_INSTRUCTORS[0].nationalId,
      password: seedPassword,
    });
    expect(loginRes.success).toBe(true);

    const okRes = await doctorDashboardGet();
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.instructor.fullName).toBe('د/ بسمة حسن');
    expect(body.dashboard.assignedCoursesCount).toBe(1);
    expect(body.dashboard.courses.map((c: { id: string }) => c.id)).toEqual(['ai-302']);
    expect(body.dashboard.totalEnrolledStudents).toBeGreaterThanOrEqual(1);

    // Dashboard metrics for Dr. Fatima (cs-303) must not contain ai-302
    const fatimaDash = await getInstructorDashboard(drFatimaId);
    expect(fatimaDash.courses.map((c) => c.id)).toEqual(['cs-303']);
  });

  it('5. Cross-instructor course ownership isolation: Dr. Basma cannot access/mutate CS303', async () => {
    // Owned course passes
    await expect(assertInstructorOwnsCourse(drBasmaId, 'ai-302')).resolves.toBeUndefined();

    // Unowned course (owned by Dr. Fatima) throws 403 AppError
    let caught: unknown;
    try {
      await assertInstructorOwnsCourse(drBasmaId, 'cs-303');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).statusCode).toBe(403);

    // Student ID passed as instructorId also fails with 403
    await expect(assertInstructorOwnsCourse(demoStudentId, 'ai-302')).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('6. proxy.ts enforces cross-role route redirects cleanly', () => {
    // Unauthenticated hitting /doctor -> /login
    const unauthReq = new NextRequest('http://localhost:3000/doctor');
    const unauthRes = proxy(unauthReq);
    expect(unauthRes.status).toBe(307);
    expect(unauthRes.headers.get('location')).toContain('/login');

    // Student hitting /doctor/courses -> /
    const studentToDoctorReq = new NextRequest('http://localhost:3000/doctor/courses', {
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=dummy-token; ${ROLE_COOKIE_NAME}=student`,
      },
    });
    const studentToDoctorRes = proxy(studentToDoctorReq);
    expect(studentToDoctorRes.status).toBe(307);
    expect(new URL(studentToDoctorRes.headers.get('location')!).pathname).toBe('/');

    // Instructor hitting /courses, /exams, /codes -> /doctor
    for (const studentRoute of ['/courses', '/exams', '/codes']) {
      const instToStudentReq = new NextRequest(`http://localhost:3000${studentRoute}`, {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=dummy-token; ${ROLE_COOKIE_NAME}=instructor`,
        },
      });
      const instToStudentRes = proxy(instToStudentReq);
      expect(instToStudentRes.status).toBe(307);
      expect(new URL(instToStudentRes.headers.get('location')!).pathname).toBe('/doctor');
    }
  });

  it('7. Database least-privilege: academic_app blocked from exam_keys; academic_instructor blocked from student accounts/passwords', async () => {
    // academic_app STILL blocked from exam_keys
    await expect(
      clients.appSql`SELECT * FROM academic_private.exam_keys LIMIT 1`
    ).rejects.toThrow(/permission denied/i);

    // academic_instructor CANNOT read password_hash
    await expect(
      clients.instructorSql`SELECT password_hash FROM public.academic_accounts LIMIT 1`
    ).rejects.toThrow(/permission denied/i);

    // academic_instructor CANNOT update or delete student accounts
    await expect(
      clients.instructorSql`DELETE FROM public.academic_accounts WHERE id = ${demoStudentId}`
    ).rejects.toThrow(/permission denied/i);

    await expect(
      clients.instructorSql`UPDATE public.academic_accounts SET password_hash = 'x' WHERE id = ${demoStudentId}`
    ).rejects.toThrow(/permission denied/i);

    // academic_instructor CANNOT modify student profiles
    await expect(
      clients.instructorSql`UPDATE public.academic_profiles SET full_name = 'x' WHERE id = ${demoStudentId}`
    ).rejects.toThrow(/permission denied/i);
  });
});
