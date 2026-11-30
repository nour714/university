import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, teardownTestDatabase, TestDbClients } from './setupTestDb';
import { seed } from '@/scripts/seed-data';
import { SEED_INSTRUCTORS } from '@/scripts/data/instructors';
import { DEMO_STUDENT } from '@/scripts/data/student';
import { parseExamQuestionsImport } from '@/lib/instructor/examImport';
import {
  createInstructorExam,
  updateInstructorExam,
  getInstructorExamDetail,
  extendExamEndDate,
  cancelInstructorExam,
  deleteInstructorExam,
} from '@/server/instructor/examsService';
import { listExams, startOrResumeExamSession } from '@/server/exams/service';

describe('Phase 3 — Exam Builder, Bulk JSON/CSV Import & Immutability Guards', () => {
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

  it('1. Validates JSON and CSV bulk question bank imports with preview normalization', () => {
    const jsonRes = parseExamQuestionsImport(
      'json',
      JSON.stringify([
        {
          questionText: 'What does ReLU return for x = -5?',
          type: 'mcq',
          options: ['0', '-5', '5', '1'],
          correctIndex: 0,
          points: 4,
          codeSnippet: 'def relu(x): return max(0, x)',
          explanation: 'ReLU clamps negative values to zero.',
        },
        {
          questionText: 'Backpropagation computes gradients via chain rule.',
          type: 'true_false',
          correctOption: 'true',
          points: 2,
        },
      ])
    );

    expect(jsonRes.success).toBe(true);
    if (jsonRes.success) {
      expect(jsonRes.questions).toHaveLength(2);
      expect(jsonRes.questions[0].correctOptionId).toBe('opt_a');
      expect(jsonRes.questions[0].codeSnippet).toContain('def relu');
      expect(jsonRes.questions[1].questionType).toBe('true_false');
      expect(jsonRes.questions[1].options).toHaveLength(2);
      expect(jsonRes.questions[1].correctOptionId).toBe('opt_a');
    }

    const csvText = [
      'questionText,type,option1,option2,option3,option4,correctOption,points,explanation',
      '"Which optimizer adapts learning rates?",mcq,SGD,Adam,Perceptron,Step,B,5,"Adam uses first and second moments"',
      '"CNN uses convolution layers",true_false,صح,خطأ,,,1,3,',
    ].join('\n');

    const csvRes = parseExamQuestionsImport('csv', `\uFEFF${csvText}`);
    expect(csvRes.success).toBe(true);
    if (csvRes.success) {
      expect(csvRes.questions).toHaveLength(2);
      expect(csvRes.questions[0].correctOptionId).toBe('opt_b');
      expect(csvRes.questions[0].points).toBe(5);
      expect(csvRes.questions[1].correctOptionId).toBe('opt_a');
    }

    // Invalid imports rejected
    expect(parseExamQuestionsImport('json', '{bad json').success).toBe(false);
    expect(
      parseExamQuestionsImport(
        'json',
        JSON.stringify([{ questionText: 'Only 1 opt', options: ['A'], correctIndex: 0, points: 1 }])
      ).success
    ).toBe(false);
    expect(
      parseExamQuestionsImport(
        'csv',
        'questionText,option1,option2,correctOption,points\n"Q1",A,B,Z,5'
      ).success
    ).toBe(false);
  });

  it('2. Creates draft exam with keys via academic_instructor, hides draft from students, and enforces ownership', async () => {
    const startFuture = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const endFuture = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    const created = await createInstructorExam(drBasmaId, {
      courseId: 'ai-302',
      title: 'كويز مسودة في الشبكات العصبية',
      description: 'اختبار تدريبي',
      type: 'quiz',
      durationMinutes: 20,
      startDate: startFuture,
      endDate: endFuture,
      status: 'draft',
      questions: [
        {
          questionType: 'mcq',
          questionText: 'What is the output of sigmoid(0)?',
          options: [
            { id: 'opt_a', text: '0.5' },
            { id: 'opt_b', text: '0.0' },
            { id: 'opt_c', text: '1.0' },
          ],
          correctOptionId: 'opt_a',
          points: 5,
          explanation: '1 / (1 + e^0) = 0.5',
        },
      ],
    });

    expect(created.examId).toBeTruthy();
    expect(created.notifiedStudentsCount).toBe(0);

    // Keys stored in academic_private.exam_keys, unreadable by academic_app
    const detail = await getInstructorExamDetail(drBasmaId, created.examId);
    expect(detail.status).toBe('draft');
    expect(detail.questions[0].correctOptionId).toBe('opt_a');
    await expect(
      clients.appSql`SELECT * FROM academic_private.exam_keys LIMIT 1`
    ).rejects.toThrow(/permission denied/i);

    // Draft exam must NOT appear to enrolled students
    const studentExams = await listExams(enrolledStudentId);
    expect(studentExams.some((e) => e.id === created.examId)).toBe(false);

    // Cross-instructor isolation: Dr. Fatima gets 403
    await expect(getInstructorExamDetail(drFatimaId, created.examId)).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(deleteInstructorExam(drFatimaId, created.examId)).rejects.toMatchObject({
      statusCode: 403,
    });

    // Draft can be freely deleted by owner
    await deleteInstructorExam(drBasmaId, created.examId);
    await expect(getInstructorExamDetail(drBasmaId, created.examId)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('3. Transitions draft -> published, auto-notifies enrolled students, and enforces 409 lock after attempt starts', async () => {
    const startFuture = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const endFuture = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();

    const { examId } = await createInstructorExam(drBasmaId, {
      courseId: 'ai-302',
      title: 'اختبار التعلم العميق الدوري',
      type: 'quiz',
      durationMinutes: 30,
      startDate: startFuture,
      endDate: endFuture,
      status: 'draft',
      questions: [
        {
          questionType: 'mcq',
          questionText: 'Initial Question?',
          options: [
            { id: 'opt_a', text: 'A1' },
            { id: 'opt_b', text: 'B1' },
          ],
          correctOptionId: 'opt_a',
          points: 10,
        },
      ],
    });

    // Transition draft -> published while now < start_date and 0 attempts (allowed + notifies students)
    const publishRes = await updateInstructorExam(drBasmaId, examId, {
      courseId: 'ai-302',
      title: 'اختبار التعلم العميق المنشور',
      type: 'quiz',
      durationMinutes: 30,
      startDate: startFuture,
      endDate: endFuture,
      status: 'published',
      questions: [
        {
          questionType: 'mcq',
          questionText: 'Published Question?',
          options: [
            { id: 'opt_a', text: 'Right' },
            { id: 'opt_b', text: 'Wrong' },
          ],
          correctOptionId: 'opt_a',
          points: 10,
        },
      ],
    });

    expect(publishRes.notifiedStudentsCount).toBeGreaterThanOrEqual(1);

    // Verify 'exam' notification sent to enrolled student and NOT to non-enrolled student
    const enrolledExamNotifs = await clients.ownerSql`
      SELECT id, type FROM public.academic_notifications
      WHERE student_id = ${enrolledStudentId}
        AND type = 'exam'
        AND title LIKE '%اختبار التعلم العميق المنشور%'
    `;
    expect(enrolledExamNotifs.length).toBe(1);

    const nonEnrolledNotifs = await clients.ownerSql`
      SELECT id FROM public.academic_notifications
      WHERE student_id = ${nonEnrolledStudentId}
        AND title LIKE '%اختبار التعلم العميق المنشور%'
    `;
    expect(nonEnrolledNotifs.length).toBe(0);

    // Move start_date to 5 minutes ago so student can start an attempt
    await clients.ownerSql`
      UPDATE public.academic_exams
         SET start_date = now() - interval '5 minutes'
       WHERE id = ${examId}
    `;

    const startSessionRes = await startOrResumeExamSession(examId, enrolledStudentId);
    expect(startSessionRes.status).toBe('active');

    // Once attempt exists -> strict 409 Conflict on edit or delete
    await expect(
      updateInstructorExam(drBasmaId, examId, {
        courseId: 'ai-302',
        title: 'محاولة تعديل بعد البدء',
        type: 'quiz',
        durationMinutes: 30,
        startDate: startFuture,
        endDate: endFuture,
        status: 'published',
        questions: [
          {
            questionType: 'mcq',
            questionText: 'Tampered?',
            options: [
              { id: 'opt_a', text: 'X' },
              { id: 'opt_b', text: 'Y' },
            ],
            correctOptionId: 'opt_b',
            points: 10,
          },
        ],
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    await expect(deleteInstructorExam(drBasmaId, examId)).rejects.toMatchObject({
      statusCode: 409,
    });

    // Shortening end_date fails (400), extending end_date succeeds + audit_log
    const shorterEnd = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    await expect(extendExamEndDate(drBasmaId, examId, shorterEnd)).rejects.toMatchObject({
      statusCode: 400,
    });

    const extendedEnd = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
    const extRes = await extendExamEndDate(drBasmaId, examId, extendedEnd);
    expect(new Date(extRes.endDate).getTime()).toBe(new Date(extendedEnd).getTime());

    // Cancel succeeds + logs to audit_log + hides from student listExams
    await cancelInstructorExam(drBasmaId, examId);
    const studentExamsAfterCancel = await listExams(enrolledStudentId);
    expect(studentExamsAfterCancel.some((e) => e.id === examId)).toBe(false);

    const auditRows = await clients.ownerSql`
      SELECT action FROM academic_private.audit_log
      WHERE actor = ${drBasmaId}
        AND action IN ('EXAM_CREATED', 'EXAM_PUBLISHED', 'EXAM_END_DATE_EXTENDED', 'EXAM_CANCELLED')
    `;
    const auditActions = new Set(auditRows.map((r) => r.action));
    expect(auditActions.has('EXAM_PUBLISHED')).toBe(true);
    expect(auditActions.has('EXAM_END_DATE_EXTENDED')).toBe(true);
    expect(auditActions.has('EXAM_CANCELLED')).toBe(true);
  });
});
