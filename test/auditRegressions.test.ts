import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { buildPageCspHeader } from '@/lib/security/csp';
import { getGradeLabel } from '@/lib/exams/grade';
import { isSafePublicHttpsUrl } from '@/lib/safeUrl';
import { redactValue } from '@/lib/log';
import { isCommonPassword } from '@/lib/security/commonPasswords';
import { generateDemoPdf } from '@/lib/files/previewGenerators';
import { setupTestDatabase, teardownTestDatabase, TestDbClients } from './setupTestDb';
import { saveExamAnswers, startOrResumeExamSession } from '@/server/exams/service';
import { submitAndGradeExam } from '@/server/exams/submit';
import { getInstructorExamResults } from '@/server/instructor/resultsService';

describe('Audit P0 & P1 Regression Suite', () => {
  describe('Static & Security Invariants (CRIT-01, CRIT-02, SEC-01, SEC-04)', () => {
    it('CRIT-02 & SEC-04: buildPageCspHeader allows configured Cloudflare R2 account origin and rejects malformed IDs', () => {
      const cspWithR2 = buildPageCspHeader('test-nonce', {
        isDev: false,
        r2AccountId: 'abc123_r2-acct',
      });
      expect(cspWithR2).toContain('connect-src \'self\' https://challenges.cloudflare.com https://abc123_r2-acct.r2.cloudflarestorage.com');
      expect(cspWithR2).toContain('img-src \'self\' data: blob: https://abc123_r2-acct.r2.cloudflarestorage.com');
      expect(cspWithR2).toContain('frame-src \'self\' https://challenges.cloudflare.com https://abc123_r2-acct.r2.cloudflarestorage.com');
      expect(cspWithR2).not.toContain('unsafe-eval');

      const cspMalformed = buildPageCspHeader('test-nonce', {
        isDev: false,
        r2AccountId: 'evil.com; script-src *',
      });
      expect(cspMalformed).not.toContain('evil.com');

      const nextConfigSrc = fs.readFileSync('next.config.ts', 'utf-8');
      expect(nextConfigSrc).not.toContain("key: 'Content-Security-Policy'");
    });

    it('CRIT-01: ExamSession countdown does not pre-set autoSubmittedRef before calling handleAutoSubmit', () => {
      const examSessionSrc = fs.readFileSync('components/exams/ExamSession.tsx', 'utf-8');
      expect(examSessionSrc).not.toMatch(
        /if\s*\(\s*remaining\s*<=\s*0\s*&&\s*!autoSubmittedRef\.current\s*\)\s*\{\s*autoSubmittedRef\.current\s*=\s*true;/
      );
    });

    it('SEC-01: /auth/clear sets explicit Secure/Path=/ cookie clearing options rather than bare .delete()', () => {
      const clearRouteSrc = fs.readFileSync('app/auth/clear/route.ts', 'utf-8');
      expect(clearRouteSrc).not.toContain('.cookies.delete(');
      expect(clearRouteSrc).toContain('secure: process.env.NODE_ENV === \'production\' && !isE2EHttp');
      expect(clearRouteSrc).toContain('validateSession(token)');
    });

    it('DB-07: getGradeLabel honors explicit passed=false even when percentage >= 50', () => {
      expect(getGradeLabel(55, false).label).toBe('راسب');
      expect(getGradeLabel(55, true).label).toBe('تقدير مقبول');
      expect(getGradeLabel(55).label).toBe('تقدير مقبول');
    });

    it('SEC-10: isSafePublicHttpsUrl blocks hex IPv4-mapped IPv6, fe80::/10, multicast, and NAT64', () => {
      expect(isSafePublicHttpsUrl('https://[::ffff:127.0.0.1]/')).toBe(false);
      expect(isSafePublicHttpsUrl('https://[::ffff:169.254.169.254]/latest/meta-data')).toBe(false);
      expect(isSafePublicHttpsUrl('https://[::ffff:10.0.0.1]/')).toBe(false);
      expect(isSafePublicHttpsUrl('https://[fe90::1]/')).toBe(false);
      expect(isSafePublicHttpsUrl('https://[febf::1]/')).toBe(false);
      expect(isSafePublicHttpsUrl('https://[ff02::1]/')).toBe(false);
      expect(isSafePublicHttpsUrl('https://[64:ff9b::127.0.0.1]/')).toBe(false);
      expect(isSafePublicHttpsUrl('https://example.com/lecture.pdf')).toBe(true);
    });

    it('SEC-12 & LOW-01 & LOW-04: redacts academic_sid/__Host-role/PII, blocks lowercase common passwords, escapes PDF parens', () => {
      const redactedHeader = redactValue('Cookie: academic_sid=abc123; __Host-role=instructor; academic_role=student');
      expect(redactedHeader).toBe('Cookie: academic_sid=[REDACTED]; __Host-role=[REDACTED]; academic_role=[REDACTED]');
      const redactedObj = redactValue({ nationalId: '30101010101011', studentCode: '2026001', safe: 'ok' }) as Record<string, unknown>;
      expect(redactedObj.nationalId).toBe('[REDACTED]');
      expect(redactedObj.studentCode).toBe('[REDACTED]');
      expect(redactedObj.safe).toBe('ok');

      expect(isCommonPassword('Password123!')).toBe(true);
      expect(isCommonPassword('Welcome2026!')).toBe(true);
      expect(isCommonPassword('welcome2026')).toBe(true);

      const pdfBuf = generateDemoPdf({ id: 'p1', title: 'Lecture (1) \\ Intro', courseId: 'AI(302)', format: 'PDF' });
      const pdfStr = pdfBuf.toString('ascii');
      expect(pdfStr).toContain('Lecture \\(1\\) \\\\ Intro');
      expect(pdfStr).toContain('AI\\(302\\)');
    });
  });

  describe('Database & Exam Integrity Regressions (DB-01, DB-03, DB-07)', () => {
    let clients: TestDbClients;
    const instructorId = 'e1000000-0000-0000-0000-000000000001';
    const studentId = 'e1000000-0000-0000-0000-000000000002';
    const courseId = 'c-audit-reg-101';
    const exam60Id = 'e-audit-60q';
    const examHighScoreId = 'e-audit-1200pts';

    beforeAll(async () => {
      clients = await setupTestDatabase();

      await clients.ownerSql`
        INSERT INTO public.academic_accounts (id, national_id, password_hash, role, is_active)
        VALUES
          (${instructorId}, '30101010109901', 'fakehash', 'instructor', true),
          (${studentId}, '30101010109902', 'fakehash', 'student', true)
        ON CONFLICT (id) DO NOTHING
      `;

      await clients.ownerSql`
        INSERT INTO public.academic_profiles (id, full_name, email, student_code, department)
        VALUES (${studentId}, 'طالب اختبار الانحدار', 'reg@edu.eg', 'REG001', 'الذكاء الاصطناعي')
        ON CONFLICT (id) DO NOTHING
      `;

      await clients.ownerSql`
        INSERT INTO public.academic_courses (id, code, title, description, doctor_name, credit_hours, level, department, semester)
        VALUES (${courseId}, 'REG101', 'مقرر اختبارات الانحدار', 'وصف', 'د. اختبار', 3, 1, 'الذكاء الاصطناعي', 'الفصل الأول')
        ON CONFLICT (id) DO NOTHING
      `;

      await clients.ownerSql`
        INSERT INTO public.instructor_courses (instructor_id, course_id)
        VALUES (${instructorId}, ${courseId})
        ON CONFLICT DO NOTHING
      `;

      await clients.ownerSql`
        INSERT INTO public.academic_student_codes (student_id, course_id, code, receipt_number, semester, status)
        VALUES (${studentId}, ${courseId}, 'REG-CODE-101', 'REC-REG-101', 'الفصل الأول', 'active')
        ON CONFLICT (student_id, course_id) DO NOTHING
      `;

      // Exam 1: 60 questions (tests DB-01 > 50 autosave cap)
      await clients.ownerSql`
        INSERT INTO public.academic_exams (
          id, course_id, title, description, type, duration_minutes, total_marks, passing_marks,
          start_date, end_date, status
        ) VALUES (
          ${exam60Id}, ${courseId}, 'امتحان 60 سؤال', 'وصف', 'midterm', 60, 60, 30,
          now() - interval '10 minutes', now() + interval '2 hours', 'published'
        ) ON CONFLICT (id) DO NOTHING
      `;

      for (let i = 1; i <= 60; i++) {
        const qId = `q-audit60-${String(i).padStart(2, '0')}`;
        await clients.ownerSql`
          INSERT INTO public.academic_exam_questions (id, exam_id, number, question_text, options, points)
          VALUES (${qId}, ${exam60Id}, ${i}, ${'Question ' + i}, '[{"id":"opt_a","text":"A"},{"id":"opt_b","text":"B"}]'::jsonb, 1)
          ON CONFLICT (id) DO NOTHING
        `;
        await clients.ownerSql`
          INSERT INTO academic_private.exam_keys (question_id, correct_option_id, explanation)
          VALUES (${qId}, 'opt_a', 'A')
          ON CONFLICT (question_id) DO NOTHING
        `;
      }

      await clients.ownerSql`
        INSERT INTO public.academic_exam_sessions (student_id, exam_id, end_at, submitted, answers)
        VALUES (${studentId}, ${exam60Id}, now() + interval '1 hour', false, '{}'::jsonb)
        ON CONFLICT (student_id, exam_id) DO NOTHING
      `;

      // Exam 2: 2000 total marks, passing_marks = 1400 (70%), student scores 1100 (55%) -> tests DB-03 (>= 1000) & DB-07 (passRate uses passed)
      await clients.ownerSql`
        INSERT INTO public.academic_exams (
          id, course_id, title, description, type, duration_minutes, total_marks, passing_marks,
          start_date, end_date, status
        ) VALUES (
          ${examHighScoreId}, ${courseId}, 'امتحان 2000 درجة', 'وصف', 'final', 60, 2000, 1400,
          now() - interval '10 minutes', now() + interval '2 hours', 'published'
        ) ON CONFLICT (id) DO NOTHING
      `;

      await clients.ownerSql`
        INSERT INTO public.academic_exam_questions (id, exam_id, number, question_text, options, points)
        VALUES
          ('q-high-1', ${examHighScoreId}, 1, 'High Q1', '[{"id":"opt_a","text":"A"},{"id":"opt_b","text":"B"}]'::jsonb, 1100),
          ('q-high-2', ${examHighScoreId}, 2, 'High Q2', '[{"id":"opt_a","text":"A"},{"id":"opt_b","text":"B"}]'::jsonb, 900)
        ON CONFLICT (id) DO NOTHING
      `;

      await clients.ownerSql`
        INSERT INTO academic_private.exam_keys (question_id, correct_option_id, explanation)
        VALUES
          ('q-high-1', 'opt_a', 'A'),
          ('q-high-2', 'opt_a', 'A')
        ON CONFLICT (question_id) DO NOTHING
      `;

      await clients.ownerSql`
        INSERT INTO public.academic_exam_sessions (student_id, exam_id, end_at, submitted, answers)
        VALUES (${studentId}, ${examHighScoreId}, now() + interval '1 hour', false, '{}'::jsonb)
        ON CONFLICT (student_id, exam_id) DO NOTHING
      `;
    }, 60000);

    afterAll(async () => {
      await teardownTestDatabase();
    });

    it('DB-01: saveExamAnswers persists all 60 answers without truncating at 50', async () => {
      const answers60: Record<string, string> = {};
      for (let i = 1; i <= 60; i++) {
        answers60[`q-audit60-${String(i).padStart(2, '0')}`] = 'opt_a';
      }

      const result = await saveExamAnswers(exam60Id, studentId, answers60);
      expect(result.success).toBe(true);
      expect(result.saved).toBe(60);
      expect(result.dropped).toBe(0);
    });

    it('DB-03 & DB-07: grading score >= 1000 succeeds without NUMERIC(5,2) overflow and instructor passRate honors passing_marks', async () => {
      const grade = await submitAndGradeExam(examHighScoreId, studentId, {
        'q-high-1': 'opt_a', // 1100 pts (55%)
        'q-high-2': 'opt_b', // 0 pts
      });

      expect(grade.score).toBe(1100);
      expect(grade.totalMarks).toBe(2000);
      expect(grade.percentage).toBe(55);
      expect(grade.passed).toBe(false); // 1100 < 1400 passing_marks

      const results = await getInstructorExamResults(instructorId, examHighScoreId);
      expect(results.analytics.submittedCount).toBe(1);
      expect(results.analytics.highestScore).toBe(1100);
      // Student scored 55% (< 70% passing_marks), so passRate MUST be 0%, not 100%!
      expect(results.analytics.passRate).toBe(0);
    });

    it('SEC-07 & DB-09: cancelled exam blocks resume/autosave/submit and migration 014 indexes exist', async () => {
      // Cancel exam60Id while studentId already holds an active unsubmitted session
      await clients.ownerSql`
        UPDATE public.academic_exams SET status = 'cancelled' WHERE id = ${exam60Id}
      `;

      const resumed = await startOrResumeExamSession(exam60Id, studentId);
      expect(resumed.status).toBe('error');

      const saved = await saveExamAnswers(exam60Id, studentId, { 'q-audit60-01': 'opt_b' });
      expect(saved.success).toBe(false);

      await expect(
        submitAndGradeExam(exam60Id, studentId, { 'q-audit60-01': 'opt_a' })
      ).rejects.toThrow();

      // Verify migration 014 created critical indexes and dropped duplicate index
      const indexes = await clients.ownerSql`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname IN ('public', 'academic_private')
          AND indexname IN (
            'idx_student_codes_course_status_created',
            'idx_exam_submissions_exam_submitted',
            'idx_exam_sessions_exam_id',
            'idx_redeemable_codes_course_created',
            'idx_redeemable_codes_redeemed_by',
            'idx_exam_sessions_unsubmitted_end_at'
          )
      `;
      const names = new Set(indexes.map((r) => String(r.indexname)));
      expect(names.has('idx_student_codes_course_status_created')).toBe(true);
      expect(names.has('idx_exam_submissions_exam_submitted')).toBe(true);
      expect(names.has('idx_exam_sessions_exam_id')).toBe(true);
      expect(names.has('idx_redeemable_codes_course_created')).toBe(true);
      expect(names.has('idx_redeemable_codes_redeemed_by')).toBe(true);
      expect(names.has('idx_exam_sessions_unsubmitted_end_at')).toBe(false);
    });
  });
});
