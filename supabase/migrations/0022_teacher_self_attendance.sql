-- =============================================================================
-- VidyaGrid School ERP — Migration 0022:
--   Allow teachers (and linked staff) to mark ONLY their own TODAY attendance
--   (check_in / check_out) via a secure SECURITY DEFINER RPC.
--   Prevents modifying past dates, other staff rows, or approved leaves.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.mark_self_staff_attendance(
  p_action text,
  p_remarks text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_profile_id uuid := public.current_profile_id();
  v_school_id uuid := public.current_school_id();
  v_staff_id uuid := public.current_staff_id();
  v_tz text := 'Asia/Kolkata';
  v_today date;
  v_existing public.staff_attendance%ROWTYPE;
  v_leave_count int := 0;
  v_row public.staff_attendance%ROWTYPE;
  v_clean_remarks text := NULLIF(trim(COALESCE(p_remarks, '')), '');
BEGIN
  IF v_profile_id IS NULL OR v_school_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized. Please sign in again.';
  END IF;

  IF v_staff_id IS NULL THEN
    RAISE EXCEPTION 'No staff profile is linked to your account. Ask your administrator to link it in Users.';
  END IF;

  IF p_action NOT IN ('check_in', 'check_out') THEN
    RAISE EXCEPTION 'Invalid attendance action. Expected check_in or check_out.';
  END IF;

  -- Compute today's date in the school's configured timezone
  SELECT COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata')
    INTO v_tz
  FROM public.schools
  WHERE id = v_school_id;

  v_today := (now() AT TIME ZONE v_tz)::date;

  -- Block Sunday weekly off
  IF EXTRACT(ISODOW FROM v_today)::int = 7 THEN
    RAISE EXCEPTION 'Today is a weekly off day (Sunday). Self attendance is disabled.';
  END IF;

  -- Block configured school holidays
  IF EXISTS (
    SELECT 1
    FROM public.holidays h
    WHERE h.school_id = v_school_id
      AND h.holiday_date <= v_today
      AND COALESCE(h.end_date, h.holiday_date) >= v_today
  ) THEN
    RAISE EXCEPTION 'Today is a school holiday. Self attendance is disabled.';
  END IF;

  -- Block if staff member is on approved leave today
  SELECT count(*) INTO v_leave_count
  FROM public.leave_applications la
  WHERE la.school_id = v_school_id
    AND la.staff_id = v_staff_id
    AND la.status = 'approved'
    AND la.from_date <= v_today
    AND la.to_date >= v_today;

  IF v_leave_count > 0 THEN
    RAISE EXCEPTION 'You are on approved leave today. Contact your administrator if you need to override it.';
  END IF;

  SELECT *
    INTO v_existing
  FROM public.staff_attendance sa
  WHERE sa.staff_id = v_staff_id
    AND sa.attendance_date = v_today;

  IF p_action = 'check_in' THEN
    IF v_existing.id IS NOT NULL AND v_existing.check_in IS NOT NULL AND v_existing.status = 'present' THEN
      RAISE EXCEPTION 'You have already checked in for today.';
    END IF;

    INSERT INTO public.staff_attendance (
      school_id,
      staff_id,
      attendance_date,
      status,
      check_in,
      remarks,
      marked_by
    )
    VALUES (
      v_school_id,
      v_staff_id,
      v_today,
      'present',
      now(),
      v_clean_remarks,
      v_profile_id
    )
    ON CONFLICT (staff_id, attendance_date) DO UPDATE
      SET status = 'present',
          check_in = COALESCE(public.staff_attendance.check_in, now()),
          remarks = COALESCE(v_clean_remarks, public.staff_attendance.remarks),
          marked_by = v_profile_id,
          updated_at = timezone('utc', now())
    RETURNING * INTO v_row;

  ELSE
    -- p_action = 'check_out'
    IF v_existing.id IS NULL OR v_existing.status NOT IN ('present', 'late', 'half_day') THEN
      RAISE EXCEPTION 'Please check in first before checking out.';
    END IF;

    IF v_existing.check_out IS NOT NULL THEN
      RAISE EXCEPTION 'You have already checked out for today.';
    END IF;

    UPDATE public.staff_attendance
      SET check_out = now(),
          remarks = COALESCE(v_clean_remarks, remarks),
          updated_at = timezone('utc', now())
    WHERE id = v_existing.id
    RETURNING * INTO v_row;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_self_staff_attendance(text, text) TO authenticated;
