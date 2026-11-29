-- Migration: 011_instructor_portal_schema.sql
-- Description: Adds instructor role support, instructor profiles, per-course ownership, exam status,
--              and the least-privilege academic_instructor PostgreSQL role.

-- 1. Create dedicated least-privilege role academic_instructor
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'academic_instructor') THEN
    CREATE ROLE academic_instructor WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

ALTER ROLE academic_instructor NOCREATEDB NOCREATEROLE NOBYPASSRLS;
ALTER ROLE academic_instructor SET statement_timeout = '10s';
ALTER ROLE academic_instructor SET idle_in_transaction_session_timeout = '15s';

-- 2. Support role ('student' | 'instructor') on public.academic_accounts
ALTER TABLE public.academic_accounts
  ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'student';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'check_academic_accounts_role'
  ) THEN
    ALTER TABLE public.academic_accounts
      ADD CONSTRAINT check_academic_accounts_role CHECK (role IN ('student', 'instructor'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_accounts_role ON public.academic_accounts(role);

-- 3. Instructor Profiles (isolated from student academic_profiles)
CREATE TABLE IF NOT EXISTS public.academic_instructor_profiles (
  id UUID PRIMARY KEY REFERENCES public.academic_accounts(id) ON DELETE CASCADE,
  full_name VARCHAR(100) NOT NULL,
  title VARCHAR(150) NOT NULL DEFAULT 'عضو هيئة التدريس',
  email VARCHAR(100) NOT NULL,
  department VARCHAR(100) NOT NULL DEFAULT 'الذكاء الاصطناعي',
  faculty VARCHAR(100) NOT NULL DEFAULT 'كلية الذكاء الاصطناعي',
  avatar_url TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Per-Course Ownership Mapping
CREATE TABLE IF NOT EXISTS public.instructor_courses (
  instructor_id UUID NOT NULL REFERENCES public.academic_accounts(id) ON DELETE CASCADE,
  course_id VARCHAR(50) NOT NULL REFERENCES public.academic_courses(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (instructor_id, course_id)
);

CREATE INDEX IF NOT EXISTS idx_instructor_courses_course ON public.instructor_courses(course_id);

-- 5. Exam lifecycle status ('draft' | 'published' | 'cancelled')
ALTER TABLE public.academic_exams
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'published';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'check_academic_exams_status'
  ) THEN
    ALTER TABLE public.academic_exams
      ADD CONSTRAINT check_academic_exams_status CHECK (status IN ('draft', 'published', 'cancelled'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_exams_status ON public.academic_exams(status);

-- 6. Enable RLS & Lock Down New Tables from PUBLIC/anon/authenticated
ALTER TABLE public.academic_instructor_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.academic_instructor_profiles FROM anon, authenticated, PUBLIC;

ALTER TABLE public.instructor_courses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.instructor_courses FROM anon, authenticated, PUBLIC;

-- 7. Grants & RLS Policies for academic_app (session validation read-only for instructor identity)
GRANT SELECT ON public.academic_instructor_profiles TO academic_app;
GRANT SELECT ON public.instructor_courses TO academic_app;

DROP POLICY IF EXISTS p_app_instructor_profiles_select ON public.academic_instructor_profiles;
CREATE POLICY p_app_instructor_profiles_select
  ON public.academic_instructor_profiles FOR SELECT TO academic_app USING (true);

DROP POLICY IF EXISTS p_app_instructor_courses_select ON public.instructor_courses;
CREATE POLICY p_app_instructor_courses_select
  ON public.instructor_courses FOR SELECT TO academic_app USING (true);

-- Ensure academic_app remains strictly blocked from exam_keys
REVOKE ALL ON academic_private.exam_keys FROM academic_app;

-- 8. Least-Privilege Grants for academic_instructor
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM academic_instructor;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM academic_instructor;
REVOKE ALL ON ALL TABLES IN SCHEMA academic_private FROM academic_instructor;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA academic_private FROM academic_instructor;

GRANT USAGE ON SCHEMA public, academic_private TO academic_instructor;

-- Accounts: strictly non-credential columns, read-only (no INSERT/UPDATE/DELETE, no password_hash)
GRANT SELECT (id, national_id, role, is_active, created_at, updated_at)
  ON public.academic_accounts TO academic_instructor;

-- Student profiles: strictly read-only (zero edit/delete of student accounts)
GRANT SELECT ON public.academic_profiles TO academic_instructor;

-- Instructor profiles & course ownership: read-only (assignments managed by owner/admin)
GRANT SELECT ON public.academic_instructor_profiles TO academic_instructor;
GRANT SELECT ON public.instructor_courses TO academic_instructor;
GRANT SELECT ON public.academic_courses TO academic_instructor;

-- Course materials, exams, questions, and answer keys (scoped via server ownership checks)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_course_contents TO academic_instructor;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_exams TO academic_instructor;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_exam_questions TO academic_instructor;
GRANT SELECT, INSERT, UPDATE, DELETE ON academic_private.exam_keys TO academic_instructor;

-- Exam attempts & submissions (read for analytics/review; delete inside audited retake transaction)
GRANT SELECT, DELETE ON public.academic_exam_sessions TO academic_instructor;
GRANT SELECT, DELETE ON public.academic_exam_submissions TO academic_instructor;

-- Student enrollments & course access codes
GRANT SELECT ON public.academic_student_codes TO academic_instructor;
GRANT SELECT, INSERT, UPDATE, DELETE ON academic_private.redeemable_codes TO academic_instructor;

-- Course announcements & notifications
GRANT SELECT, INSERT ON public.academic_notifications TO academic_instructor;

-- Append-only audit log & rate limiter
GRANT INSERT ON academic_private.audit_log TO academic_instructor;
GRANT USAGE, SELECT ON SEQUENCE academic_private.audit_log_id_seq TO academic_instructor;
GRANT SELECT, INSERT, UPDATE, DELETE ON academic_private.rate_limits TO academic_instructor;

-- 9. Explicit RLS Policies for academic_instructor
DROP POLICY IF EXISTS p_instructor_accounts_select ON public.academic_accounts;
CREATE POLICY p_instructor_accounts_select
  ON public.academic_accounts FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_profiles_select ON public.academic_profiles;
CREATE POLICY p_instructor_profiles_select
  ON public.academic_profiles FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_self_profiles_select ON public.academic_instructor_profiles;
CREATE POLICY p_instructor_self_profiles_select
  ON public.academic_instructor_profiles FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_courses_map_select ON public.instructor_courses;
CREATE POLICY p_instructor_courses_map_select
  ON public.instructor_courses FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_courses_select ON public.academic_courses;
CREATE POLICY p_instructor_courses_select
  ON public.academic_courses FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_contents_all ON public.academic_course_contents;
CREATE POLICY p_instructor_contents_all
  ON public.academic_course_contents FOR ALL TO academic_instructor USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS p_instructor_exams_all ON public.academic_exams;
CREATE POLICY p_instructor_exams_all
  ON public.academic_exams FOR ALL TO academic_instructor USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS p_instructor_questions_all ON public.academic_exam_questions;
CREATE POLICY p_instructor_questions_all
  ON public.academic_exam_questions FOR ALL TO academic_instructor USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS p_instructor_exam_keys_all ON academic_private.exam_keys;
CREATE POLICY p_instructor_exam_keys_all
  ON academic_private.exam_keys FOR ALL TO academic_instructor USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS p_instructor_exam_sessions_select ON public.academic_exam_sessions;
CREATE POLICY p_instructor_exam_sessions_select
  ON public.academic_exam_sessions FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_exam_sessions_delete ON public.academic_exam_sessions;
CREATE POLICY p_instructor_exam_sessions_delete
  ON public.academic_exam_sessions FOR DELETE TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_exam_submissions_select ON public.academic_exam_submissions;
CREATE POLICY p_instructor_exam_submissions_select
  ON public.academic_exam_submissions FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_exam_submissions_delete ON public.academic_exam_submissions;
CREATE POLICY p_instructor_exam_submissions_delete
  ON public.academic_exam_submissions FOR DELETE TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_student_codes_select ON public.academic_student_codes;
CREATE POLICY p_instructor_student_codes_select
  ON public.academic_student_codes FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_redeemable_codes_all ON academic_private.redeemable_codes;
CREATE POLICY p_instructor_redeemable_codes_all
  ON academic_private.redeemable_codes FOR ALL TO academic_instructor USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS p_instructor_notifications_select ON public.academic_notifications;
CREATE POLICY p_instructor_notifications_select
  ON public.academic_notifications FOR SELECT TO academic_instructor USING (true);

DROP POLICY IF EXISTS p_instructor_notifications_insert ON public.academic_notifications;
CREATE POLICY p_instructor_notifications_insert
  ON public.academic_notifications FOR INSERT TO academic_instructor WITH CHECK (true);

DROP POLICY IF EXISTS p_instructor_audit_log_insert ON academic_private.audit_log;
CREATE POLICY p_instructor_audit_log_insert
  ON academic_private.audit_log FOR INSERT TO academic_instructor WITH CHECK (true);

DROP POLICY IF EXISTS p_instructor_rate_limits_all ON academic_private.rate_limits;
CREATE POLICY p_instructor_rate_limits_all
  ON academic_private.rate_limits FOR ALL TO academic_instructor USING (true) WITH CHECK (true);
