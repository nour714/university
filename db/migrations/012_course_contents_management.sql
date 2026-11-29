-- Migration: 012_course_contents_management.sql
-- Description: Adds sort_order and is_archived to academic_course_contents for instructor CRUD,
--              and expands academic_notifications type CHECK constraint to include 'lecture' and 'material'.

ALTER TABLE public.academic_course_contents
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_contents_course_order
  ON public.academic_course_contents(course_id, is_archived, sort_order ASC, uploaded_at DESC);

-- Ensure academic_notifications supports 'lecture' and 'material' alongside existing types
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT conname INTO v_conname
  FROM pg_constraint
  WHERE conrelid = 'public.academic_notifications'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%type%';

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.academic_notifications DROP CONSTRAINT %I', v_conname);
  END IF;

  ALTER TABLE public.academic_notifications
    ADD CONSTRAINT academic_notifications_type_check
    CHECK (type IN ('lecture', 'material', 'exam', 'course', 'system', 'announcement', 'security'));
END $$;
