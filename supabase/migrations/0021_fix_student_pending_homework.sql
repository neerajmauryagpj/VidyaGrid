-- =============================================================================
-- VidyaGrid School ERP — Migration 0021: Fix Student Pending Homework Count
-- =============================================================================
-- Fixes get_student_dashboard().pending_homework where `h.section_id = v_enroll.section_id`
-- returned 0 whenever section_id was NULL (class-only enrollments).

CREATE OR REPLACE FUNCTION public.get_student_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_profile_id uuid := public.current_profile_id();
  v_student public.students;
  v_enroll public.student_enrollments;
BEGIN
  SELECT * INTO v_student FROM public.students WHERE profile_id = v_profile_id LIMIT 1;
  IF v_student.id IS NULL THEN
    RETURN jsonb_build_object(
      'student', NULL,
      'attendance_pct', 0,
      'pending_homework', 0,
      'upcoming_exams', 0,
      'published_report_cards', 0
    );
  END IF;

  SELECT * INTO v_enroll
  FROM public.student_enrollments
  WHERE student_id = v_student.id AND status = 'active'
  ORDER BY created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.first_name || ' ' || v_student.last_name,
      'admission_number', v_student.admission_number
    ),
    'attendance_pct', (
      SELECT COALESCE(
        round(
          ((count(*) FILTER (WHERE status IN ('present','late','half_day')))::numeric / NULLIF(count(*), 0)) * 100,
          1
        ),
        0
      )
      FROM public.student_attendance
      WHERE student_id = v_student.id
        AND attendance_date >= date_trunc('month', CURRENT_DATE)::date
    ),
    'pending_homework', (
      SELECT count(*)
      FROM public.homework h
      WHERE h.school_id = v_student.school_id
        AND h.class_id = v_enroll.class_id
        AND h.section_id IS NOT DISTINCT FROM v_enroll.section_id
        AND h.due_date >= CURRENT_DATE
        AND NOT EXISTS (
          SELECT 1
          FROM public.homework_submissions hs
          WHERE hs.homework_id = h.id
            AND hs.student_id = v_student.id
        )
    ),
    'upcoming_exams', (
      SELECT count(*)
      FROM public.examinations
      WHERE school_id = v_student.school_id
        AND start_date >= CURRENT_DATE
        AND status IN ('scheduled','ongoing')
    ),
    'published_report_cards', (
      SELECT count(*)
      FROM public.report_cards
      WHERE student_id = v_student.id
        AND status = 'published'
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_dashboard() TO authenticated;
