-- =============================================================================
-- VidyaGrid School ERP — Migration 0012:
--   1. Make student_enrollments.section_id optional (nullable)
--   2. Auto-generate sequential roll_number on enrollment & promotion
-- =============================================================================

ALTER TABLE public.student_enrollments
  ALTER COLUMN section_id DROP NOT NULL;

-- Replace convert_application_to_student: section is optional, roll_number auto-generated
CREATE OR REPLACE FUNCTION public.convert_application_to_student(
  p_application_id uuid,
  p_section_id uuid DEFAULT NULL,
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
  v_roll_no text;
  v_seq_key text;
  v_next_roll bigint;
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

  -- Section is optional: only validate when caller supplies one
  IF p_section_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = p_section_id AND class_id = v_app.class_id) THEN
      RAISE EXCEPTION 'Selected section does not belong to the applied class.';
    END IF;
  END IF;

  v_admission_no := public.next_document_number(v_app.school_id, 'admission_number', 'VG-ADM-');

  -- Auto-generate sequential roll number per (session, class) when not provided
  IF p_roll_number IS NULL OR trim(p_roll_number) = '' THEN
    v_seq_key := 'roll_' || v_app.session_id::text || '_' || v_app.class_id::text;
    INSERT INTO public.document_sequences (school_id, sequence_key, prefix, last_value, padding)
    VALUES (v_app.school_id, v_seq_key, '', 1, 2)
    ON CONFLICT (school_id, sequence_key)
    DO UPDATE SET
      last_value = public.document_sequences.last_value + 1,
      updated_at = timezone('utc', now())
    RETURNING last_value INTO v_next_roll;

    v_roll_no := lpad(v_next_roll::text, 2, '0');
  ELSE
    v_roll_no := trim(p_roll_number);
  END IF;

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
    v_app.school_id, v_student_id, v_app.session_id, v_app.class_id, p_section_id, v_roll_no, 'active'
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
    jsonb_build_object(
      'application_id', v_app.id,
      'admission_number', v_admission_no,
      'roll_number', v_roll_no,
      'enrollment_id', v_enrollment_id,
      'section_id', p_section_id
    )
  );

  RETURN jsonb_build_object(
    'student_id', v_student_id,
    'guardian_id', v_guardian_id,
    'enrollment_id', v_enrollment_id,
    'admission_number', v_admission_no,
    'roll_number', v_roll_no
  );
END;
$$;

-- Also make target section optional & auto-generate roll_number on promotion
CREATE OR REPLACE FUNCTION public.promote_students(
  p_student_ids uuid[],
  p_from_session_id uuid,
  p_to_session_id uuid,
  p_to_class_id uuid,
  p_to_section_id uuid DEFAULT NULL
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
  v_seq_key text;
  v_next_roll bigint;
  v_roll_no text;
BEGIN
  IF NOT public.has_permission('students.update') THEN
    RAISE EXCEPTION 'Forbidden: insufficient permissions to promote students.';
  END IF;

  IF p_from_session_id = p_to_session_id THEN
    RAISE EXCEPTION 'Target session must differ from source session.';
  END IF;

  IF p_to_section_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.sections WHERE id = p_to_section_id AND class_id = p_to_class_id AND school_id = v_school_id) THEN
      RAISE EXCEPTION 'Target section does not belong to target class.';
    END IF;
  END IF;

  v_seq_key := 'roll_' || p_to_session_id::text || '_' || p_to_class_id::text;

  FOREACH v_sid IN ARRAY p_student_ids LOOP
    SELECT * INTO v_old
    FROM public.student_enrollments
    WHERE student_id = v_sid AND session_id = p_from_session_id AND school_id = v_school_id
    FOR UPDATE;

    IF v_old.id IS NULL THEN
      CONTINUE;
    END IF;

    UPDATE public.student_enrollments SET status = 'promoted' WHERE id = v_old.id;

    INSERT INTO public.document_sequences (school_id, sequence_key, prefix, last_value, padding)
    VALUES (v_school_id, v_seq_key, '', 1, 2)
    ON CONFLICT (school_id, sequence_key)
    DO UPDATE SET
      last_value = public.document_sequences.last_value + 1,
      updated_at = timezone('utc', now())
    RETURNING last_value INTO v_next_roll;
    v_roll_no := lpad(v_next_roll::text, 2, '0');

    INSERT INTO public.student_enrollments (school_id, student_id, session_id, class_id, section_id, roll_number, status)
    VALUES (v_school_id, v_sid, p_to_session_id, p_to_class_id, p_to_section_id, v_roll_no, 'active')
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
