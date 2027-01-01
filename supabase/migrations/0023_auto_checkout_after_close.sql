-- =============================================================================
-- VidyaGrid School ERP — Migration 0023:
--   Auto check-out staff 15 minutes after configured school close_time.
--   Reads school.timings.close_time from public.school_settings (default 14:00)
--   and school timezone from public.schools (default Asia/Kolkata).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.auto_checkout_staff(
  p_school_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school record;
  v_raw_close text;
  v_close_time time;
  v_tz text;
  v_updated int := 0;
  v_total_updated int := 0;
BEGIN
  FOR v_school IN
    SELECT s.id, COALESCE(NULLIF(trim(s.timezone), ''), 'Asia/Kolkata') AS tz
    FROM public.schools s
    WHERE s.is_active = true
      AND (p_school_id IS NULL OR s.id = p_school_id)
  LOOP
    v_tz := v_school.tz;
    v_raw_close := NULL;

    SELECT ss.setting_value->>'close_time'
      INTO v_raw_close
    FROM public.school_settings ss
    WHERE ss.school_id = v_school.id
      AND ss.setting_key = 'school.timings'
    LIMIT 1;

    -- Parse HH:MM safely; fall back to 14:00 if missing or malformed
    BEGIN
      IF v_raw_close IS NOT NULL AND v_raw_close ~ '^\d{1,2}:\d{2}' THEN
        v_close_time := left(v_raw_close, 5)::time;
      ELSE
        v_close_time := '14:00'::time;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_close_time := '14:00'::time;
    END;

    -- Auto checkout any present/late/half_day row checked in before (close_time + 15 min)
    -- once current time has reached/passed that cutoff.
    UPDATE public.staff_attendance sa
      SET check_out = ((sa.attendance_date::timestamp + v_close_time + interval '15 minutes') AT TIME ZONE v_tz),
          remarks = CASE
            WHEN sa.remarks IS NULL OR trim(sa.remarks) = '' THEN 'Auto checkout (15 min after school close)'
            WHEN sa.remarks ILIKE '%auto checkout%' THEN sa.remarks
            ELSE sa.remarks || ' · Auto checkout (15 min after school close)'
          END,
          updated_at = timezone('utc', now())
    WHERE sa.school_id = v_school.id
      AND sa.status IN ('present', 'late', 'half_day')
      AND sa.check_in IS NOT NULL
      AND sa.check_out IS NULL
      AND now() >= ((sa.attendance_date::timestamp + v_close_time + interval '15 minutes') AT TIME ZONE v_tz)
      AND sa.check_in < ((sa.attendance_date::timestamp + v_close_time + interval '15 minutes') AT TIME ZONE v_tz);

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    v_total_updated := v_total_updated + v_updated;
  END LOOP;

  RETURN v_total_updated;
END;
$$;

-- Safe RPC callable by any authenticated user for their own school.
-- Also returns the school's configured close_time & auto_checkout_time safely
-- without opening raw school_settings SELECT access to non-admin roles.
CREATE OR REPLACE FUNCTION public.sync_my_auto_checkout()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_tz text := 'Asia/Kolkata';
  v_raw_close text;
  v_close_time time := '14:00'::time;
  v_auto_time time;
  v_updated int := 0;
BEGIN
  IF v_school_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized. Please sign in again.';
  END IF;

  SELECT COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata')
    INTO v_tz
  FROM public.schools
  WHERE id = v_school_id;

  SELECT ss.setting_value->>'close_time'
    INTO v_raw_close
  FROM public.school_settings ss
  WHERE ss.school_id = v_school_id
    AND ss.setting_key = 'school.timings'
  LIMIT 1;

  BEGIN
    IF v_raw_close IS NOT NULL AND v_raw_close ~ '^\d{1,2}:\d{2}' THEN
      v_close_time := left(v_raw_close, 5)::time;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_close_time := '14:00'::time;
  END;

  v_auto_time := (v_close_time + interval '15 minutes')::time;
  v_updated := public.auto_checkout_staff(v_school_id);

  RETURN jsonb_build_object(
    'updated_count', v_updated,
    'close_time', to_char(v_close_time, 'HH24:MI'),
    'auto_checkout_time', to_char(v_auto_time, 'HH24:MI'),
    'timezone', v_tz
  );
END;
$$;

REVOKE ALL ON FUNCTION public.auto_checkout_staff(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_my_auto_checkout() TO authenticated;

-- Optional background schedule using pg_cron (silently skipped if extension is unavailable)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'vidyagrid_auto_checkout_staff') THEN
      PERFORM cron.schedule(
        'vidyagrid_auto_checkout_staff',
        '*/5 * * * *',
        $cron$SELECT public.auto_checkout_staff(NULL);$cron$
      );
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Non-fatal: app also triggers sync_my_auto_checkout() on open/refresh
  NULL;
END;
$$;
