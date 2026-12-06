-- Migration: 014_performance_indexes_and_constraints.sql
-- Adds 6 missing high-traffic query/FK indexes, drops 9 exact duplicate/redundant indexes (DB-09),
-- sets search_path on trigger function, and adds positive points CHECK constraint (LOW-04).

-- 1. Create missing critical indexes
CREATE INDEX IF NOT EXISTS idx_student_codes_course_status_created
  ON public.academic_student_codes(course_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_exam_submissions_exam_submitted
  ON public.academic_exam_submissions(exam_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_exam_id
  ON public.academic_exam_sessions(exam_id);

CREATE INDEX IF NOT EXISTS idx_redeemable_codes_course_created
  ON academic_private.redeemable_codes(course_id, created_at DESC)
  WHERE is_bundle = false;

CREATE INDEX IF NOT EXISTS idx_redeemable_codes_redeemed_by
  ON academic_private.redeemable_codes(redeemed_by)
  WHERE redeemed_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_absolute_expires
  ON public.academic_sessions(absolute_expires_at);

-- 2. Drop duplicate and redundant leftmost-prefix / UNIQUE-shadowed indexes
DROP INDEX IF EXISTS public.idx_exam_sessions_unsubmitted_end_at;
DROP INDEX IF EXISTS public.idx_accounts_national_id;
DROP INDEX IF EXISTS public.idx_sessions_token_hash;
DROP INDEX IF EXISTS academic_private.idx_redeemable_code_hash;
DROP INDEX IF EXISTS public.idx_student_codes_student_id;
DROP INDEX IF EXISTS public.idx_questions_exam_id;
DROP INDEX IF EXISTS public.idx_exam_sessions_student_exam;
DROP INDEX IF EXISTS public.idx_exam_submissions_student;
DROP INDEX IF EXISTS public.idx_contents_course_id;

-- 3. Harden trigger function search_path and question points positivity constraint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'academic_private'
      AND p.proname = 'check_exam_key_option_exists'
  ) THEN
    ALTER FUNCTION academic_private.check_exam_key_option_exists()
      SET search_path = pg_catalog, public;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_question_points_positive'
      AND conrelid = 'public.academic_exam_questions'::regclass
  ) THEN
    ALTER TABLE public.academic_exam_questions
      ADD CONSTRAINT chk_question_points_positive CHECK (points > 0) NOT VALID;
    ALTER TABLE public.academic_exam_questions
      VALIDATE CONSTRAINT chk_question_points_positive;
  END IF;
END $$;
