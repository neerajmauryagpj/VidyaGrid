-- =============================================================================
-- VidyaGrid School ERP — Migration 0024:
--   Universal immutable change log (audit_logs) across EVERY module table.
--   Captures INSERT / UPDATE (field-level old -> new diff) / DELETE with
--   actor profile, school_id, entity, entity_id, and smart readable summary.
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_audit_logs_school_entity_created
  ON public.audit_logs(school_id, entity, created_at DESC);

-- Helper: strip sensitive / noisy columns from JSON snapshots
CREATE OR REPLACE FUNCTION public.audit_sanitize_json(p_row jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    p_row - ARRAY[
      'password',
      'password_hash',
      'token',
      'secret',
      'encrypted_password',
      'updated_at',
      'created_at'
    ],
    '{}'::jsonb
  );
$$;

-- Generic trigger function recording every INSERT / UPDATE / DELETE into audit_logs
CREATE OR REPLACE FUNCTION public.log_module_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_diff jsonb := '{}'::jsonb;
  v_school_id uuid := NULL;
  v_user_id uuid := NULL;
  v_entity_id uuid := NULL;
  v_action text;
  v_summary text := NULL;
  v_key text;
  v_old_val jsonb;
  v_new_val jsonb;
  v_ref_row jsonb;
  v_role_name text;
  v_perm_code text;
  v_person_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_new := public.audit_sanitize_json(to_jsonb(NEW));
    v_ref_row := v_new;
    v_action := TG_TABLE_NAME || '.created';
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := public.audit_sanitize_json(to_jsonb(OLD));
    v_new := public.audit_sanitize_json(to_jsonb(NEW));
    v_ref_row := v_new;
    v_action := TG_TABLE_NAME || '.updated';

    -- Compute exact changed fields diff (old -> new)
    FOR v_key IN
      SELECT DISTINCT k
      FROM (
        SELECT jsonb_object_keys(v_old) AS k
        UNION
        SELECT jsonb_object_keys(v_new) AS k
      ) keys
    LOOP
      v_old_val := v_old -> v_key;
      v_new_val := v_new -> v_key;
      IF v_old_val IS DISTINCT FROM v_new_val THEN
        v_diff := v_diff || jsonb_build_object(
          v_key,
          jsonb_build_object('old', v_old_val, 'new', v_new_val)
        );
      END IF;
    END LOOP;

    -- Skip no-op updates (e.g. only updated_at touched)
    IF v_diff = '{}'::jsonb THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_old := public.audit_sanitize_json(to_jsonb(OLD));
    v_ref_row := v_old;
    v_action := TG_TABLE_NAME || '.deleted';
  END IF;

  -- Resolve school_id safely
  BEGIN
    IF v_ref_row ? 'school_id' AND NULLIF(v_ref_row->>'school_id', '') IS NOT NULL THEN
      v_school_id := (v_ref_row->>'school_id')::uuid;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_school_id := NULL;
  END;

  IF v_school_id IS NULL THEN
    BEGIN
      v_school_id := public.current_school_id();
    EXCEPTION WHEN OTHERS THEN
      v_school_id := NULL;
    END;
  END IF;

  -- Fallback school_id for user-level tables without direct school_id
  IF v_school_id IS NULL AND TG_TABLE_NAME IN ('user_roles', 'user_permissions') AND NULLIF(v_ref_row->>'user_id', '') IS NOT NULL THEN
    SELECT p.school_id INTO v_school_id
    FROM public.profiles p
    WHERE p.id = (v_ref_row->>'user_id')::uuid;
  END IF;

  -- Resolve actor profile id (NULL for system/cron/migrations)
  BEGIN
    v_user_id := public.current_profile_id();
  EXCEPTION WHEN OTHERS THEN
    v_user_id := NULL;
  END;

  -- Resolve entity_id safely
  BEGIN
    IF v_ref_row ? 'id' AND NULLIF(v_ref_row->>'id', '') IS NOT NULL THEN
      v_entity_id := (v_ref_row->>'id')::uuid;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_entity_id := NULL;
  END;

  -- Build smart human-readable summary for key tables
  BEGIN
    IF TG_TABLE_NAME = 'role_permissions' THEN
      SELECT display_name INTO v_role_name FROM public.roles WHERE id = (v_ref_row->>'role_id')::uuid;
      SELECT code INTO v_perm_code FROM public.permissions WHERE id = (v_ref_row->>'permission_id')::uuid;
      v_summary := COALESCE(v_role_name, 'Role') || ' · ' || COALESCE(v_perm_code, 'permission') || ' → ' || UPPER(COALESCE(v_ref_row->>'effect', TG_OP));
    ELSIF TG_TABLE_NAME = 'user_permissions' THEN
      SELECT full_name INTO v_person_name FROM public.profiles WHERE id = (v_ref_row->>'user_id')::uuid;
      SELECT code INTO v_perm_code FROM public.permissions WHERE id = (v_ref_row->>'permission_id')::uuid;
      v_summary := COALESCE(v_person_name, 'User') || ' · ' || COALESCE(v_perm_code, 'permission') || ' → ' || UPPER(COALESCE(v_ref_row->>'effect', TG_OP));
    ELSIF TG_TABLE_NAME = 'user_roles' THEN
      SELECT full_name INTO v_person_name FROM public.profiles WHERE id = (v_ref_row->>'user_id')::uuid;
      SELECT display_name INTO v_role_name FROM public.roles WHERE id = (v_ref_row->>'role_id')::uuid;
      v_summary := COALESCE(v_person_name, 'User') || ' → ' || COALESCE(v_role_name, 'Role');
    ELSIF TG_TABLE_NAME = 'students' THEN
      v_summary := trim(COALESCE(v_ref_row->>'first_name', '') || ' ' || COALESCE(v_ref_row->>'last_name', ''))
        || CASE WHEN COALESCE(v_ref_row->>'admission_number', '') <> '' THEN ' (' || (v_ref_row->>'admission_number') || ')' ELSE '' END;
    ELSIF TG_TABLE_NAME = 'staff' THEN
      v_summary := COALESCE(v_ref_row->>'name', 'Staff')
        || CASE WHEN COALESCE(v_ref_row->>'employee_code', '') <> '' THEN ' (' || (v_ref_row->>'employee_code') || ')' ELSE '' END;
    ELSIF TG_TABLE_NAME = 'school_settings' THEN
      v_summary := COALESCE(v_ref_row->>'setting_key', 'Setting');
    ELSIF TG_TABLE_NAME IN ('classes', 'sections', 'subjects', 'departments', 'designations', 'academic_sessions', 'examinations', 'fee_structures', 'transport_routes', 'inventory_items', 'leave_types') THEN
      v_summary := NULLIF(trim(COALESCE(v_ref_row->>'name', '')), '');
    ELSIF TG_TABLE_NAME IN ('homework', 'announcements', 'holidays', 'books', 'expenses') THEN
      v_summary := NULLIF(trim(COALESCE(v_ref_row->>'title', '')), '');
    ELSIF TG_TABLE_NAME = 'profiles' THEN
      v_summary := COALESCE(v_ref_row->>'full_name', v_ref_row->>'email', 'Profile');
    ELSIF TG_TABLE_NAME = 'staff_attendance' THEN
      SELECT name INTO v_person_name FROM public.staff WHERE id = (v_ref_row->>'staff_id')::uuid;
      v_summary := COALESCE(v_person_name, 'Staff') || ' · ' || COALESCE(v_ref_row->>'attendance_date', '') || ' (' || COALESCE(v_ref_row->>'status', '') || ')';
    ELSIF TG_TABLE_NAME = 'student_attendance' THEN
      SELECT trim(first_name || ' ' || last_name) INTO v_person_name FROM public.students WHERE id = (v_ref_row->>'student_id')::uuid;
      v_summary := COALESCE(v_person_name, 'Student') || ' · ' || COALESCE(v_ref_row->>'attendance_date', '') || ' (' || COALESCE(v_ref_row->>'status', '') || ')';
    ELSIF TG_TABLE_NAME = 'leave_applications' THEN
      SELECT name INTO v_person_name FROM public.staff WHERE id = (v_ref_row->>'staff_id')::uuid;
      v_summary := COALESCE(v_person_name, 'Staff') || ' · ' || COALESCE(v_ref_row->>'from_date', '') || ' → ' || COALESCE(v_ref_row->>'to_date', '') || ' (' || COALESCE(v_ref_row->>'status', '') || ')';
    ELSIF TG_TABLE_NAME = 'fee_invoices' THEN
      v_summary := COALESCE(v_ref_row->>'invoice_number', 'Invoice') || ' (' || COALESCE(v_ref_row->>'status', '') || ')';
    ELSIF TG_TABLE_NAME = 'payments' THEN
      v_summary := COALESCE(v_ref_row->>'receipt_number', 'Payment') || ' · ' || COALESCE(v_ref_row->>'amount', '');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_summary := NULL;
  END;

  -- Insert immutable audit row (never let audit error break business write)
  BEGIN
    INSERT INTO public.audit_logs (
      school_id,
      user_id,
      action,
      entity,
      entity_id,
      metadata
    )
    VALUES (
      v_school_id,
      v_user_id,
      v_action,
      TG_TABLE_NAME,
      v_entity_id,
      CASE
        WHEN TG_OP = 'INSERT' THEN jsonb_build_object(
          'operation', 'INSERT',
          'summary', v_summary,
          'new_data', v_new
        )
        WHEN TG_OP = 'UPDATE' THEN jsonb_build_object(
          'operation', 'UPDATE',
          'summary', v_summary,
          'changed_fields', v_diff
        )
        ELSE jsonb_build_object(
          'operation', 'DELETE',
          'summary', v_summary,
          'old_data', v_old
        )
      END
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Attach universal audit trigger to every core module table (if present)
DO $$
DECLARE
  v_tables text[] := ARRAY[
    -- School, Config & RBAC
    'schools', 'school_settings', 'academic_sessions', 'holidays',
    'departments', 'designations',
    'profiles', 'user_roles', 'role_permissions', 'user_permissions',
    -- Academics & Admissions
    'classes', 'sections', 'subjects', 'class_subjects', 'class_teachers',
    'admission_enquiries', 'admission_applications',
    -- Students & Guardians
    'students', 'student_enrollments', 'guardians', 'student_guardians',
    -- Staff, Attendance, Leaves & Payroll
    'staff', 'teacher_assignments', 'staff_attendance',
    'leave_types', 'leave_applications', 'payroll_records',
    -- Student Attendance & Timetable
    'student_attendance', 'attendance_corrections',
    'timetable_periods', 'timetables', 'timetable_entries',
    -- Fees & Finance
    'fee_structures', 'fee_invoices', 'payments', 'payment_refunds', 'expenses',
    -- Exams & Homework
    'examinations', 'exam_subjects', 'exam_marks', 'report_cards',
    'homework', 'homework_submissions',
    -- Library, Transport, Notices & Inventory
    'books', 'book_issues', 'transport_routes', 'vehicles', 'drivers',
    'announcements', 'inventory_items'
  ];
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%I ON public.%I;', v_tbl, v_tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.log_module_change();',
        v_tbl,
        v_tbl
      );
    END IF;
  END LOOP;
END;
$$;
