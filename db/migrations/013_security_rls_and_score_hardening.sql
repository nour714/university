-- Migration: 013_security_rls_and_score_hardening.sql
-- Hardens exam submission score precision (DB-03) and removes leftover permissive
-- FOR ALL RLS policies and over-broad grants (DB-06).

-- 1. Expand score and percentage precision so exams with total_marks >= 1000 never overflow NUMERIC(5,2)
ALTER TABLE public.academic_exam_submissions
  ALTER COLUMN score TYPE NUMERIC(8, 2),
  ALTER COLUMN percentage TYPE NUMERIC(6, 2);

-- 2. Drop leftover permissive FOR ALL policies created by 001_initial_schema.sql
--    Explicit per-command policies from 002 / 005 / 011 / 012 remain authoritative.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT schemaname, tablename FROM pg_tables
            WHERE (schemaname = 'public' AND tablename LIKE 'academic\_%')
               OR schemaname = 'academic_private'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS app_access ON %I.%I', r.schemaname, r.tablename);
    EXECUTE format('DROP POLICY IF EXISTS grader_access ON %I.%I', r.schemaname, r.tablename);
  END LOOP;
END $$;

-- 3. Least-privilege tightenings:
--    (a) academic_app must be read-only on academic_profiles (prevents GPA/identity tampering)
REVOKE INSERT, UPDATE, DELETE ON public.academic_profiles FROM academic_app;
DROP POLICY IF EXISTS p_app_profiles_insert ON public.academic_profiles;
DROP POLICY IF EXISTS p_app_profiles_update ON public.academic_profiles;

--    (b) academic_grader only needs INSERT on academic_private.audit_log (not SELECT)
REVOKE SELECT ON academic_private.audit_log FROM academic_grader;
DROP POLICY IF EXISTS p_grader_audit_log_select ON academic_private.audit_log;

--    (c) academic_instructor does not use academic_private.rate_limits (server/security/rateLimit.ts uses appSql)
REVOKE SELECT, INSERT, UPDATE, DELETE ON academic_private.rate_limits FROM academic_instructor;
DROP POLICY IF EXISTS p_instructor_rate_limits_all ON academic_private.rate_limits;
