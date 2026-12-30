-- 0013_optional_section_everywhere.sql
-- Make section_id optional (nullable) across all remaining academic, staff,
-- attendance, timetable, and homework tables and update RPCs / unique indexes.

-- 1. class_teachers
ALTER TABLE public.class_teachers
  ALTER COLUMN section_id DROP NOT NULL;

ALTER TABLE public.class_teachers
  DROP CONSTRAINT IF EXISTS uq_class_teacher_section_session;

CREATE UNIQUE INDEX IF NOT EXISTS uq_class_teacher_with_section
  ON public.class_teachers(section_id, session_id)
  WHERE section_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_class_teacher_class_only
  ON public.class_teachers(class_id, session_id)
  WHERE section_id IS NULL;

-- 2. teacher_assignments
ALTER TABLE public.teacher_assignments
  ALTER COLUMN section_id DROP NOT NULL;

ALTER TABLE public.teacher_assignments
  DROP CONSTRAINT IF EXISTS uq_teacher_assignment;

CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_assignment_with_section
  ON public.teacher_assignments(staff_id, section_id, subject_id, session_id)
  WHERE section_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_assignment_class_only
  ON public.teacher_assignments(staff_id, class_id, subject_id, session_id)
  WHERE section_id IS NULL;

-- 3. attendance_sessions
ALTER TABLE public.attendance_sessions
  ALTER COLUMN section_id DROP NOT NULL;

ALTER TABLE public.attendance_sessions
  DROP CONSTRAINT IF EXISTS uq_attendance_session_date;

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_session_with_section
  ON public.attendance_sessions(section_id, attendance_date)
  WHERE section_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_session_class_only
  ON public.attendance_sessions(class_id, attendance_date)
  WHERE section_id IS NULL;

-- 4. timetables
ALTER TABLE public.timetables
  ALTER COLUMN section_id DROP NOT NULL;

ALTER TABLE public.timetables
  DROP CONSTRAINT IF EXISTS uq_timetable_day;

CREATE UNIQUE INDEX IF NOT EXISTS uq_timetable_day_with_section
  ON public.timetables(session_id, section_id, day_of_week)
  WHERE section_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_timetable_day_class_only
  ON public.timetables(session_id, class_id, day_of_week)
  WHERE section_id IS NULL;

-- 5. homework
ALTER TABLE public.homework
  ALTER COLUMN section_id DROP NOT NULL;

-- 6. Class-level teacher helper
CREATE OR REPLACE FUNCTION public.is_teacher_for_class(p_class_id uuid, p_session_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.class_teachers ct
    JOIN public.academic_sessions acs ON acs.id = ct.session_id
    WHERE ct.staff_id = public.current_staff_id()
      AND ct.class_id = p_class_id
      AND ((p_session_id IS NOT NULL AND ct.session_id = p_session_id) OR (p_session_id IS NULL AND acs.is_active = true))
  ) OR EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    JOIN public.academic_sessions acs ON acs.id = ta.session_id
    WHERE ta.staff_id = public.current_staff_id()
      AND ta.class_id = p_class_id
      AND ((p_session_id IS NOT NULL AND ta.session_id = p_session_id) OR (p_session_id IS NULL AND acs.is_active = true))
  );
$$;

-- 7. Updated mark_attendance RPC supporting optional p_section_id (class-level attendance)
CREATE OR REPLACE FUNCTION public.mark_attendance(
  p_session_id uuid,
  p_class_id uuid,
  p_section_id uuid DEFAULT NULL,
  p_attendance_date date DEFAULT CURRENT_DATE,
  p_entries jsonb DEFAULT '[]'::jsonb,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_profile_id uuid := public.current_profile_id();
  v_att_session_id uuid;
  v_entry jsonb;
  v_enrollment public.student_enrollments;
  v_saved int := 0;
  v_conflicts jsonb := '[]'::jsonb;
  v_existing public.student_attendance;
  v_client_version int;
BEGIN
  IF NOT public.has_permission('attendance.mark') THEN
    RAISE EXCEPTION 'Forbidden: you do not have permission to mark attendance.';
  END IF;

  IF p_section_id IS NOT NULL THEN
    IF NOT (public.is_admin() OR public.has_role('principal') OR public.is_teacher_for_section(p_section_id, p_session_id)) THEN
      RAISE EXCEPTION 'Forbidden: you are not assigned to this section.';
    END IF;
  ELSE
    IF NOT (public.is_admin() OR public.has_role('principal') OR public.is_teacher_for_class(p_class_id, p_session_id)) THEN
      RAISE EXCEPTION 'Forbidden: you are not assigned to this class.';
    END IF;
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_att_session_id
    FROM public.attendance_sessions
    WHERE idempotency_key = p_idempotency_key;

    IF v_att_session_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'attendance_session_id', v_att_session_id,
        'status', 'already_synced',
        'saved_count', 0,
        'conflicts', '[]'::jsonb
      );
    END IF;
  END IF;

  -- Find or create attendance_sessions row handling partial unique indexes
  IF p_section_id IS NOT NULL THEN
    SELECT id INTO v_att_session_id
    FROM public.attendance_sessions
    WHERE section_id = p_section_id
      AND attendance_date = p_attendance_date
    LIMIT 1;
  ELSE
    SELECT id INTO v_att_session_id
    FROM public.attendance_sessions
    WHERE class_id = p_class_id
      AND section_id IS NULL
      AND attendance_date = p_attendance_date
    LIMIT 1;
  END IF;

  IF v_att_session_id IS NULL THEN
    INSERT INTO public.attendance_sessions (
      school_id, session_id, class_id, section_id, attendance_date, marked_by, status, idempotency_key
    ) VALUES (
      v_school_id, p_session_id, p_class_id, p_section_id, p_attendance_date, v_profile_id, 'submitted', p_idempotency_key
    )
    RETURNING id INTO v_att_session_id;
  ELSE
    UPDATE public.attendance_sessions
    SET updated_at = timezone('utc', now()), marked_by = v_profile_id
    WHERE id = v_att_session_id;
  END IF;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
    SELECT * INTO v_enrollment
    FROM public.student_enrollments
    WHERE id = (v_entry ->> 'enrollment_id')::uuid
      AND class_id = p_class_id
      AND (p_section_id IS NULL OR section_id = p_section_id)
      AND school_id = v_school_id;

    IF v_enrollment.id IS NULL THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_existing
    FROM public.student_attendance
    WHERE enrollment_id = v_enrollment.id
      AND attendance_date = p_attendance_date
    FOR UPDATE;

    v_client_version := NULLIF(v_entry ->> 'base_version', '')::int;

    IF v_existing.id IS NOT NULL AND v_client_version IS NOT NULL AND v_existing.version > v_client_version THEN
      v_conflicts := v_conflicts || jsonb_build_object(
        'enrollment_id', v_enrollment.id,
        'student_id', v_enrollment.student_id,
        'server_status', v_existing.status,
        'server_version', v_existing.version,
        'client_status', v_entry ->> 'status'
      );
      CONTINUE;
    END IF;

    INSERT INTO public.student_attendance (
      school_id, attendance_session_id, student_id, enrollment_id, attendance_date,
      status, remarks, marked_by, idempotency_key, version
    ) VALUES (
      v_school_id, v_att_session_id, v_enrollment.student_id, v_enrollment.id, p_attendance_date,
      (v_entry ->> 'status')::public.attendance_status,
      v_entry ->> 'remarks',
      v_profile_id,
      p_idempotency_key,
      1
    )
    ON CONFLICT (enrollment_id, attendance_date)
    DO UPDATE SET
      status = EXCLUDED.status,
      remarks = EXCLUDED.remarks,
      marked_by = v_profile_id,
      version = public.student_attendance.version + 1,
      updated_at = timezone('utc', now());

    v_saved := v_saved + 1;
  END LOOP;

  PERFORM public.write_audit_log(
    'attendance.marked',
    'attendance_sessions',
    v_att_session_id,
    jsonb_build_object('class_id', p_class_id, 'section_id', p_section_id, 'date', p_attendance_date, 'saved', v_saved, 'conflicts', jsonb_array_length(v_conflicts))
  );

  RETURN jsonb_build_object(
    'attendance_session_id', v_att_session_id,
    'status', CASE WHEN jsonb_array_length(v_conflicts) > 0 THEN 'partial_conflict' ELSE 'synced' END,
    'saved_count', v_saved,
    'conflicts', v_conflicts
  );
END;
$$;
