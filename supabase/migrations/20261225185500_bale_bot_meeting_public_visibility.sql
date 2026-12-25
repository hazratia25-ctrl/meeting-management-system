
-- Allow the Bale bot to update the public-calendar visibility flag in the same transaction.
DROP FUNCTION IF EXISTS public.bale_bot_update_meeting(
  text, uuid, date, time without time zone, time without time zone,
  text, text, text, text[]
);

CREATE OR REPLACE FUNCTION public.bale_bot_update_meeting(
  p_chat_id text,
  p_meeting_id uuid,
  p_meeting_date date,
  p_start_time time without time zone,
  p_end_time time without time zone,
  p_subject text,
  p_description text,
  p_location text,
  p_guest_names text[],
  p_is_public boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid;
  v_updated_id uuid;
  v_guest_names text[] := COALESCE(p_guest_names, ARRAY[]::text[]);
BEGIN
  IF p_chat_id IS NULL OR length(p_chat_id) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'شناسه گفت‌وگوی بله معتبر نیست' USING errcode = '22023';
  END IF;

  SELECT mc.user_id INTO v_actor
  FROM public.messenger_connections mc
  JOIN public.profiles pr ON pr.id = mc.user_id AND pr.is_active = true
  WHERE mc.provider = 'bale'
    AND mc.chat_id = p_chat_id
    AND mc.is_verified = true
    AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = mc.user_id
        AND ur.is_active = true
        AND ur.role = ANY (ARRAY['director_general','responsible_expert','followup_expert']::text[])
    )
  FOR UPDATE OF mc;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'اتصال تأییدشده و فعال بله برای این حساب پیدا نشد' USING errcode = '42501';
  END IF;

  IF p_meeting_id IS NULL OR p_meeting_date IS NULL OR p_start_time IS NULL
     OR p_end_time IS NULL OR p_end_time <= p_start_time
     OR NULLIF(BTRIM(COALESCE(p_subject, '')), '') IS NULL
     OR length(BTRIM(p_subject)) > 300
     OR length(BTRIM(COALESCE(p_location, ''))) > 300
     OR length(COALESCE(p_description, '')) > 10000 THEN
    RAISE EXCEPTION 'موضوع، تاریخ، ساعت شروع و پایان را به‌درستی وارد کنید' USING errcode = '22023';
  END IF;

  IF cardinality(v_guest_names) > 30
     OR EXISTS (
       SELECT 1 FROM unnest(v_guest_names) AS g(name)
       WHERE NULLIF(BTRIM(g.name), '') IS NULL OR length(BTRIM(g.name)) > 200
     ) THEN
    RAISE EXCEPTION 'حداکثر ۳۰ مهمان با نام معتبر و حداکثر ۲۰۰ نویسه قابل ثبت است'
      USING errcode = '22023';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text,
    true
  );

  v_updated_id := private.update_meeting_details(
    p_meeting_id, p_meeting_date, p_start_time, p_end_time,
    p_subject, p_description, p_location, v_guest_names
  );

  UPDATE public.meetings
     SET is_public = COALESCE(p_is_public, false)
   WHERE id = v_updated_id;

  RETURN v_updated_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.bale_bot_update_meeting(
  text, uuid, date, time without time zone, time without time zone,
  text, text, text, text[], boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bale_bot_update_meeting(
  text, uuid, date, time without time zone, time without time zone,
  text, text, text, text[], boolean
) TO service_role;
