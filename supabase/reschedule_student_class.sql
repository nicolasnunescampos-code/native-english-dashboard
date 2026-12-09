-- ==============================================================================
-- RPC FUNCTION: Allow authenticated students to reschedule (delete) their own class
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/ibykhkbyzifddwnsfxxy/sql
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.reschedule_student_class(p_class_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_student_id uuid;
  v_student_name text;
  v_class_student_name text;
  v_is_owner boolean := false;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_user_id;

  SELECT id, student_name
    INTO v_student_id, v_student_name
    FROM public.students
   WHERE id = v_user_id
      OR (v_user_email IS NOT NULL AND lower(email) = lower(v_user_email))
   LIMIT 1;

  SELECT student_name
    INTO v_class_student_name
    FROM public.classes
   WHERE id = p_class_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', true, 'already_deleted', true);
  END IF;

  -- Verify the student is assigned to this class
  IF EXISTS (
    SELECT 1
      FROM public.class_assignments
     WHERE class_id = p_class_id
       AND student_id IN (v_user_id, v_student_id)
  ) THEN
    v_is_owner := true;
  ELSIF v_student_name IS NOT NULL
    AND v_class_student_name IS NOT NULL
    AND lower(v_class_student_name) LIKE '%' || lower(trim(v_student_name)) || '%' THEN
    v_is_owner := true;
  END IF;

  IF NOT v_is_owner THEN
    RAISE EXCEPTION 'Unauthorized: You are not assigned to this class';
  END IF;

  -- Delete assignments first, then delete the class
  DELETE FROM public.class_assignments WHERE class_id = p_class_id;

  BEGIN
    DELETE FROM public.classes WHERE id = p_class_id;
    RETURN jsonb_build_object('success', true, 'deleted', true);
  EXCEPTION WHEN foreign_key_violation THEN
    UPDATE public.classes
       SET status = 'cancelled',
           student_name = '',
           notes = 'Rescheduled by student ' || COALESCE(v_student_name, v_user_email, v_user_id::text) || '. [Cancelled]'
     WHERE id = p_class_id;
    RETURN jsonb_build_object('success', true, 'deleted', false, 'cancelled', true);
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.reschedule_student_class(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reschedule_student_class(bigint) TO authenticated;
