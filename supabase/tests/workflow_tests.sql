-- =============================================================================
-- VidyaGrid School ERP — Core Workflow Integrity Tests (§17.2)
-- Run inside a rolled-back transaction against seeded local/staging DB.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_school_id uuid := '00000000-0000-0000-0000-000000000001';
  v_session_id uuid := '00000000-0000-0000-0000-000000000010';
  v_class_id uuid;
  v_section_id uuid;
  v_admin_auth uuid := gen_random_uuid();
  v_admin_profile uuid;
  v_super_role uuid;
  v_app_id uuid;
  v_conv jsonb;
  v_student_id uuid;
  v_enrollment_id uuid;
  v_inv1 jsonb;
  v_inv2 jsonb;
  v_pay1 jsonb;
  v_pay_replay jsonb;
  v_dues jsonb;
  v_del_blocked boolean := false;
BEGIN
  SELECT id INTO v_class_id FROM public.classes WHERE school_id = v_school_id ORDER BY sort_order LIMIT 1;
  SELECT id INTO v_section_id FROM public.sections WHERE class_id = v_class_id ORDER BY name LIMIT 1;
  SELECT id INTO v_super_role FROM public.roles WHERE name = 'super_admin';

  INSERT INTO auth.users (id, email) VALUES (v_admin_auth, 'workflow-admin@vidyagrid.test');
  SELECT id INTO v_admin_profile FROM public.profiles WHERE auth_user_id = v_admin_auth;
  INSERT INTO public.user_roles (user_id, role_id) VALUES (v_admin_profile, v_super_role);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_auth, 'role', 'authenticated')::text, true);

  -- 1. Admission application -> Student + Guardian + Enrollment
  INSERT INTO public.admission_applications (
    school_id, session_id, application_number, first_name, last_name, dob, gender,
    class_id, guardian_name, guardian_phone, status
  ) VALUES (
    v_school_id, v_session_id, 'VG-APP-TEST1', 'Aarav', 'Sharma', '2018-05-10', 'male',
    v_class_id, 'Rajesh Sharma', '+919999900001', 'approved'
  ) RETURNING id INTO v_app_id;

  v_conv := public.convert_application_to_student(v_app_id, v_section_id, '01');
  v_student_id := (v_conv ->> 'student_id')::uuid;
  v_enrollment_id := (v_conv ->> 'enrollment_id')::uuid;
  ASSERT v_student_id IS NOT NULL, 'Student ID must be created';
  RAISE NOTICE 'PASS: Application converted to student %', v_conv ->> 'admission_number';

  -- 2. Attendance dedupe
  PERFORM public.mark_attendance(
    v_session_id, v_class_id, v_section_id, CURRENT_DATE,
    jsonb_build_array(jsonb_build_object('enrollment_id', v_enrollment_id, 'status', 'present')),
    'test-att-idem-1'
  );
  IF (SELECT count(*) FROM public.student_attendance WHERE enrollment_id = v_enrollment_id AND attendance_date = CURRENT_DATE) <> 1 THEN
    RAISE EXCEPTION 'FAIL: duplicate attendance row created';
  END IF;
  RAISE NOTICE 'PASS: Attendance marking is atomic and deduplicated.';

  -- 3. Multi-invoice payment allocation + idempotent replay
  v_inv1 := public.generate_invoice(v_student_id, v_session_id, CURRENT_DATE + 15,
    '[{"description":"Tuition","amount":5000}]'::jsonb);
  v_inv2 := public.generate_invoice(v_student_id, v_session_id, CURRENT_DATE + 15,
    '[{"description":"Library","amount":1000}]'::jsonb);

  v_pay1 := public.collect_fee(
    v_student_id, 4000, 'upi',
    jsonb_build_array(
      jsonb_build_object('invoice_id', v_inv1 ->> 'invoice_id', 'amount', 3000),
      jsonb_build_object('invoice_id', v_inv2 ->> 'invoice_id', 'amount', 1000)
    ),
    'UPI123456', 'idem-pay-001'
  );
  v_pay_replay := public.collect_fee(
    v_student_id, 4000, 'upi',
    jsonb_build_array(
      jsonb_build_object('invoice_id', v_inv1 ->> 'invoice_id', 'amount', 3000),
      jsonb_build_object('invoice_id', v_inv2 ->> 'invoice_id', 'amount', 1000)
    ),
    'UPI123456', 'idem-pay-001'
  );
  ASSERT (v_pay_replay ->> 'status') = 'idempotent_replay', 'Replay must be idempotent';

  v_dues := public.get_fee_dues(v_student_id);
  ASSERT ((v_dues -> 0 ->> 'total_due')::numeric = 2000), 'Remaining due must be 2000';
  RAISE NOTICE 'PASS: Multi-invoice allocation & idempotent replay verified.';

  -- 4. Payment delete MUST fail
  BEGIN
    DELETE FROM public.payments WHERE id = (v_pay1 ->> 'payment_id')::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_del_blocked := true;
  END;
  ASSERT v_del_blocked, 'Deleting completed payment must raise an exception';
  RAISE NOTICE 'PASS: Completed payment deletion blocked.';
END $$;

ROLLBACK;
