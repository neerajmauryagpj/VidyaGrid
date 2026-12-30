-- =============================================================================
-- VidyaGrid School ERP — Migration 0004: Staff, HR, Attendance & Timetable
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Staff and HR Tables (§6.5)
-- -----------------------------------------------------------------------------
CREATE TABLE public.staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  employee_code text NOT NULL,
  name text NOT NULL,
  email text,
  phone text,
  gender public.gender_type,
  dob date,
  joining_date date NOT NULL DEFAULT CURRENT_DATE,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  designation_id uuid REFERENCES public.designations(id) ON DELETE SET NULL,
  qualification text,
  address text,
  emergency_contact text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_staff_employee_code UNIQUE (school_id, employee_code)
);

CREATE TABLE public.staff_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  document_type text NOT NULL,
  title text,
  file_path text NOT NULL,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.class_teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_class_teacher_section_session UNIQUE (section_id, session_id)
);

CREATE TABLE public.teacher_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_teacher_assignment UNIQUE (staff_id, section_id, subject_id, session_id)
);

CREATE TABLE public.staff_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  attendance_date date NOT NULL,
  status public.attendance_status NOT NULL,
  check_in timestamptz,
  check_out timestamptz,
  remarks text,
  marked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_staff_attendance_date UNIQUE (staff_id, attendance_date)
);

CREATE TABLE public.leave_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  annual_quota int NOT NULL DEFAULT 12 CHECK (annual_quota >= 0),
  is_paid boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_leave_type_name UNIQUE (school_id, name)
);

CREATE TABLE public.leave_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  from_date date NOT NULL,
  to_date date NOT NULL,
  reason text NOT NULL,
  status public.leave_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_leave_dates CHECK (to_date >= from_date)
);

CREATE TABLE public.payroll_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  payroll_month date NOT NULL,
  gross_salary numeric(12,2) NOT NULL CHECK (gross_salary >= 0),
  allowances numeric(12,2) NOT NULL DEFAULT 0 CHECK (allowances >= 0),
  deductions numeric(12,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0),
  net_salary numeric(12,2) NOT NULL CHECK (net_salary >= 0),
  status public.payroll_status NOT NULL DEFAULT 'draft',
  paid_at timestamptz,
  payment_reference text,
  processed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_payroll_staff_month UNIQUE (staff_id, payroll_month)
);

-- -----------------------------------------------------------------------------
-- Teacher Scope Helper Functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_staff_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT s.id FROM public.staff s WHERE s.profile_id = public.current_profile_id() AND s.is_active = true LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_for_section(p_section_id uuid, p_session_id uuid DEFAULT NULL)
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
      AND ct.section_id = p_section_id
      AND ((p_session_id IS NOT NULL AND ct.session_id = p_session_id) OR (p_session_id IS NULL AND acs.is_active = true))
  ) OR EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    JOIN public.academic_sessions acs ON acs.id = ta.session_id
    WHERE ta.staff_id = public.current_staff_id()
      AND ta.section_id = p_section_id
      AND ((p_session_id IS NOT NULL AND ta.session_id = p_session_id) OR (p_session_id IS NULL AND acs.is_active = true))
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_for_subject(p_section_id uuid, p_subject_id uuid, p_session_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    JOIN public.academic_sessions acs ON acs.id = ta.session_id
    WHERE ta.staff_id = public.current_staff_id()
      AND ta.section_id = p_section_id
      AND ta.subject_id = p_subject_id
      AND ((p_session_id IS NOT NULL AND ta.session_id = p_session_id) OR (p_session_id IS NULL AND acs.is_active = true))
  );
$$;

-- -----------------------------------------------------------------------------
-- Attendance Tables (§6.7)
-- -----------------------------------------------------------------------------
CREATE TABLE public.attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE RESTRICT,
  attendance_date date NOT NULL,
  marked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status public.attendance_session_status NOT NULL DEFAULT 'submitted',
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_attendance_session_date UNIQUE (section_id, attendance_date)
);

CREATE TABLE public.student_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  attendance_session_id uuid REFERENCES public.attendance_sessions(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  enrollment_id uuid NOT NULL REFERENCES public.student_enrollments(id) ON DELETE RESTRICT,
  attendance_date date NOT NULL,
  status public.attendance_status NOT NULL,
  remarks text,
  marked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  version int NOT NULL DEFAULT 1,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  -- §6.7: prevent duplicate attendance for the same enrollment and date
  CONSTRAINT uq_enrollment_attendance_date UNIQUE (enrollment_id, attendance_date)
);

CREATE TABLE public.attendance_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  attendance_id uuid NOT NULL REFERENCES public.student_attendance(id) ON DELETE RESTRICT,
  old_status public.attendance_status NOT NULL,
  new_status public.attendance_status NOT NULL,
  reason text NOT NULL,
  status public.correction_status NOT NULL DEFAULT 'pending',
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- Timetable Tables (§6.6)
-- -----------------------------------------------------------------------------
CREATE TABLE public.timetable_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  period_number int NOT NULL CHECK (period_number > 0),
  label text NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  is_break boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_period_times CHECK (end_time > start_time),
  CONSTRAINT uq_period_number UNIQUE (school_id, period_number)
);

CREATE TABLE public.timetables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE RESTRICT,
  day_of_week int NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_timetable_day UNIQUE (session_id, section_id, day_of_week)
);

CREATE TABLE public.timetable_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  timetable_id uuid NOT NULL REFERENCES public.timetables(id) ON DELETE CASCADE,
  period_id uuid NOT NULL REFERENCES public.timetable_periods(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  room_number text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_timetable_period UNIQUE (timetable_id, period_id)
);

-- Indexes
CREATE INDEX idx_staff_school ON public.staff(school_id, is_active);
CREATE INDEX idx_teacher_assignments_staff ON public.teacher_assignments(staff_id, session_id);
CREATE INDEX idx_teacher_assignments_section ON public.teacher_assignments(section_id, session_id);
CREATE INDEX idx_staff_attendance_date ON public.staff_attendance(school_id, attendance_date);
CREATE INDEX idx_leave_applications_status ON public.leave_applications(school_id, status);
CREATE INDEX idx_payroll_month ON public.payroll_records(school_id, payroll_month DESC);
CREATE INDEX idx_student_attendance_date ON public.student_attendance(school_id, attendance_date);
CREATE INDEX idx_student_attendance_student ON public.student_attendance(student_id, attendance_date DESC);
CREATE INDEX idx_attendance_corrections_status ON public.attendance_corrections(school_id, status);
CREATE INDEX idx_timetables_section ON public.timetables(session_id, section_id);
CREATE INDEX idx_timetable_entries_teacher ON public.timetable_entries(teacher_id, period_id);

-- Triggers
CREATE TRIGGER trg_staff_updated_at BEFORE UPDATE ON public.staff FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_staff_attendance_updated_at BEFORE UPDATE ON public.staff_attendance FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_leave_applications_updated_at BEFORE UPDATE ON public.leave_applications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payroll_records_updated_at BEFORE UPDATE ON public.payroll_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_attendance_sessions_updated_at BEFORE UPDATE ON public.attendance_sessions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_student_attendance_updated_at BEFORE UPDATE ON public.student_attendance FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_attendance_corrections_updated_at BEFORE UPDATE ON public.attendance_corrections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_timetable_periods_updated_at BEFORE UPDATE ON public.timetable_periods FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_timetables_updated_at BEFORE UPDATE ON public.timetables FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_timetable_entries_updated_at BEFORE UPDATE ON public.timetable_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent teacher or room double-booking on the same session/day/period
CREATE OR REPLACE FUNCTION public.validate_timetable_entry_conflicts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_tt public.timetables;
BEGIN
  SELECT * INTO v_tt FROM public.timetables WHERE id = NEW.timetable_id;

  -- Teacher conflict
  IF EXISTS (
    SELECT 1
    FROM public.timetable_entries te
    JOIN public.timetables t ON t.id = te.timetable_id
    WHERE t.session_id = v_tt.session_id
      AND t.day_of_week = v_tt.day_of_week
      AND te.period_id = NEW.period_id
      AND te.teacher_id = NEW.teacher_id
      AND te.id <> COALESCE(NEW.id, gen_random_uuid())
  ) THEN
    RAISE EXCEPTION 'Timetable conflict: teacher is already assigned during this day and period.';
  END IF;

  -- Room conflict (if room_number specified)
  IF NEW.room_number IS NOT NULL AND trim(NEW.room_number) <> '' THEN
    IF EXISTS (
      SELECT 1
      FROM public.timetable_entries te
      JOIN public.timetables t ON t.id = te.timetable_id
      WHERE t.session_id = v_tt.session_id
        AND t.day_of_week = v_tt.day_of_week
        AND te.period_id = NEW.period_id
        AND lower(trim(te.room_number)) = lower(trim(NEW.room_number))
        AND te.id <> COALESCE(NEW.id, gen_random_uuid())
    ) THEN
      RAISE EXCEPTION 'Timetable conflict: room % is already booked during this day and period.', NEW.room_number;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_timetable_entry_conflicts
  BEFORE INSERT OR UPDATE ON public.timetable_entries
  FOR EACH ROW EXECUTE FUNCTION public.validate_timetable_entry_conflicts();

-- -----------------------------------------------------------------------------
-- RPCs: Attendance & Timetable (§8.4)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_attendance(
  p_session_id uuid,
  p_class_id uuid,
  p_section_id uuid,
  p_attendance_date date,
  p_entries jsonb,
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

  IF NOT (public.is_admin() OR public.has_role('principal') OR public.is_teacher_for_section(p_section_id, p_session_id)) THEN
    RAISE EXCEPTION 'Forbidden: you are not assigned to this section.';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_att_session_id
    FROM public.attendance_sessions
    WHERE idempotency_key = p_idempotency_key;

    IF v_att_session_id IS NOT NULL THEN
      RETURN jsonb_build_object('attendance_session_id', v_att_session_id, 'status', 'already_synced', 'saved_count', 0, 'conflicts', '[]'::jsonb);
    END IF;
  END IF;

  INSERT INTO public.attendance_sessions (
    school_id, session_id, class_id, section_id, attendance_date, marked_by, status, idempotency_key
  ) VALUES (
    v_school_id, p_session_id, p_class_id, p_section_id, p_attendance_date, v_profile_id, 'submitted', p_idempotency_key
  )
  ON CONFLICT (section_id, attendance_date)
  DO UPDATE SET updated_at = timezone('utc', now()), marked_by = v_profile_id
  RETURNING id INTO v_att_session_id;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
    SELECT * INTO v_enrollment
    FROM public.student_enrollments
    WHERE id = (v_entry ->> 'enrollment_id')::uuid
      AND section_id = p_section_id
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
    jsonb_build_object('section_id', p_section_id, 'date', p_attendance_date, 'saved', v_saved, 'conflicts', jsonb_array_length(v_conflicts))
  );

  RETURN jsonb_build_object(
    'attendance_session_id', v_att_session_id,
    'status', CASE WHEN jsonb_array_length(v_conflicts) > 0 THEN 'partial_conflict' ELSE 'synced' END,
    'saved_count', v_saved,
    'conflicts', v_conflicts
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_attendance(
  p_attendance_id uuid,
  p_new_status public.attendance_status,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_att public.student_attendance;
  v_corr_id uuid;
BEGIN
  SELECT * INTO v_att FROM public.student_attendance WHERE id = p_attendance_id FOR UPDATE;
  IF v_att.id IS NULL THEN
    RAISE EXCEPTION 'Attendance record not found.';
  END IF;

  IF v_att.school_id <> public.current_school_id() THEN
    RAISE EXCEPTION 'Forbidden: cross-school operation.';
  END IF;

  IF public.has_permission('attendance.approve_correction') THEN
    INSERT INTO public.attendance_corrections (
      school_id, attendance_id, old_status, new_status, reason, status, requested_by, approved_by, reviewed_at
    ) VALUES (
      v_att.school_id, v_att.id, v_att.status, p_new_status, p_reason, 'approved',
      public.current_profile_id(), public.current_profile_id(), timezone('utc', now())
    ) RETURNING id INTO v_corr_id;

    UPDATE public.student_attendance
    SET status = p_new_status,
        version = version + 1,
        marked_by = public.current_profile_id()
    WHERE id = v_att.id;

    PERFORM public.write_audit_log('attendance.corrected', 'student_attendance', v_att.id,
      jsonb_build_object('old_status', v_att.status, 'new_status', p_new_status, 'reason', p_reason));

    RETURN jsonb_build_object('mode', 'applied', 'correction_id', v_corr_id);
  ELSIF public.has_permission('attendance.edit') THEN
    INSERT INTO public.attendance_corrections (
      school_id, attendance_id, old_status, new_status, reason, status, requested_by
    ) VALUES (
      v_att.school_id, v_att.id, v_att.status, p_new_status, p_reason, 'pending', public.current_profile_id()
    ) RETURNING id INTO v_corr_id;

    RETURN jsonb_build_object('mode', 'pending_approval', 'correction_id', v_corr_id);
  ELSE
    RAISE EXCEPTION 'Forbidden: insufficient permission to edit attendance.';
  END IF;
END;
$$;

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
    AND (public.is_admin() OR public.has_role('principal') OR public.is_teacher_for_section(se.section_id));

  RETURN v_result;
END;
$$;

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
        OR public.is_teacher_for_section(se.section_id)
        OR public.is_parent_of(sa.student_id)
        OR public.is_student_self(sa.student_id)
      )
    GROUP BY sa.student_id, s.first_name, s.last_name, s.admission_number
    ORDER BY s.first_name, s.last_name
  ) t;

  RETURN jsonb_build_object('year', p_year, 'month', p_month, 'records', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.check_timetable_conflicts(
  p_session_id uuid,
  p_day_of_week int,
  p_period_id uuid,
  p_teacher_id uuid,
  p_room_number text DEFAULT NULL,
  p_exclude_entry_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT jsonb_build_object(
    'teacher_conflict', EXISTS (
      SELECT 1 FROM public.timetable_entries te
      JOIN public.timetables t ON t.id = te.timetable_id
      WHERE t.session_id = p_session_id AND t.day_of_week = p_day_of_week
        AND te.period_id = p_period_id AND te.teacher_id = p_teacher_id
        AND te.id <> COALESCE(p_exclude_entry_id, '00000000-0000-0000-0000-000000000000'::uuid)
    ),
    'room_conflict', (
      p_room_number IS NOT NULL AND trim(p_room_number) <> '' AND EXISTS (
        SELECT 1 FROM public.timetable_entries te
        JOIN public.timetables t ON t.id = te.timetable_id
        WHERE t.session_id = p_session_id AND t.day_of_week = p_day_of_week
          AND te.period_id = p_period_id
          AND lower(trim(te.room_number)) = lower(trim(p_room_number))
          AND te.id <> COALESCE(p_exclude_entry_id, '00000000-0000-0000-0000-000000000000'::uuid)
      )
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.current_staff_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_for_section(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_for_subject(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_attendance(uuid, uuid, uuid, date, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_attendance(uuid, public.attendance_status, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_daily_attendance(date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_monthly_attendance(int, int, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_timetable_conflicts(uuid, int, uuid, uuid, text, uuid) TO authenticated;
