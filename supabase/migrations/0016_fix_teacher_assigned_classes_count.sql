-- =============================================================================
-- VidyaGrid School ERP — Migration 0016:
--   Fix get_teacher_dashboard().assigned_classes so class-level assignments
--   (section_id IS NULL) and class-section assignments are each counted as
--   distinct assigned classes.
--   - Assigned "Class 1" (no section)          => 1 class
--   - Assigned "Class 1 - Section A"         => 1 class
--   - Assigned both "Class 1" & "Class 1 - A" => 2 classes
-- =============================================================================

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
BEGIN
  IF NOT (public.has_role('teacher') OR public.is_admin() OR public.has_role('principal')) THEN
    RAISE EXCEPTION 'Forbidden.';
  END IF;

  WITH distinct_assigned AS (
    SELECT DISTINCT
      ta.class_id,
      ta.section_id
    FROM public.teacher_assignments ta
    JOIN public.academic_sessions acs ON acs.id = ta.session_id
    WHERE ta.staff_id = v_staff_id
      AND acs.is_active = true
    UNION
    SELECT DISTINCT
      ct.class_id,
      ct.section_id
    FROM public.class_teachers ct
    JOIN public.academic_sessions acs ON acs.id = ct.session_id
    WHERE ct.staff_id = v_staff_id
      AND acs.is_active = true
  )
  SELECT
    count(*),
    COALESCE(
      jsonb_agg(label ORDER BY label),
      '[]'::jsonb
    )
  INTO v_assigned_classes, v_assigned_labels
  FROM (
    SELECT
      CASE
        WHEN sec.name IS NOT NULL AND trim(sec.name) <> '' THEN c.name || ' - ' || sec.name
        ELSE c.name
      END AS label
    FROM distinct_assigned da
    JOIN public.classes c ON c.id = da.class_id
    LEFT JOIN public.sections sec ON sec.id = da.section_id
  ) lbl;

  RETURN jsonb_build_object(
    'assigned_classes', v_assigned_classes,
    'assigned_class_labels', v_assigned_labels,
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
