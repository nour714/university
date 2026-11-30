import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { setupTestDatabase, teardownTestDatabase, TestDbClients } from './setupTestDb';
import { seed } from '@/scripts/seed-data';
import { SEED_INSTRUCTORS } from '@/scripts/data/instructors';
import { DEMO_STUDENT } from '@/scripts/data/student';

const mockCookies = new Map<string, { value: string; options?: Record<string, unknown> }>();

vi.mock('next/headers', () => ({
  headers: async () => ({
    get: (name: string) => {
      const lower = name.toLowerCase();
      if (lower === 'x-forwarded-for') return '10.88.5.1';
      if (lower === 'user-agent') return 'VitestPhase5Agent';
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

import { loginAction } from '@/app/auth/actions';
import { GET as exportCodesCsvGet } from '@/app/api/doctor/codes/export/route';
import {
  listInstructorEnrolledStudents,
  listInstructorCourseCodes,
  generateCourseCodesBatch,
  revokeUnusedCourseCode,
} from '@/server/instructor/studentsService';
import { sendCourseAnnouncement } from '@/server/instructor/announcementsService';
import { redeemCodeForStudent } from '@/server/codes/service';

describe('Phase 5 — Student Roster, Batch Course Codes & Rate-Limited Announcements', () => {
  let clients: TestDbClients;
  let drBasmaId = '';
  let drFatimaId = '';
  let enrolledStudentId = '';
  let unEnrolledStudentId = '';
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
    const [s1] = await clients.ownerSql`
      SELECT id FROM public.academic_accounts WHERE national_id = ${DEMO_STUDENT.nationalId}
    `;
    const [s2] = await clients.ownerSql`
      SELECT id FROM public.academic_accounts WHERE national_id = '30405120102513'
    `;

    drBasmaId = basma.id;
    drFatimaId = fatima.id;
    enrolledStudentId = s1.id;
    unEnrolledStudentId = s2.id;
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Lists read-only enrolled students scoped to owned courses', async () => {
    const basmaStudents = await listInstructorEnrolledStudents(drBasmaId, 'ai-302');
    expect(basmaStudents.length).toBeGreaterThanOrEqual(1);
    expect(basmaStudents.every((s) => s.courseId === 'ai-302')).toBe(true);

    // Cross-instructor 403
    await expect(listInstructorEnrolledStudents(drFatimaId, 'ai-302')).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('2. Generates HMAC-SHA256 course codes, redeems via student service, tracks & revokes unused codes, and exports UTF-8 BOM CSV', async () => {
    // Reject > 100 codes or unowned course
    await expect(
      generateCourseCodesBatch(drBasmaId, { courseId: 'ai-302', count: 101 })
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      generateCourseCodesBatch(drFatimaId, { courseId: 'ai-302', count: 2 })
    ).rejects.toMatchObject({ statusCode: 403 });

    const { codes } = await generateCourseCodesBatch(drBasmaId, {
      courseId: 'ai-302',
      count: 2,
    });
    expect(codes).toHaveLength(2);
    expect(codes[0].code).toMatch(/^AI302-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Redeem code #1 for unEnrolledStudentId
    const redeemRes = await redeemCodeForStudent(unEnrolledStudentId, codes[0].code);
    expect(redeemRes.success).toBe(true);

    // Tracking table shows code #1 redeemed & code #2 available
    const tracking = await listInstructorCourseCodes(drBasmaId, 'ai-302');
    const c1 = tracking.find((c) => c.id === codes[0].id);
    const c2 = tracking.find((c) => c.id === codes[1].id);
    expect(c1?.isRedeemed).toBe(true);
    expect(c1?.redeemedByCode).toBe('20230815');
    expect(c2?.isRedeemed).toBe(false);

    // Redeemed code cannot be revoked (409), unused code CAN be revoked
    await expect(revokeUnusedCourseCode(drBasmaId, 'ai-302', codes[0].id)).rejects.toMatchObject({
      statusCode: 409,
    });
    await revokeUnusedCourseCode(drBasmaId, 'ai-302', codes[1].id);

    // CSV export endpoint returns UTF-8 BOM + private, no-store
    mockCookies.clear();
    await loginAction({
      identifier: SEED_INSTRUCTORS[0].nationalId,
      password: seedPassword,
    });

    const csvRes = await exportCodesCsvGet(
      new Request('http://localhost:3000/api/doctor/codes/export?courseId=ai-302')
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv; charset=utf-8');
    expect(csvRes.headers.get('cache-control')).toBe('private, no-store');
    const bytes = new Uint8Array(await csvRes.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('3. Sends course announcements and enforces 5/hour/course sliding-window rate limit', async () => {
    for (let i = 1; i <= 5; i++) {
      const res = await sendCourseAnnouncement(drBasmaId, {
        courseId: 'ai-302',
        title: `إعلان هام رقم ${i}`,
        body: `تفاصيل الإعلان الأكاديمي رقم ${i} لطلاب المقرر.`,
      });
      expect(res.notifiedStudentsCount).toBeGreaterThanOrEqual(1);
    }

    // 6th announcement within the same hour must be rate-limited (429)
    await expect(
      sendCourseAnnouncement(drBasmaId, {
        courseId: 'ai-302',
        title: 'إعلان سادس متجاوز للحد',
        body: 'يجب رفض هذا الإعلان بواسطة محدد المعدل.',
      })
    ).rejects.toMatchObject({ statusCode: 429 });

    const notifs = await clients.ownerSql`
      SELECT type, title FROM public.academic_notifications
      WHERE student_id = ${enrolledStudentId}
        AND type = 'announcement'
        AND title LIKE '%إعلان هام رقم 1%'
    `;
    expect(notifs.length).toBe(1);
  });
});
