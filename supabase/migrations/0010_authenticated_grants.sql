-- =============================================================================
-- VidyaGrid School ERP — Migration 0010: Least-Privilege Table Grants
--
-- On newer / hardened Supabase projects, newly created public tables may have
-- NO default privileges granted to the `authenticated` role. Without table
-- grants, every Data API query fails with "permission denied for table ...".
--
-- RLS remains enabled on all 84 public tables and enforces every row/action.
-- Sensitive immutable tables receive strictly reduced grants (defense in depth).
-- =============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;

-- Standard authenticated grants across public tables (enforced by RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Defense-in-depth restrictive grants for immutable / server-only tables:
-- 1. payments: NEVER deletable by authenticated clients (§5.9)
REVOKE DELETE ON TABLE public.payments FROM authenticated;
REVOKE TRUNCATE ON TABLE public.payments FROM authenticated;

-- 2. audit_logs: append-only via SECURITY DEFINER write_audit_log()
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.audit_logs FROM authenticated;

-- 3. document_sequences: mutated strictly via SECURITY DEFINER next_document_number()
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.document_sequences FROM authenticated;

-- 4. notification_logs: written strictly server-side by Edge Functions / service_role
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.notification_logs FROM authenticated;

-- Ensure future tables created in public get safe authenticated baseline
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;

-- Ensure service_role retains full access for Edge Functions
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Make sure profiles created without school_id are still visible to super_admin
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR public.is_super_admin()
    OR (
      school_id = public.current_school_id()
      AND (
        public.has_permission('users.manage')
        OR public.has_permission('staff.view')
        OR public.has_permission('students.view')
        OR public.has_permission('library.manage')
      )
    )
  );
