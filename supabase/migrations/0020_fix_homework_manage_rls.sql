-- =============================================================================
-- VidyaGrid School ERP — Migration 0020: Fix Homework Manage RLS Policy
-- =============================================================================
-- Ensures principals and linked teachers can edit/delete homework rows cleanly
-- without triggering silent 0-row updates (PostgREST PGRST116).

DROP POLICY IF EXISTS homework_manage ON public.homework;
CREATE POLICY homework_manage ON public.homework FOR ALL TO authenticated
  USING (
    school_id = public.current_school_id()
    AND public.has_permission('homework.manage')
    AND (
      public.is_admin()
      OR public.has_role('principal')
      OR teacher_id = public.current_staff_id()
    )
  )
  WITH CHECK (
    school_id = public.current_school_id()
    AND public.has_permission('homework.manage')
  );
