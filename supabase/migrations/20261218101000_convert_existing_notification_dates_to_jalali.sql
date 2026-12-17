-- Convert dates already stored in notification bodies to the Jalali calendar.
-- This also updates queued Bale deliveries because the worker reads the current
-- notification body when it claims a delivery.

CREATE OR REPLACE FUNCTION private.convert_iso_dates_to_jalali(p_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path TO ''
AS $function$
DECLARE
  v_result text := p_text;
  v_match text;
BEGIN
  FOR v_match IN
    SELECT matches[1]
    FROM regexp_matches(p_text, '([0-9]{4}-[0-9]{2}-[0-9]{2})', 'g') AS matches
  LOOP
    v_result := replace(
      v_result,
      v_match,
      private.to_jalali_date(to_date(v_match, 'YYYY-MM-DD'))
    );
  END LOOP;
  RETURN v_result;
END;
$function$;

UPDATE public.notifications
SET body = private.convert_iso_dates_to_jalali(body)
WHERE body ~ '[0-9]{4}-[0-9]{2}-[0-9]{2}';

REVOKE ALL ON FUNCTION private.convert_iso_dates_to_jalali(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.convert_iso_dates_to_jalali(text) TO service_role;
