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
      if (lower === 'x-forwarded-for') return '10.88.2.1';
      if (lower === 'user-agent') return 'VitestCoursesAgent';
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
import { POST as presignPost } from '@/app/api/doctor/uploads/presign/route';
import {
  createCourseMaterial,
  updateCourseMaterial,
  setCourseMaterialArchived,
  deleteCourseMaterial,
  reorderCourseMaterials,
  getInstructorCourseDetail,
} from '@/server/instructor/coursesService';
import { PDF_MAX_BYTES, IMAGE_MAX_BYTES } from '@/server/instructor/uploads';
import { getCourseById, resolveContentDownload } from '@/server/courses/service';
import { isSafePublicHttpsUrl } from '@/lib/safeUrl';
import { matchesNotificationTab } from '@/lib/notifications/tabs';

describe('Phase 2 — Instructor Course Content Manager, Secure Uploads & Auto-Notifications', () => {
  let clients: TestDbClients;
  let drBasmaId = '';
  let drFatimaId = '';
  let enrolledStudentId = '';
  let nonEnrolledStudentId = '';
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
    const [demoStudent] = await clients.ownerSql`
      SELECT id FROM public.academic_accounts WHERE national_id = ${DEMO_STUDENT.nationalId}
    `;
    const [otherStudent] = await clients.ownerSql`
      SELECT id FROM public.academic_accounts WHERE national_id = '30405120102513'
    `;

    drBasmaId = basma.id;
    drFatimaId = fatima.id;
    enrolledStudentId = demoStudent.id;
    nonEnrolledStudentId = otherStudent.id;
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Rejects disallowed MIME types, dangerous extensions, raw videos, and oversized uploads', async () => {
    mockCookies.clear();
    await loginAction({
      identifier: SEED_INSTRUCTORS[0].nationalId,
      password: seedPassword,
    });

    const invalidCases = [
      {
        label: 'executable (.exe)',
        body: {
          courseId: 'ai-302',
          filename: 'malware.exe',
          contentType: 'application/x-msdownload',
          sizeBytes: 1024,
        },
      },
      {
        label: 'html payload (.html)',
        body: {
          courseId: 'ai-302',
          filename: 'xss.html',
          contentType: 'text/html',
          sizeBytes: 1024,
        },
      },
      {
        label: 'svg payload (.svg)',
        body: {
          courseId: 'ai-302',
          filename: 'xss.svg',
          contentType: 'image/svg+xml',
          sizeBytes: 1024,
        },
      },
      {
        label: 'raw video upload (video/mp4)',
        body: {
          courseId: 'ai-302',
          filename: 'lecture.mp4',
          contentType: 'video/mp4',
          sizeBytes: 1024 * 1024,
        },
      },
      {
        label: 'oversized PDF (>25MB)',
        body: {
          courseId: 'ai-302',
          filename: 'huge.pdf',
          contentType: 'application/pdf',
          sizeBytes: PDF_MAX_BYTES + 1,
        },
      },
      {
        label: 'oversized PNG (>5MB)',
        body: {
          courseId: 'ai-302',
          filename: 'huge.png',
          contentType: 'image/png',
          sizeBytes: IMAGE_MAX_BYTES + 1,
        },
      },
    ];

    for (const testCase of invalidCases) {
      const req = new Request('http://localhost:3000/api/doctor/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testCase.body),
      });
      const res = await presignPost(req);
      expect(res.status, `Expected 400 for ${testCase.label}`).toBe(400);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
    }
  });

  it('2. Enforces course ownership & role isolation on presign endpoint', async () => {
    // Dr. Basma cannot presign for Dr. Fatima's course cs-303
    mockCookies.clear();
    await loginAction({
      identifier: SEED_INSTRUCTORS[0].nationalId,
      password: seedPassword,
    });

    const crossCourseReq = new Request('http://localhost:3000/api/doctor/uploads/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: 'cs-303',
        filename: 'slides.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1024 * 500,
      }),
    });
    const crossCourseRes = await presignPost(crossCourseReq);
    expect(crossCourseRes.status).toBe(403);

    // Valid presign on owned course ai-302 returns sanitized UUID key + private, no-store
    const validReq = new Request('http://localhost:3000/api/doctor/uploads/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: 'ai-302',
        filename: '../../evil path/lecture 05.pdf',
        contentType: 'application/pdf',
        sizeBytes: 2 * 1024 * 1024,
      }),
    });
    const validRes = await presignPost(validReq);
    expect(validRes.status).toBe(200);
    expect(validRes.headers.get('cache-control')).toBe('private, no-store');
    const data = await validRes.json();
    expect(data.mode).toBe('mock');
    expect(data.objectKey).toMatch(/^courses\/ai-302\/[0-9a-f-]{36}\.pdf$/);
    expect(data.expiresIn).toBe(60);

    // Student calling presign receives 403
    await clients.ownerSql`
      UPDATE public.academic_accounts SET must_change_password = false WHERE id = ${enrolledStudentId}
    `;
    try {
      await loginAction({
        identifier: DEMO_STUDENT.nationalId,
        password: seedPassword,
      });
      const studentReq = new Request('http://localhost:3000/api/doctor/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: 'ai-302',
          filename: 'lecture.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        }),
      });
      const studentRes = await presignPost(studentReq);
      expect(studentRes.status).toBe(403);
    } finally {
      await clients.ownerSql`
        UPDATE public.academic_accounts SET must_change_password = true WHERE id = ${enrolledStudentId}
      `;
    }
  });

  it('3. Blocks javascript: and SSRF URLs on external video & link materials', async () => {
    const unsafeUrls = [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://youtube.com/watch?v=123',
      'https://localhost/internal',
      'https://127.0.0.1:8080/admin',
      'https://169.254.169.254/latest/meta-data/',
      'https://10.0.0.5/secret',
      'https://192.168.1.1/router',
      'https://172.16.0.1/internal',
      'https://[::1]/loopback',
      'https://user:pass@example.com/video.mp4',
      '/api/internal/path',
    ];

    for (const badUrl of unsafeUrls) {
      expect(isSafePublicHttpsUrl(badUrl), `Expected false for ${badUrl}`).toBe(false);
      await expect(
        createCourseMaterial(drBasmaId, {
          courseId: 'ai-302',
          title: 'فيديو غير آمن',
          type: 'video',
          externalUrl: badUrl,
        })
      ).rejects.toMatchObject({ statusCode: 400 });
    }

    expect(isSafePublicHttpsUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
  });

  it('4. Full material CRUD, cross-instructor isolation, archive gating, audit_log, and auto-notifications', async () => {
    // Dr. Fatima cannot read or mutate Dr. Basma's course ai-302
    await expect(getInstructorCourseDetail(drFatimaId, 'ai-302')).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(
      createCourseMaterial(drFatimaId, {
        courseId: 'ai-302',
        title: 'محاولة غير مصرح بها',
        type: 'link',
        externalUrl: 'https://pytorch.org',
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Generate valid presigned key via presign API for Dr. Basma
    mockCookies.clear();
    await loginAction({
      identifier: SEED_INSTRUCTORS[0].nationalId,
      password: seedPassword,
    });
    const presignRes = await presignPost(
      new Request('http://localhost:3000/api/doctor/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: 'ai-302',
          filename: 'lecture-06.pdf',
          contentType: 'application/pdf',
          sizeBytes: 3 * 1024 * 1024,
        }),
      })
    );
    const { objectKey } = await presignRes.json();

    // Create PDF material on ai-302
    const created = await createCourseMaterial(drBasmaId, {
      courseId: 'ai-302',
      title: 'المحاضرة 06: نماذج المحولات (Transformers)',
      description: 'شرح آلية الانتباه الذاتي',
      type: 'file',
      sizeLabel: '3.0 MB',
      storageKey: objectKey,
    });

    expect(created.contentId).toBeTruthy();
    expect(created.notifiedStudentsCount).toBeGreaterThanOrEqual(1);

    // Verify auto-notification inserted for enrolledStudentId with type='lecture'
    const enrolledNotifs = await clients.ownerSql`
      SELECT id, title, type, action_url
      FROM public.academic_notifications
      WHERE student_id = ${enrolledStudentId}
        AND type = 'lecture'
        AND title LIKE '%المحاضرة 06%'
    `;
    expect(enrolledNotifs.length).toBe(1);
    expect(enrolledNotifs[0].action_url).toBe('/courses/ai-302');
    expect(matchesNotificationTab('lecture', 'lecture')).toBe(true);

    // Verify non-enrolled student did NOT receive the course notification
    const nonEnrolledNotifs = await clients.ownerSql`
      SELECT id FROM public.academic_notifications
      WHERE student_id = ${nonEnrolledStudentId}
        AND title LIKE '%المحاضرة 06%'
    `;
    expect(nonEnrolledNotifs.length).toBe(0);

    // Update material
    await updateCourseMaterial(drBasmaId, {
      courseId: 'ai-302',
      contentId: created.contentId,
      title: 'المحاضرة 06: المحولات المحدثة',
      description: 'تحديث الوصف',
    });

    // Reorder materials
    const detailAfterUpdate = await getInstructorCourseDetail(drBasmaId, 'ai-302');
    const updatedItem = detailAfterUpdate.contents.find((c) => c.id === created.contentId);
    expect(updatedItem?.title).toBe('المحاضرة 06: المحولات المحدثة');
    await reorderCourseMaterials(
      drBasmaId,
      'ai-302',
      detailAfterUpdate.contents.filter((c) => !c.isArchived).map((c) => c.id)
    );

    // Archive hides material from enrolled student & blocks download resolution
    await setCourseMaterialArchived(drBasmaId, 'ai-302', created.contentId, true);
    const studentDownloadArchived = await resolveContentDownload(created.contentId, enrolledStudentId);
    expect(studentDownloadArchived.status).toBe('forbidden');

    // Restore makes it visible again
    await setCourseMaterialArchived(drBasmaId, 'ai-302', created.contentId, false);
    const studentDownloadRestored = await resolveContentDownload(created.contentId, enrolledStudentId);
    expect(studentDownloadRestored.status).toBe('authorized');

    const studentCourseView = await getCourseById('ai-302', enrolledStudentId);
    expect(studentCourseView?.content.some((c) => c.id === created.contentId)).toBe(true);

    // Delete removes material permanently
    await deleteCourseMaterial(drBasmaId, 'ai-302', created.contentId);
    const detailAfterDelete = await getInstructorCourseDetail(drBasmaId, 'ai-302');
    expect(detailAfterDelete.contents.some((c) => c.id === created.contentId)).toBe(false);

    // Audit log recorded lifecycle actions
    const auditEntries = await clients.ownerSql`
      SELECT action FROM academic_private.audit_log
      WHERE actor = ${drBasmaId}
        AND action IN ('MATERIAL_CREATED', 'MATERIAL_UPDATED', 'MATERIAL_REORDERED', 'MATERIAL_ARCHIVED', 'MATERIAL_RESTORED', 'MATERIAL_DELETED')
    `;
    const actionsSet = new Set(auditEntries.map((r) => r.action));
    expect(actionsSet.has('MATERIAL_CREATED')).toBe(true);
    expect(actionsSet.has('MATERIAL_UPDATED')).toBe(true);
    expect(actionsSet.has('MATERIAL_ARCHIVED')).toBe(true);
    expect(actionsSet.has('MATERIAL_DELETED')).toBe(true);
  });
});
