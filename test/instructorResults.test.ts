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
      if (lower === 'x-forwarded-for') return '10.88.4.1';
      if (lower === 'user-agent') return 'VitestResultsAgent';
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
import { GET as exportExamCsvGet } from '@/app/api/doctor/exams/[id]/export/route';
import { createInstructorExam } from '@/server/instructor/examsService';
import {
  getInstructorExamResults,
  getInstructorStudentAttempt,
  grantStudentExamRetake,
} from '@/server/instructor/resultsService';
import { sanitizeCsvCell } from '@/lib/instructor/csvExport';
import { startOrResumeExamSession } from '@/server/exams/service';
import { submitAndGradeExam } from '@/server/exams/submit';

describe('Phase 4 — Exam Analytics, Attempt Review, Audited Retake & Safe CSV Export', () => {
  let clients: TestDbClients;
  let drBasmaId = '';
  let drFatimaId = '';
  let student1Id = '';
  let student2Id = '';
  let examId = '';
  let q1Id = '';
  let q2Id = '';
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
    student1Id = s1.id;
    student2Id = s2.id;

    // Enroll student2 into ai-302 and give them an injection-testing name for CSV verification
    await clients.ownerSql`
      INSERT INTO public.academic_student_codes (
        student_id, course_id, code, receipt_number, semester, status
      ) VALUES (
        ${student2Id}, 'ai-302', 'CODE-AI302-RESULTS-TEST', 'REC-RES-02', 'الفصل الدراسي الأول', 'active'
      ) ON CONFLICT (student_id, course_id) DO NOTHING
    `;
    await clients.ownerSql`
      UPDATE public.academic_profiles
         SET full_name = '=CMD("calc")'
       WHERE id = ${student2Id}
    `;

    // Create published live exam on ai-302
    const startPast = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const endFuture = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const created = await createInstructorExam(drBasmaId, {
      courseId: 'ai-302',
      title: 'امتحان تحليلات التعلم العميق',
      type: 'midterm',
      durationMinutes: 45,
      startDate: startPast,
      endDate: endFuture,
      status: 'published',
      questions: [
        {
          questionType: 'mcq',
          questionText: 'Q1 Easy',
          options: [
            { id: 'opt_a', text: 'Correct 1' },
            { id: 'opt_b', text: 'Wrong 1' },
          ],
          correctOptionId: 'opt_a',
          points: 4,
          explanation: 'Exp 1',
        },
        {
          questionType: 'mcq',
          questionText: 'Q2 Hard',
          options: [
            { id: 'opt_a', text: 'Wrong 2' },
            { id: 'opt_b', text: 'Correct 2' },
          ],
          correctOptionId: 'opt_b',
          points: 6,
          explanation: 'Exp 2',
        },
      ],
    });
    examId = created.examId;

    const qRows = await clients.ownerSql`
      SELECT id, number FROM public.academic_exam_questions
      WHERE exam_id = ${examId}
      ORDER BY number ASC
    `;
    q1Id = qRows[0].id;
    q2Id = qRows[1].id;

    // Student 1 scores 10/10 (100%)
    await startOrResumeExamSession(examId, student1Id);
    await submitAndGradeExam(examId, student1Id, { [q1Id]: 'opt_a', [q2Id]: 'opt_b' });

    // Student 2 scores 4/10 (40%, misses Q2)
    await startOrResumeExamSession(examId, student2Id);
    await submitAndGradeExam(examId, student2Id, { [q1Id]: 'opt_a', [q2Id]: 'opt_a' });
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Computes accurate analytics, pass rate (>= 50%), and hardest question', async () => {
    const data = await getInstructorExamResults(drBasmaId, examId);

    expect(data.analytics.submittedCount).toBe(2);
    expect(data.analytics.totalEnrolled).toBeGreaterThanOrEqual(2);
    expect(data.analytics.averageScore).toBe(7);
    expect(data.analytics.averagePercentage).toBe(70);
    expect(data.analytics.highestScore).toBe(10);
    expect(data.analytics.lowestScore).toBe(4);
    expect(data.analytics.passRate).toBe(50);
    expect(data.analytics.hardestQuestion).not.toBeNull();
    expect(data.analytics.hardestQuestion?.number).toBe(2);
    expect(data.analytics.hardestQuestion?.wrongCount).toBe(1);
    expect(data.analytics.hardestQuestion?.errorRate).toBe(50);
  });

  it('2. Retrieves individual student attempt review with answer key & explanation', async () => {
    const results = await getInstructorExamResults(drBasmaId, examId);
    const s2Row = results.submissions.find((s) => s.studentId === student2Id)!;
    expect(s2Row).toBeDefined();

    const detail = await getInstructorStudentAttempt(drBasmaId, examId, s2Row.submissionId);
    expect(detail.score).toBe(4);
    expect(detail.questions).toHaveLength(2);
    expect(detail.questions[0].isCorrect).toBe(true);
    expect(detail.questions[0].selectedOptionId).toBe('opt_a');
    expect(detail.questions[1].isCorrect).toBe(false);
    expect(detail.questions[1].selectedOptionId).toBe('opt_a');
    expect(detail.questions[1].correctOptionId).toBe('opt_b');
    expect(detail.questions[1].explanation).toBe('Exp 2');
  });

  it('3. Exports UTF-8 BOM CSV with formula-injection neutralization and enforces 403 isolation', async () => {
    // Sanitizer unit checks
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');
    expect(sanitizeCsvCell('\t=1')).toBe('"\'\t=1"');

    // Cross-instructor 403 on service and export route
    await expect(getInstructorExamResults(drFatimaId, examId)).rejects.toMatchObject({
      statusCode: 403,
    });

    mockCookies.clear();
    await loginAction({
      identifier: SEED_INSTRUCTORS[1].nationalId, // Dr. Fatima
      password: seedPassword,
    });
    const fatimaExportRes = await exportExamCsvGet(
      new Request(`http://localhost:3000/api/doctor/exams/${examId}/export`),
      { params: Promise.resolve({ id: examId }) }
    );
    expect(fatimaExportRes.status).toBe(403);

    // Owner Dr. Basma exports CSV cleanly
    mockCookies.clear();
    await loginAction({
      identifier: SEED_INSTRUCTORS[0].nationalId,
      password: seedPassword,
    });
    const okExportRes = await exportExamCsvGet(
      new Request(`http://localhost:3000/api/doctor/exams/${examId}/export`),
      { params: Promise.resolve({ id: examId }) }
    );
    expect(okExportRes.status).toBe(200);
    expect(okExportRes.headers.get('content-type')).toContain('text/csv; charset=utf-8');
    expect(okExportRes.headers.get('cache-control')).toBe('private, no-store');

    const csvBytes = new Uint8Array(await okExportRes.arrayBuffer());
    // Verify exact UTF-8 BOM bytes (EF BB BF)
    expect(Array.from(csvBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const csvText = new TextDecoder('utf-8').decode(csvBytes.slice(3));
    expect(csvText).toContain('"\'=CMD(""calc"")"');
    expect(csvText).toContain('اسم الطالب');
  });

  it('4. Grants audited retake atomically inside DB transaction and writes audit_log', async () => {
    const resultsBefore = await getInstructorExamResults(drBasmaId, examId);
    const s2Sub = resultsBefore.submissions.find((s) => s.studentId === student2Id)!;

    // Reason < 10 chars rejected
    await expect(
      grantStudentExamRetake(drBasmaId, {
        examId,
        submissionId: s2Sub.submissionId,
        reason: 'قصير',
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    // Cross-instructor 403
    await expect(
      grantStudentExamRetake(drFatimaId, {
        examId,
        submissionId: s2Sub.submissionId,
        reason: 'انقطاع التيار الكهربائي أثناء الامتحان',
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Valid retake resets submission & session and writes audit_log
    const retakeRes = await grantStudentExamRetake(drBasmaId, {
      examId,
      submissionId: s2Sub.submissionId,
      reason: 'انقطاع الاتصال بالإنترنت وفق محضر المراقب',
    });
    expect(retakeRes.studentId).toBe(student2Id);
    expect(retakeRes.previousScore).toBe(4);

    const resultsAfter = await getInstructorExamResults(drBasmaId, examId);
    expect(resultsAfter.submissions.some((s) => s.studentId === student2Id)).toBe(false);
    expect(resultsAfter.analytics.submittedCount).toBe(1);

    const [audit] = await clients.ownerSql`
      SELECT action, details
      FROM academic_private.audit_log
      WHERE actor = ${drBasmaId}
        AND action = 'EXAM_RETAKE_GRANTED'
      ORDER BY id DESC
      LIMIT 1
    `;
    expect(audit).toBeDefined();
    expect(audit.details.studentId).toBe(student2Id);
    expect(audit.details.previousScore).toBe(4);
    expect(audit.details.reason).toBe('انقطاع الاتصال بالإنترنت وفق محضر المراقب');

    // Student 2 can now start a fresh exam session
    const freshSession = await startOrResumeExamSession(examId, student2Id);
    expect(freshSession.status).toBe('active');
  });
});
