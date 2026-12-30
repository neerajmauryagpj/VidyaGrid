-- =============================================================================
-- VidyaGrid School ERP — Migration 0003: Academics, Admissions & Students
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Academic Structure Tables (§6.6 core)
-- -----------------------------------------------------------------------------
CREATE TABLE public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  code text,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_class_name UNIQUE (school_id, name)
);

CREATE TABLE public.sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  name text NOT NULL,
  room_number text,
  capacity int CHECK (capacity IS NULL OR capacity > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_section_per_class UNIQUE (class_id, name)
);

CREATE TABLE public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  code text NOT NULL,
  is_optional boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_subject_code UNIQUE (school_id, code)
);

CREATE TABLE public.class_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  weekly_periods int NOT NULL DEFAULT 5 CHECK (weekly_periods >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_class_subject_session UNIQUE (class_id, subject_id, session_id)
);

-- -----------------------------------------------------------------------------
-- Admissions & Student Tables (§6.4)
-- Student identity (students) is strictly separate from enrollment history!
-- -----------------------------------------------------------------------------
CREATE TABLE public.admission_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_name text NOT NULL,
  guardian_name text NOT NULL,
  phone text NOT NULL,
  email text,
  desired_class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  source text,
  notes text,
  follow_up_date date,
  status public.enquiry_status NOT NULL DEFAULT 'new',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.admission_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  enquiry_id uuid REFERENCES public.admission_enquiries(id) ON DELETE SET NULL,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  application_number text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  dob date NOT NULL,
  gender public.gender_type NOT NULL,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  guardian_name text NOT NULL,
  guardian_relationship text NOT NULL DEFAULT 'parent',
  guardian_phone text NOT NULL,
  guardian_email text,
  address text,
  previous_school text,
  documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  status public.application_status NOT NULL DEFAULT 'new',
  review_notes text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  enrolled_student_id uuid,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_application_number UNIQUE (school_id, application_number)
);

CREATE TABLE public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  admission_number text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  dob date NOT NULL,
  gender public.gender_type NOT NULL,
  blood_group text,
  phone text,
  email text,
  address text,
  city text,
  state text,
  postal_code text,
  emergency_contact_name text,
  emergency_contact_phone text,
  photo_path text,
  admission_date date NOT NULL DEFAULT CURRENT_DATE,
  status public.enrollment_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_student_admission_number UNIQUE (school_id, admission_number)
);

ALTER TABLE public.admission_applications
  ADD CONSTRAINT fk_application_enrolled_student
  FOREIGN KEY (enrolled_student_id) REFERENCES public.students(id) ON DELETE RESTRICT;

CREATE TABLE public.guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  phone text NOT NULL,
  email text,
  occupation text,
  address text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.student_guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  guardian_id uuid NOT NULL REFERENCES public.guardians(id) ON DELETE RESTRICT,
  relationship text NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  can_pickup boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_student_guardian UNIQUE (student_id, guardian_id)
);

CREATE TABLE public.student_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  document_type text NOT NULL,
  title text,
  file_path text NOT NULL,
  mime_type text,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.student_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE RESTRICT,
  roll_number text,
  status public.enrollment_status NOT NULL DEFAULT 'active',
  enrolled_at date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_student_session_enrollment UNIQUE (student_id, session_id)
);

CREATE TABLE public.student_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  from_session_id uuid REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  to_session_id uuid REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  from_class_id uuid REFERENCES public.classes(id) ON DELETE RESTRICT,
  from_section_id uuid REFERENCES public.sections(id) ON DELETE RESTRICT,
  to_class_id uuid REFERENCES public.classes(id) ON DELETE RESTRICT,
  to_section_id uuid REFERENCES public.sections(id) ON DELETE RESTRICT,
  transfer_type text NOT NULL CHECK (transfer_type IN ('section_change', 'promotion', 'transfer_out', 'withdrawal')),
  reason text,
  transfer_date date NOT NULL DEFAULT CURRENT_DATE,
  processed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Indexes
CREATE INDEX idx_classes_school_order ON public.classes(school_id, sort_order);
CREATE INDEX idx_sections_class ON public.sections(class_id);
CREATE INDEX idx_class_subjects_session ON public.class_subjects(session_id, class_id);
CREATE INDEX idx_enquiries_school_status ON public.admission_enquiries(school_id, status);
CREATE INDEX idx_applications_school_status ON public.admission_applications(school_id, status);
CREATE INDEX idx_students_school_status ON public.students(school_id, status);
CREATE INDEX idx_students_name ON public.students(school_id, lower(first_name), lower(last_name));
CREATE INDEX idx_student_guardians_guardian ON public.student_guardians(guardian_id);
CREATE INDEX idx_student_guardians_student ON public.student_guardians(student_id);
CREATE INDEX idx_enrollments_session_class_section ON public.student_enrollments(session_id, class_id, section_id);
CREATE INDEX idx_enrollments_student ON public.student_enrollments(student_id);
CREATE INDEX idx_student_docs_student ON public.student_documents(student_id);

-- Triggers
CREATE TRIGGER trg_classes_updated_at BEFORE UPDATE ON public.classes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_sections_updated_at BEFORE UPDATE ON public.sections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_subjects_updated_at BEFORE UPDATE ON public.subjects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_enquiries_updated_at BEFORE UPDATE ON public.admission_enquiries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_applications_updated_at BEFORE UPDATE ON public.admission_applications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_students_updated_at BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_guardians_updated_at BEFORE UPDATE ON public.guardians FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_enrollments_updated_at BEFORE UPDATE ON public.student_enrollments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Parent & Student Ownership Helper Functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_parent_of(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.student_guardians sg
    JOIN public.guardians g ON g.id = sg.guardian_id
    WHERE sg.student_id = p_student_id
      AND g.profile_id = public.current_profile_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_student_self(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = p_student_id
      AND s.profile_id = public.current_profile_id()
  );
$$;

-- -----------------------------------------------------------------------------
-- RPC: convert_application_to_student (atomic, no duplication)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.convert_application_to_student(
  p_application_id uuid,
  p_section_id uuid,
  p_roll_number text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_app public.admission_applications;
  v_student_id uuid;
  v_guardian_id uuid;
  v_enrollment_id uuid;
  v_admission_no text;
BEGIN
  IF NOT (public.has_permission('students.create') OR public.has_permission('admissions.manage')) THEN
    RAISE EXCEPTION 'Forbidden: insufficient permissions to enroll student.';
  END IF;

  SELECT * INTO v_app
  FROM public.admission_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF v_app.id IS NULL THEN
    RAISE EXCEPTION 'Admission application not found.';
  END IF;

  IF v_app.school_id <> public.current_school_id() THEN
    RAISE EXCEPTION 'Forbidden: cross-school operation.';
  END IF;

  IF v_app.status = 'enrolled' AND v_app.enrolled_student_id IS NOT NULL THEN
    RAISE EXCEPTION 'Application has already been enrolled.';
  END IF;

  IF v_app.status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved applications can be converted to students.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = p_section_id AND class_id = v_app.class_id) THEN
    RAISE EXCEPTION 'Selected section does not belong to the applied class.';
  END IF;

  v_admission_no := public.next_document_number(v_app.school_id, 'admission_number', 'VG-ADM-');

  INSERT INTO public.students (
    school_id, admission_number, first_name, last_name, dob, gender, address, admission_date, status
  ) VALUES (
    v_app.school_id, v_admission_no, v_app.first_name, v_app.last_name, v_app.dob, v_app.gender, v_app.address, CURRENT_DATE, 'active'
  ) RETURNING id INTO v_student_id;

  -- Reuse existing guardian record by phone within the same school if present
  SELECT id INTO v_guardian_id
  FROM public.guardians
  WHERE school_id = v_app.school_id AND phone = v_app.guardian_phone
  LIMIT 1;

  IF v_guardian_id IS NULL THEN
    INSERT INTO public.guardians (school_id, full_name, phone, email, address)
    VALUES (v_app.school_id, v_app.guardian_name, v_app.guardian_phone, v_app.guardian_email, v_app.address)
    RETURNING id INTO v_guardian_id;
  END IF;

  INSERT INTO public.student_guardians (student_id, guardian_id, relationship, is_primary)
  VALUES (v_student_id, v_guardian_id, v_app.guardian_relationship, true);

  INSERT INTO public.student_enrollments (
    school_id, student_id, session_id, class_id, section_id, roll_number, status
  ) VALUES (
    v_app.school_id, v_student_id, v_app.session_id, v_app.class_id, p_section_id, p_roll_number, 'active'
  ) RETURNING id INTO v_enrollment_id;

  UPDATE public.admission_applications
  SET status = 'enrolled',
      enrolled_student_id = v_student_id,
      reviewed_by = COALESCE(reviewed_by, public.current_profile_id()),
      reviewed_at = COALESCE(reviewed_at, timezone('utc', now()))
  WHERE id = v_app.id;

  IF v_app.enquiry_id IS NOT NULL THEN
    UPDATE public.admission_enquiries SET status = 'converted' WHERE id = v_app.enquiry_id;
  END IF;

  PERFORM public.write_audit_log(
    'application.enrolled',
    'students',
    v_student_id,
    jsonb_build_object('application_id', v_app.id, 'admission_number', v_admission_no, 'enrollment_id', v_enrollment_id)
  );

  RETURN jsonb_build_object(
    'student_id', v_student_id,
    'guardian_id', v_guardian_id,
    'enrollment_id', v_enrollment_id,
    'admission_number', v_admission_no
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: promote_students (preserves student identity & enrollment history)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.promote_students(
  p_student_ids uuid[],
  p_from_session_id uuid,
  p_to_session_id uuid,
  p_to_class_id uuid,
  p_to_section_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_sid uuid;
  v_old public.student_enrollments;
  v_promoted int := 0;
BEGIN
  IF NOT public.has_permission('students.update') THEN
    RAISE EXCEPTION 'Forbidden: insufficient permissions to promote students.';
  END IF;

  IF p_from_session_id = p_to_session_id THEN
    RAISE EXCEPTION 'Target session must differ from source session.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = p_to_section_id AND class_id = p_to_class_id AND school_id = v_school_id) THEN
    RAISE EXCEPTION 'Target section does not belong to target class.';
  END IF;

  FOREACH v_sid IN ARRAY p_student_ids LOOP
    SELECT * INTO v_old
    FROM public.student_enrollments
    WHERE student_id = v_sid AND session_id = p_from_session_id AND school_id = v_school_id
    FOR UPDATE;

    IF v_old.id IS NULL THEN
      CONTINUE;
    END IF;

    UPDATE public.student_enrollments SET status = 'promoted' WHERE id = v_old.id;

    INSERT INTO public.student_enrollments (school_id, student_id, session_id, class_id, section_id, status)
    VALUES (v_school_id, v_sid, p_to_session_id, p_to_class_id, p_to_section_id, 'active')
    ON CONFLICT (student_id, session_id) DO NOTHING;

    INSERT INTO public.student_transfers (
      school_id, student_id, from_session_id, to_session_id,
      from_class_id, from_section_id, to_class_id, to_section_id,
      transfer_type, processed_by
    ) VALUES (
      v_school_id, v_sid, p_from_session_id, p_to_session_id,
      v_old.class_id, v_old.section_id, p_to_class_id, p_to_section_id,
      'promotion', public.current_profile_id()
    );

    v_promoted := v_promoted + 1;
  END LOOP;

  PERFORM public.write_audit_log(
    'students.promoted',
    'student_enrollments',
    NULL,
    jsonb_build_object('count', v_promoted, 'from_session', p_from_session_id, 'to_session', p_to_session_id, 'to_class', p_to_class_id)
  );

  RETURN jsonb_build_object('promoted_count', v_promoted);
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_parent_of(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_self(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.convert_application_to_student(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_students(uuid[], uuid, uuid, uuid, uuid) TO authenticated;
