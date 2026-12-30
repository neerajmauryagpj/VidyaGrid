-- =============================================================================
-- VidyaGrid School ERP — RLS & Authorization Verification Tests (§17.1)
-- Run against local or staging database using psql / Supabase CLI inside a
-- rolled-back transaction so test data never pollutes the database.
-- =============================================================================

BEGIN;

-- 1. Verify RLS is ENABLED on every public table
DO $$
DECLARE
  v_unprotected text[];
BEGIN
  SELECT array_agg(tablename)
  INTO v_unprotected
  FROM pg_tables
  WHERE schemaname = 'public'
    AND rowsecurity = false;

  IF v_unprotected IS NOT NULL THEN
    RAISE EXCEPTION 'RLS NOT ENABLED on tables: %', array_to_string(v_unprotected, ', ');
  END IF;
  RAISE NOTICE 'PASS: RLS is enabled on all public tables.';
END $$;

-- 2. Verify NO DELETE policy exists on public.payments (§5.9)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'payments' AND cmd = 'DELETE'
  ) THEN
    RAISE EXCEPTION 'FAIL: payments table must not have a DELETE RLS policy.';
  END IF;
  RAISE NOTICE 'PASS: payments has no DELETE policy.';
END $$;

-- 3. Verify explicit user DENY overrides role ALLOW (§4.2)
DO $$
DECLARE
  v_auth_uid uuid := gen_random_uuid();
  v_profile_id uuid;
  v_teacher_role_id uuid;
  v_perm_id uuid;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_auth_uid, 'rls-deny-test@vidyagrid.test');
  SELECT id INTO v_profile_id FROM public.profiles WHERE auth_user_id = v_auth_uid;
  SELECT id INTO v_teacher_role_id FROM public.roles WHERE name = 'teacher';
  SELECT id INTO v_perm_id FROM public.permissions WHERE code = 'attendance.mark';

  INSERT INTO public.user_roles (user_id, role_id) VALUES (v_profile_id, v_teacher_role_id);
  -- Teacher normally has attendance.mark; add explicit user DENY
  INSERT INTO public.user_permissions (user_id, permission_id, effect, reason)
  VALUES (v_profile_id, v_perm_id, 'deny', 'RLS test override');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_auth_uid, 'role', 'authenticated')::text, true);

  IF public.has_permission('attendance.mark') THEN
    RAISE EXCEPTION 'FAIL: explicit user DENY did not override role ALLOW!';
  END IF;
  IF public.has_permission('fees.collect') THEN
    RAISE EXCEPTION 'FAIL: teacher unexpectedly has fees.collect!';
  END IF;
  IF public.has_permission('payroll.view') THEN
    RAISE EXCEPTION 'FAIL: teacher unexpectedly has payroll.view!';
  END IF;
  RAISE NOTICE 'PASS: explicit DENY overrides role ALLOW; teacher denied fees.collect & payroll.view.';
END $$;

-- 4. Verify School Admin cannot escalate to super_admin
DO $$
DECLARE
  v_admin_auth uuid := gen_random_uuid();
  v_target_auth uuid := gen_random_uuid();
  v_admin_profile uuid;
  v_target_profile uuid;
  v_school_admin_role uuid;
  v_super_admin_role uuid;
  v_blocked boolean := false;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_admin_auth, 'school-admin-test@vidyagrid.test');
  INSERT INTO auth.users (id, email) VALUES (v_target_auth, 'target-test@vidyagrid.test');
  SELECT id INTO v_admin_profile FROM public.profiles WHERE auth_user_id = v_admin_auth;
  SELECT id INTO v_target_profile FROM public.profiles WHERE auth_user_id = v_target_auth;
  SELECT id INTO v_school_admin_role FROM public.roles WHERE name = 'school_admin';
  SELECT id INTO v_super_admin_role FROM public.roles WHERE name = 'super_admin';

  INSERT INTO public.user_roles (user_id, role_id) VALUES (v_admin_profile, v_school_admin_role);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_auth, 'role', 'authenticated')::text, true);

  BEGIN
    INSERT INTO public.user_roles (user_id, role_id) VALUES (v_target_profile, v_super_admin_role);
  EXCEPTION WHEN OTHERS THEN
    v_blocked := true;
  END;

  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: School Admin was allowed to assign super_admin!';
  END IF;
  RAISE NOTICE 'PASS: School Admin blocked from assigning super_admin.';
END $$;

ROLLBACK;
