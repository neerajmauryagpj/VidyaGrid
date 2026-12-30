-- =============================================================================
-- VidyaGrid School ERP — Migration 0009: Storage Buckets, Realtime & Dashboards
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Storage Buckets (§10)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES
  ('school-assets', 'school-assets', true, 10485760),
  ('student-documents', 'student-documents', false, 20971520),
  ('staff-documents', 'staff-documents', false, 20971520),
  ('student-profiles', 'student-profiles', false, 5242880),
  ('homework-files', 'homework-files', false, 20971520),
  ('study-materials', 'study-materials', false, 52428800),
  ('fee-receipts', 'fee-receipts', false, 10485760),
  ('report-cards', 'report-cards', false, 10485760)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS Policies
CREATE POLICY storage_school_assets_read ON storage.objects FOR SELECT USING (bucket_id = 'school-assets');
CREATE POLICY storage_school_assets_write ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'school-assets' AND public.has_permission('settings.manage'))
  WITH CHECK (bucket_id = 'school-assets' AND public.has_permission('settings.manage'));

CREATE POLICY storage_student_docs_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('student-documents', 'student-profiles') AND (public.has_permission('students.view') OR public.is_admin() OR public.has_role('receptionist') OR auth.uid()::text = (storage.foldername(name))[1]));
CREATE POLICY storage_student_docs_write ON storage.objects FOR ALL TO authenticated
  USING (bucket_id IN ('student-documents', 'student-profiles') AND (public.has_permission('students.create') OR public.has_permission('students.update')))
  WITH CHECK (bucket_id IN ('student-documents', 'student-profiles') AND (public.has_permission('students.create') OR public.has_permission('students.update')));

CREATE POLICY storage_staff_docs_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'staff-documents' AND (public.has_permission('staff.manage') OR auth.uid()::text = (storage.foldername(name))[1]));
CREATE POLICY storage_staff_docs_write ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'staff-documents' AND public.has_permission('staff.manage'))
  WITH CHECK (bucket_id = 'staff-documents' AND public.has_permission('staff.manage'));

CREATE POLICY storage_homework_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('homework-files', 'study-materials'));
CREATE POLICY storage_homework_write ON storage.objects FOR ALL TO authenticated
  USING (bucket_id IN ('homework-files', 'study-materials') AND (public.has_permission('homework.manage') OR auth.uid()::text = (storage.foldername(name))[1]))
  WITH CHECK (bucket_id IN ('homework-files', 'study-materials') AND (public.has_permission('homework.manage') OR auth.uid()::text = (storage.foldername(name))[1]));

CREATE POLICY storage_finance_docs_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'fee-receipts' AND (public.has_permission('fees.view') OR auth.uid()::text = (storage.foldername(name))[1]));
CREATE POLICY storage_report_cards_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'report-cards' AND (public.has_permission('exams.view') OR auth.uid()::text = (storage.foldername(name))[1]));

-- -----------------------------------------------------------------------------
-- Realtime Publication (§11)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
  rt_tables text[] := ARRAY[
    'student_attendance', 'payments', 'homework', 'announcements', 'notifications', 'report_cards', 'timetable_entries'
  ];
BEGIN
  FOREACH tbl IN ARRAY rt_tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- Role Dashboard Aggregate RPCs (§8.4 & §15)
-- -----------------------------------------------------------------------------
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
  SELECT count(*) INTO v_total_classes FROM public.classes WHERE school_id = v_school_id AND is_active = true;
  SELECT count(*) INTO v_total_sections FROM public.sections WHERE school_id = v_school_id AND is_active = true;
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

  -- Last 6 months fee collection trend
  SELECT COALESCE(jsonb_agg(jsonb_build_object('label', to_char(m, 'Mon'), 'value', COALESCE(p.total, 0)) ORDER BY m), '[]'::jsonb)
  INTO v_fee_trend
  FROM generate_series(date_trunc('month', CURRENT_DATE) - interval '5 months', date_trunc('month', CURRENT_DATE), interval '1 month') AS m
  LEFT JOIN (
    SELECT date_trunc('month', paid_at) AS month_key, sum(amount) AS total
    FROM public.payments
    WHERE school_id = v_school_id AND status IN ('completed', 'partially_refunded')
    GROUP BY 1
  ) p ON p.month_key = m;

  -- Last 7 days attendance trend
  SELECT COALESCE(jsonb_agg(jsonb_build_object('label', to_char(d, 'Dy'), 'date', d::date, 'value', COALESCE(a.pct, 0)) ORDER BY d), '[]'::jsonb)
  INTO v_att_trend
  FROM generate_series(CURRENT_DATE - interval '6 days', CURRENT_DATE, interval '1 day') AS d
  LEFT JOIN (
    SELECT attendance_date, round(((count(*) FILTER (WHERE status IN ('present', 'late', 'half_day')))::numeric / NULLIF(count(*), 0)) * 100, 1) AS pct
    FROM public.student_attendance
    WHERE school_id = v_school_id
    GROUP BY attendance_date
  ) a ON a.attendance_date = d::date;

  -- Class-wise student strength
  SELECT COALESCE(jsonb_agg(jsonb_build_object('label', c.name, 'value', COALESCE(cnt.total, 0)) ORDER BY c.sort_order), '[]'::jsonb)
  INTO v_class_strength
  FROM public.classes c
  LEFT JOIN (
    SELECT class_id, count(*) AS total
    FROM public.student_enrollments
    WHERE school_id = v_school_id AND session_id = v_session_id AND status = 'active'
    GROUP BY class_id
  ) cnt ON cnt.class_id = c.id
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

CREATE OR REPLACE FUNCTION public.get_principal_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
BEGIN
  IF NOT (public.has_role('principal') OR public.is_admin()) THEN
    RAISE EXCEPTION 'Forbidden.';
  END IF;

  RETURN jsonb_build_object(
    'today_attendance_pct', (SELECT COALESCE(round(((count(*) FILTER (WHERE status IN ('present','late','half_day')))::numeric / NULLIF(count(*), 0)) * 100, 1), 0) FROM public.student_attendance WHERE school_id = v_school_id AND attendance_date = CURRENT_DATE),
    'pending_leaves', (SELECT count(*) FROM public.leave_applications WHERE school_id = v_school_id AND status = 'pending'),
    'pending_corrections', (SELECT count(*) FROM public.attendance_corrections WHERE school_id = v_school_id AND status = 'pending'),
    'active_exams', (SELECT count(*) FROM public.examinations WHERE school_id = v_school_id AND status IN ('scheduled','ongoing','marks_entry','review')),
    'published_results', (SELECT count(*) FROM public.examinations WHERE school_id = v_school_id AND status = 'published'),
    'homework_active', (SELECT count(*) FROM public.homework WHERE school_id = v_school_id AND due_date >= CURRENT_DATE)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_accountant_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_month_start date := date_trunc('month', CURRENT_DATE)::date;
BEGIN
  IF NOT (public.has_role('accountant') OR public.is_admin()) THEN
    RAISE EXCEPTION 'Forbidden.';
  END IF;

  RETURN jsonb_build_object(
    'today_collection', (SELECT COALESCE(sum(amount), 0) FROM public.payments WHERE school_id = v_school_id AND status IN ('completed','partially_refunded') AND paid_at::date = CURRENT_DATE),
    'monthly_collection', (SELECT COALESCE(sum(amount), 0) FROM public.payments WHERE school_id = v_school_id AND status IN ('completed','partially_refunded') AND paid_at >= v_month_start),
    'outstanding_fees', (SELECT COALESCE(sum(total_amount - paid_amount), 0) FROM public.fee_invoices WHERE school_id = v_school_id AND status IN ('unpaid','partially_paid','overdue')),
    'overdue_invoices', (SELECT count(*) FROM public.fee_invoices WHERE school_id = v_school_id AND status IN ('unpaid','partially_paid','overdue') AND due_date < CURRENT_DATE),
    'monthly_expenses', (SELECT COALESCE(sum(amount), 0) FROM public.expenses WHERE school_id = v_school_id AND expense_date >= v_month_start),
    'monthly_refunds', (SELECT COALESCE(sum(amount), 0) FROM public.payment_refunds WHERE school_id = v_school_id AND status = 'processed' AND created_at >= v_month_start),
    'method_breakdown', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('label', payment_method::text, 'value', total)), '[]'::jsonb)
      FROM (
        SELECT payment_method, sum(amount) AS total
        FROM public.payments
        WHERE school_id = v_school_id AND status IN ('completed','partially_refunded') AND paid_at >= v_month_start
        GROUP BY payment_method
      ) m
    )
  );
END;
$$;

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
BEGIN
  IF NOT (public.has_role('teacher') OR public.is_admin() OR public.has_role('principal')) THEN
    RAISE EXCEPTION 'Forbidden.';
  END IF;

  RETURN jsonb_build_object(
    'assigned_classes', (
      SELECT count(DISTINCT section_id) FROM public.teacher_assignments ta
      JOIN public.academic_sessions acs ON acs.id = ta.session_id
      WHERE ta.staff_id = v_staff_id AND acs.is_active = true
    ),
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

CREATE OR REPLACE FUNCTION public.get_parent_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_profile_id uuid := public.current_profile_id();
  v_children jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'name', s.first_name || ' ' || s.last_name,
    'admission_number', s.admission_number,
    'class_name', c.name,
    'section_name', sec.name,
    'attendance_pct', (
      SELECT COALESCE(round(((count(*) FILTER (WHERE sa.status IN ('present','late','half_day')))::numeric / NULLIF(count(*), 0)) * 100, 1), 0)
      FROM public.student_attendance sa WHERE sa.student_id = s.id AND sa.attendance_date >= date_trunc('month', CURRENT_DATE)::date
    ),
    'fee_due', (
      SELECT COALESCE(sum(fi.total_amount - fi.paid_amount), 0)
      FROM public.fee_invoices fi WHERE fi.student_id = s.id AND fi.status IN ('unpaid','partially_paid','overdue')
    )
  )), '[]'::jsonb) INTO v_children
  FROM public.guardians g
  JOIN public.student_guardians sg ON sg.guardian_id = g.id
  JOIN public.students s ON s.id = sg.student_id
  LEFT JOIN public.student_enrollments se ON se.student_id = s.id AND se.status = 'active'
  LEFT JOIN public.classes c ON c.id = se.class_id
  LEFT JOIN public.sections sec ON sec.id = se.section_id
  WHERE g.profile_id = v_profile_id;

  RETURN jsonb_build_object(
    'children', v_children,
    'unread_notifications', (SELECT count(*) FROM public.notifications WHERE user_id = v_profile_id AND is_read = false)
  );
END;
$$;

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
    RETURN jsonb_build_object('student', NULL, 'attendance_pct', 0, 'pending_homework', 0, 'upcoming_exams', 0);
  END IF;

  SELECT * INTO v_enroll FROM public.student_enrollments WHERE student_id = v_student.id AND status = 'active' ORDER BY created_at DESC LIMIT 1;

  RETURN jsonb_build_object(
    'student', jsonb_build_object('id', v_student.id, 'name', v_student.first_name || ' ' || v_student.last_name, 'admission_number', v_student.admission_number),
    'attendance_pct', (
      SELECT COALESCE(round(((count(*) FILTER (WHERE status IN ('present','late','half_day')))::numeric / NULLIF(count(*), 0)) * 100, 1), 0)
      FROM public.student_attendance WHERE student_id = v_student.id AND attendance_date >= date_trunc('month', CURRENT_DATE)::date
    ),
    'pending_homework', (
      SELECT count(*) FROM public.homework h
      WHERE h.section_id = v_enroll.section_id AND h.due_date >= CURRENT_DATE
        AND NOT EXISTS (SELECT 1 FROM public.homework_submissions hs WHERE hs.homework_id = h.id AND hs.student_id = v_student.id)
    ),
    'upcoming_exams', (
      SELECT count(*) FROM public.examinations WHERE school_id = v_student.school_id AND start_date >= CURRENT_DATE AND status IN ('scheduled','ongoing')
    ),
    'published_report_cards', (
      SELECT count(*) FROM public.report_cards WHERE student_id = v_student.id AND status = 'published'
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_admin_dashboard(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_principal_dashboard() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_accountant_dashboard() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_teacher_dashboard() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_parent_dashboard() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_dashboard() TO authenticated;
