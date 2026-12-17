-- Convert all date-bearing meeting notifications to the Persian (Jalali) calendar.
-- The helper is private and is used by notification-producing SECURITY DEFINER functions.

CREATE OR REPLACE FUNCTION private.to_jalali_date(p_date date)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path TO ''
AS $function$
DECLARE
  gy integer;
  gm integer;
  gd integer;
  jy integer;
  jm integer;
  jd integer;
  gy2 integer;
  days integer;
  g_d_m integer[] := ARRAY[0,31,59,90,120,151,181,212,243,273,304,334];
BEGIN
  gy := extract(year FROM p_date)::integer;
  gm := extract(month FROM p_date)::integer;
  gd := extract(day FROM p_date)::integer;

  IF gy > 1600 THEN
    jy := 979;
    gy := gy - 1600;
  ELSE
    jy := 0;
    gy := gy - 621;
  END IF;

  gy2 := CASE WHEN gm > 2 THEN gy + 1 ELSE gy END;
  days := 365 * gy
    + ((gy2 + 3) / 4)
    - ((gy2 + 99) / 100)
    + ((gy2 + 399) / 400)
    - 80 + gd + g_d_m[gm];

  jy := jy + 33 * (days / 12053);
  days := days % 12053;
  jy := jy + 4 * (days / 1461);
  days := days % 1461;

  IF days > 365 THEN
    jy := jy + ((days - 1) / 365);
    days := (days - 1) % 365;
  END IF;

  IF days < 186 THEN
    jm := 1 + (days / 31);
    jd := 1 + (days % 31);
  ELSE
    jm := 7 + ((days - 186) / 30);
    jd := 1 + ((days - 186) % 30);
  END IF;

  RETURN lpad(jy::text, 4, '0') || '/' ||
         lpad(jm::text, 2, '0') || '/' ||
         lpad(jd::text, 2, '0');
END;
$function$;

DO $migration$
DECLARE
  v record;
  v_definition text;
  v_updated text;
BEGIN
  FOR v IN
    SELECT p.oid, pg_get_functiondef(p.oid) AS definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.prokind = 'f'
      AND n.nspname = 'private'
      AND (
        pg_get_functiondef(p.oid) LIKE '%YYYY-MM-DD%'
        OR pg_get_functiondef(p.oid) LIKE '%p_new_date::text%'
        OR pg_get_functiondef(p.oid) LIKE '%p_meeting_date::text%'
      )
  LOOP
    v_definition := v.definition;
    v_updated := replace(
      v_definition,
      'to_char(NEW.meeting_date, ''YYYY-MM-DD'')',
      'private.to_jalali_date(NEW.meeting_date)'
    );
    v_updated := replace(
      v_updated,
      'p_new_date::text',
      'private.to_jalali_date(p_new_date)'
    );
    v_updated := replace(
      v_updated,
      'p_meeting_date::text',
      'private.to_jalali_date(p_meeting_date)'
    );

    IF v_updated IS DISTINCT FROM v_definition THEN
      EXECUTE v_updated;
    END IF;
  END LOOP;
END;
$migration$;

REVOKE ALL ON FUNCTION private.to_jalali_date(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.to_jalali_date(date) TO service_role;
