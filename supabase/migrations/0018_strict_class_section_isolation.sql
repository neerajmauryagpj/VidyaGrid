-- =============================================================================
-- VidyaGrid School ERP — Migration 0018:
--   Strict isolation between class-only (section_id IS NULL) and
--   class+section (section_id IS NOT NULL) across every dependent RPC & policy:
--     - mark_attendance (auth + enrollment filter use IS NOT DISTINCT FROM)
--     - get_daily_attendance (uses is_teacher_assigned_to_enrollment)
--     - get_monthly_attendance (uses is_teacher_assigned_to_enrollment)
--     - homework_select RLS (exact class + section match for teachers/students/parents)
--     - get_admin_dashboard().class_strength (separate bars for no-section vs sections)
-- =============================================================================

-- 1. mark_attendance: strict (class_id, section_id) match via IS NOT DISTINCT FROM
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

  IF NOT (
    public.is_admin()
    OR public.has_role('principal')
    OR public.is_teacher_assigned_to_enrollment(p_class_id, p_section_id, p_session_id)
  ) THEN
    RAISE EXCEPTION 'Forbidden: you are not assigned to this class/section.';
  END IF;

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

  SELECT id INTO v_att_session_id
  FROM public.attendance_sessions
  WHERE class_id = p_class_id
    AND section_id IS NOT DISTINCT FROM p_section_id
    AND attendance_date = p_attendance_date
  LIMIT 1;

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
      AND section_id IS NOT DISTINCT FROM p_section_id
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

-- 2. get_daily_attendance: support teachers assigned to class-only (section_id IS NULL)
CREATE OR REPLACE FUNCTION public.get_daily_attendance(
  p_attendance_date date DEFAULT CURRENT_DATE,
  p_section_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_result jsonb;
BEGIN
  IF NOT public.has_permission('attendance.view') THEN
    RAISE EXCEPTION 'Forbidden: attendance.view required.';
  END IF;

  IF p_section_id IS NOT NULL AND NOT (public.is_admin() OR public.has_role('principal') OR public.is_teacher_for_section(p_section_id)) THEN
    RAISE EXCEPTION 'Forbidden: not assigned to this section.';
  END IF;

  SELECT jsonb_build_object(
    'date', p_attendance_date,
    'total', count(*),
    'present', count(*) FILTER (WHERE sa.status = 'present'),
    'absent', count(*) FILTER (WHERE sa.status = 'absent'),
    'late', count(*) FILTER (WHERE sa.status = 'late'),
    'half_day', count(*) FILTER (WHERE sa.status = 'half_day'),
    'leave', count(*) FILTER (WHERE sa.status = 'leave'),
    'percentage', CASE WHEN count(*) = 0 THEN 0 ELSE round(((count(*) FILTER (WHERE sa.status IN ('present', 'late', 'half_day')))::numeric / count(*)) * 100, 1) END
  ) INTO v_result
  FROM public.student_attendance sa
  JOIN public.student_enrollments se ON se.id = sa.enrollment_id
  WHERE sa.school_id = v_school_id
    AND sa.attendance_date = p_attendance_date
    AND (p_section_id IS NULL OR se.section_id = p_section_id)
    AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.is_teacher_assigned_to_enrollment(se.class_id, se.section_id, se.session_id)
    );

  RETURN v_result;
END;
$$;

-- 3. get_monthly_attendance: support teachers assigned to class-only (section_id IS NULL)
CREATE OR REPLACE FUNCTION public.get_monthly_attendance(
  p_year int,
  p_month int,
  p_section_id uuid DEFAULT NULL,
  p_student_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_start date := make_date(p_year, p_month, 1);
  v_end date := (make_date(p_year, p_month, 1) + interval '1 month - 1 day')::date;
  v_school_id uuid := public.current_school_id();
  v_rows jsonb;
BEGIN
  IF p_student_id IS NOT NULL THEN
    IF NOT (public.is_admin() OR public.has_role('principal') OR public.is_parent_of(p_student_id) OR public.is_student_self(p_student_id) OR public.has_permission('attendance.view')) THEN
      RAISE EXCEPTION 'Forbidden.';
    END IF;
  ELSIF NOT public.has_permission('attendance.view') THEN
    RAISE EXCEPTION 'Forbidden.';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      sa.student_id,
      s.first_name || ' ' || s.last_name AS student_name,
      s.admission_number,
      count(*) AS total_days,
      count(*) FILTER (WHERE sa.status = 'present') AS present_days,
      count(*) FILTER (WHERE sa.status = 'absent') AS absent_days,
      count(*) FILTER (WHERE sa.status = 'late') AS late_days,
      count(*) FILTER (WHERE sa.status = 'half_day') AS half_days,
      count(*) FILTER (WHERE sa.status = 'leave') AS leave_days,
      CASE WHEN count(*) = 0 THEN 0 ELSE round(((count(*) FILTER (WHERE sa.status IN ('present', 'late', 'half_day')))::numeric / count(*)) * 100, 1) END AS percentage
    FROM public.student_attendance sa
    JOIN public.students s ON s.id = sa.student_id
    JOIN public.student_enrollments se ON se.id = sa.enrollment_id
    WHERE sa.school_id = v_school_id
      AND sa.attendance_date BETWEEN v_start AND v_end
      AND (p_section_id IS NULL OR se.section_id = p_section_id)
      AND (p_student_id IS NULL OR sa.student_id = p_student_id)
      AND (
        public.is_admin()
        OR public.has_role('principal')
        OR public.is_teacher_assigned_to_enrollment(se.class_id, se.section_id, se.session_id)
        OR public.is_parent_of(sa.student_id)
        OR public.is_student_self(sa.student_id)
      )
    GROUP BY sa.student_id, s.first_name, s.last_name, s.admission_number
    ORDER BY s.first_name, s.last_name
  ) t;

  RETURN v_rows;
END;
$$;

-- 4. homework_select RLS: exact (class_id, section_id) match for teachers, students, and parents
DROP POLICY IF EXISTS homework_select ON public.homework;
CREATE POLICY homework_select ON public.homework FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.is_teacher_assigned_to_enrollment(class_id, section_id, session_id)
      OR EXISTS (
        SELECT 1 FROM public.student_enrollments se
        WHERE se.class_id = homework.class_id
          AND se.section_id IS NOT DISTINCT FROM homework.section_id
          AND (public.is_parent_of(se.student_id) OR public.is_student_self(se.student_id))
      )
    )
  );

-- 5. Update get_admin_dashboard() so class_strength separates class-only vs class+section
CREATE OR REPLACE FUNCTION public.get_admin_dashboard(p_session_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_session_id uuid := COALESCE(p_session_id, (SELECT id FROM public.academic_sessions WHERE school_id = v_school_id AND is_active = true LIMIT 1));
  v_month_start date := date_trunc('month', CURRENT_DATE)::date;
  v_total_students bigint;
  v_active_staff bigint;
  v_total_classes bigint;
  v_total_sections bigint;
  v_new_admissions bigint;
  v_pending_homework bigint;
  v_att_pct numeric;
  v_monthly_collection numeric;
  v_outstanding_fees numeric;
  v_fee_trend jsonb;
  v_att_trend jsonb;
  v_class_strength jsonb;
  v_recent_activities jsonb;
BEGIN
  IF NOT (public.is_admin() OR public.has_role('principal')) THEN
    RAISE EXCEPTION 'Forbidden: admin dashboard requires admin or principal role.';
  END IF;

  SELECT count(*) INTO v_total_students FROM public.students WHERE school_id = v_school_id AND status = 'active';
  SELECT count(*) INTO v_active_staff FROM public.staff WHERE school_id = v_school_id AND is_active = true;
  SELECT count(*) INTO v_total_sections FROM public.sections WHERE school_id = v_school_id AND is_active = true;

  -- Distinct active class units: each (class, no-section) and each (class, section) is its own class
  SELECT count(*) INTO v_total_classes
  FROM (
    SELECT DISTINCT c.id AS class_id, se.section_id
    FROM public.classes c
    LEFT JOIN public.student_enrollments se
      ON se.class_id = c.id
      AND se.school_id = v_school_id
      AND se.session_id = v_session_id
      AND se.status = 'active'
    WHERE c.school_id = v_school_id AND c.is_active = true
    UNION
    SELECT DISTINCT s.class_id, s.id AS section_id
    FROM public.sections s
    JOIN public.classes c ON c.id = s.class_id
    WHERE s.school_id = v_school_id AND s.is_active = true AND c.is_active = true
  ) units
  WHERE units.section_id IS NOT NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.sections sx
       WHERE sx.class_id = units.class_id AND sx.school_id = v_school_id AND sx.is_active = true
     )
     OR EXISTS (
       SELECT 1 FROM public.student_enrollments se2
       WHERE se2.class_id = units.class_id
         AND se2.section_id IS NULL
         AND se2.school_id = v_school_id
         AND se2.session_id = v_session_id
         AND se2.status = 'active'
     );

  SELECT count(*) INTO v_new_admissions FROM public.admission_applications WHERE school_id = v_school_id AND created_at >= v_month_start;
  SELECT count(*) INTO v_pending_homework FROM public.homework WHERE school_id = v_school_id AND due_date >= CURRENT_DATE;

  SELECT COALESCE(round(((count(*) FILTER (WHERE status IN ('present', 'late', 'half_day')))::numeric / NULLIF(count(*), 0)) * 100, 1), 0)
  INTO v_att_pct
  FROM public.student_attendance
  WHERE school_id = v_school_id AND attendance_date = CURRENT_DATE;

  SELECT COALESCE(sum(amount), 0) INTO v_monthly_collection
  FROM public.payments
  WHERE school_id = v_school_id AND status IN ('completed', 'partially_refunded') AND paid_at >= v_month_start;

  SELECT COALESCE(sum(total_amount - paid_amount), 0) INTO v_outstanding_fees
  FROM public.fee_invoices
  WHERE school_id = v_school_id AND status IN ('unpaid', 'partially_paid', 'overdue');

  SELECT COALESCE(jsonb_agg(jsonb_build_object('label', to_char(m, 'Mon'), 'value', COALESCE(p.total, 0)) ORDER BY m), '[]'::jsonb)
  INTO v_fee_trend
  FROM generate_series(date_trunc('month', CURRENT_DATE) - interval '5 months', date_trunc('month', CURRENT_DATE), interval '1 month') AS m
  LEFT JOIN (
    SELECT date_trunc('month', paid_at) AS mon, sum(amount) AS total
    FROM public.payments
    WHERE school_id = v_school_id AND status IN ('completed', 'partially_refunded')
    GROUP BY 1
  ) p ON p.mon = m;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('label', to_char(d, 'Dy'), 'value', COALESCE(a.pct, 0), 'date', d::date::text) ORDER BY d), '[]'::jsonb)
  INTO v_att_trend
  FROM generate_series(CURRENT_DATE - interval '6 days', CURRENT_DATE, interval '1 day') AS d
  LEFT JOIN (
    SELECT attendance_date, round(((count(*) FILTER (WHERE status IN ('present', 'late', 'half_day')))::numeric / NULLIF(count(*), 0)) * 100, 1) AS pct
    FROM public.student_attendance
    WHERE school_id = v_school_id
    GROUP BY attendance_date
  ) a ON a.attendance_date = d::date;

  -- Class & section wise student strength (no-section and each section are distinct bars)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'label',
        CASE
          WHEN sec.name IS NOT NULL AND trim(sec.name) <> '' THEN c.name || ' - ' || sec.name
          ELSE c.name
        END,
        'value',
        cnt.total
      )
      ORDER BY c.sort_order, sec.name NULLS FIRST
    ),
    '[]'::jsonb
  )
  INTO v_class_strength
  FROM (
    SELECT class_id, section_id, count(*) AS total
    FROM public.student_enrollments
    WHERE school_id = v_school_id AND session_id = v_session_id AND status = 'active'
    GROUP BY class_id, section_id
  ) cnt
  JOIN public.classes c ON c.id = cnt.class_id
  LEFT JOIN public.sections sec ON sec.id = cnt.section_id
  WHERE c.school_id = v_school_id AND c.is_active = true;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', al.id, 'action', al.action, 'entity', al.entity, 'created_at', al.created_at)), '[]'::jsonb)
  INTO v_recent_activities
  FROM (SELECT * FROM public.audit_logs WHERE school_id = v_school_id ORDER BY created_at DESC LIMIT 8) al;

  RETURN jsonb_build_object(
    'session_id', v_session_id,
    'total_students', v_total_students,
    'active_staff', v_active_staff,
    'today_attendance_pct', v_att_pct,
    'monthly_fee_collection', v_monthly_collection,
    'outstanding_fees', v_outstanding_fees,
    'pending_homework', v_pending_homework,
    'total_classes', v_total_classes,
    'total_sections', v_total_sections,
    'new_admissions', v_new_admissions,
    'fee_trend', v_fee_trend,
    'attendance_trend', v_att_trend,
    'class_strength', v_class_strength,
    'recent_activities', v_recent_activities
  );
END;
$$;
