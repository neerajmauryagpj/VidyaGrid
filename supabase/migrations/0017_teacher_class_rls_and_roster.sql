-- =============================================================================
-- VidyaGrid School ERP — Migration 0017:
--   1. Exact teacher enrollment scope helper (supports class-only AND section)
--   2. Update student / enrollment / attendance RLS policies so teachers see
--      students in their class-level (section_id IS NULL) assignments too
--   3. Return assigned_class_items with live student counts in get_teacher_dashboard()
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_teacher_assigned_to_enrollment(
  p_class_id uuid,
  p_section_id uuid,
  p_session_id uuid DEFAULT NULL
)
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
      AND ct.section_id IS NOT DISTINCT FROM p_section_id
      AND ((p_session_id IS NOT NULL AND ct.session_id = p_session_id) OR (p_session_id IS NULL AND acs.is_active = true))
  ) OR EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    JOIN public.academic_sessions acs ON acs.id = ta.session_id
    WHERE ta.staff_id = public.current_staff_id()
      AND ta.class_id = p_class_id
      AND ta.section_id IS NOT DISTINCT FROM p_section_id
      AND ((p_session_id IS NOT NULL AND ta.session_id = p_session_id) OR (p_session_id IS NULL AND acs.is_active = true))
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_teacher_assigned_to_enrollment(uuid, uuid, uuid) TO authenticated;

-- 1. students_select
DROP POLICY IF EXISTS students_select ON public.students;
CREATE POLICY students_select ON public.students FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.has_role('receptionist')
      OR public.has_role('accountant')
      OR public.is_parent_of(id)
      OR public.is_student_self(id)
      OR EXISTS (
        SELECT 1 FROM public.student_enrollments se
        WHERE se.student_id = students.id
          AND public.is_teacher_assigned_to_enrollment(se.class_id, se.section_id, se.session_id)
      )
    )
  );

-- 2. student_enrollments_select
DROP POLICY IF EXISTS student_enrollments_select ON public.student_enrollments;
CREATE POLICY student_enrollments_select ON public.student_enrollments FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.has_role('receptionist')
      OR public.has_role('accountant')
      OR public.is_parent_of(student_id)
      OR public.is_student_self(student_id)
      OR public.is_teacher_assigned_to_enrollment(class_id, section_id, session_id)
    )
  );

-- 3. attendance_sessions_select & manage
DROP POLICY IF EXISTS attendance_sessions_select ON public.attendance_sessions;
CREATE POLICY attendance_sessions_select ON public.attendance_sessions FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.is_teacher_assigned_to_enrollment(class_id, section_id, session_id)
    )
  );

DROP POLICY IF EXISTS attendance_sessions_manage ON public.attendance_sessions;
CREATE POLICY attendance_sessions_manage ON public.attendance_sessions FOR ALL TO authenticated
  USING (
    school_id = public.current_school_id()
    AND public.has_permission('attendance.mark')
    AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.is_teacher_assigned_to_enrollment(class_id, section_id, session_id)
    )
  )
  WITH CHECK (
    school_id = public.current_school_id()
    AND public.has_permission('attendance.mark')
    AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.is_teacher_assigned_to_enrollment(class_id, section_id, session_id)
    )
  );

-- 4. student_attendance_select & insert
DROP POLICY IF EXISTS student_attendance_select ON public.student_attendance;
CREATE POLICY student_attendance_select ON public.student_attendance FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.is_parent_of(student_id)
      OR public.is_student_self(student_id)
      OR EXISTS (
        SELECT 1 FROM public.student_enrollments se
        WHERE se.id = enrollment_id
          AND public.is_teacher_assigned_to_enrollment(se.class_id, se.section_id, se.session_id)
      )
    )
  );

DROP POLICY IF EXISTS student_attendance_insert ON public.student_attendance;
CREATE POLICY student_attendance_insert ON public.student_attendance FOR INSERT TO authenticated
  WITH CHECK (
    school_id = public.current_school_id()
    AND public.has_permission('attendance.mark')
    AND (
      public.is_admin()
      OR public.has_role('principal')
      OR EXISTS (
        SELECT 1 FROM public.student_enrollments se
        WHERE se.id = enrollment_id
          AND public.is_teacher_assigned_to_enrollment(se.class_id, se.section_id, se.session_id)
      )
    )
  );

-- 5. Update get_teacher_dashboard() to include assigned_class_items with student counts
CREATE OR REPLACE FUNCTION public.get_teacher_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_staff_id uuid := public.current_staff_id();
  v_dow int := EXTRACT(ISODOW FROM CURRENT_DATE)::int;
  v_assigned_classes bigint := 0;
  v_assigned_labels jsonb := '[]'::jsonb;
  v_assigned_items jsonb := '[]'::jsonb;
BEGIN
  IF NOT (public.has_role('teacher') OR public.is_admin() OR public.has_role('principal')) THEN
    RAISE EXCEPTION 'Forbidden.';
  END IF;

  WITH distinct_assigned AS (
    SELECT DISTINCT
      ta.class_id,
      ta.section_id,
      ta.session_id
    FROM public.teacher_assignments ta
    JOIN public.academic_sessions acs ON acs.id = ta.session_id
    WHERE ta.staff_id = v_staff_id
      AND acs.is_active = true
    UNION
    SELECT DISTINCT
      ct.class_id,
      ct.section_id,
      ct.session_id
    FROM public.class_teachers ct
    JOIN public.academic_sessions acs ON acs.id = ct.session_id
    WHERE ct.staff_id = v_staff_id
      AND acs.is_active = true
  ),
  enriched AS (
    SELECT
      da.class_id,
      da.section_id,
      CASE
        WHEN sec.name IS NOT NULL AND trim(sec.name) <> '' THEN c.name || ' - ' || sec.name
        ELSE c.name
      END AS label,
      (
        SELECT count(*)
        FROM public.student_enrollments se
        WHERE se.school_id = v_school_id
          AND se.session_id = da.session_id
          AND se.class_id = da.class_id
          AND se.status = 'active'
          AND (
            (da.section_id IS NULL AND se.section_id IS NULL)
            OR se.section_id = da.section_id
          )
      ) AS student_count
    FROM distinct_assigned da
    JOIN public.classes c ON c.id = da.class_id
    LEFT JOIN public.sections sec ON sec.id = da.section_id
  )
  SELECT
    count(*),
    COALESCE(jsonb_agg(label ORDER BY label), '[]'::jsonb),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'class_id', class_id,
          'section_id', section_id,
          'label', label,
          'student_count', student_count
        )
        ORDER BY label
      ),
      '[]'::jsonb
    )
  INTO v_assigned_classes, v_assigned_labels, v_assigned_items
  FROM enriched;

  RETURN jsonb_build_object(
    'assigned_classes', v_assigned_classes,
    'assigned_class_labels', v_assigned_labels,
    'assigned_class_items', v_assigned_items,
    'pending_homework_reviews', (
      SELECT count(*) FROM public.homework_submissions hs
      JOIN public.homework h ON h.id = hs.homework_id
      WHERE h.teacher_id = v_staff_id AND hs.status = 'submitted'
    ),
    'today_periods', (
      SELECT count(*) FROM public.timetable_entries te
      JOIN public.timetables t ON t.id = te.timetable_id
      JOIN public.academic_sessions acs ON acs.id = t.session_id
      WHERE te.teacher_id = v_staff_id AND t.day_of_week = v_dow AND acs.is_active = true
    ),
    'upcoming_exams', (
      SELECT count(*) FROM public.examinations WHERE school_id = v_school_id AND start_date >= CURRENT_DATE AND status IN ('scheduled','ongoing')
    ),
    'recent_notices', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'priority', priority, 'published_at', published_at)), '[]'::jsonb)
      FROM (SELECT id, title, priority, published_at FROM public.announcements WHERE school_id = v_school_id AND status = 'published' ORDER BY published_at DESC NULLS LAST LIMIT 5) n
    )
  );
END;
$$;
