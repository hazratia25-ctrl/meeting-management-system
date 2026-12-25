CREATE OR REPLACE FUNCTION public.bale_bot_list_meetings(
  p_chat_id text,
  p_mode text,
  p_search text DEFAULT NULL,
  p_date date DEFAULT NULL,
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid;
  v_today date := (now() AT TIME ZONE 'Asia/Tehran')::date;
  v_week_start date;
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 30);
BEGIN
  IF p_chat_id IS NULL OR length(p_chat_id) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'شناسه گفت‌وگوی بله معتبر نیست' USING errcode = '22023';
  END IF;

  IF p_mode NOT IN ('today', 'week', 'scheduled', 'all', 'search') THEN
    RAISE EXCEPTION 'نوع فهرست جلسات نامعتبر است' USING errcode = '22023';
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

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text,
    true
  );

  v_week_start := v_today - ((extract(dow FROM v_today)::integer + 1) % 7);

  SELECT count(*)::integer INTO v_total
  FROM public.meetings m
  WHERE (m.created_by = v_actor OR private.can_access_meeting(m.id))
    AND (p_mode <> 'today' OR m.meeting_date = v_today)
    AND (
      p_mode <> 'week'
      OR (m.meeting_date >= v_week_start AND m.meeting_date < v_week_start + 7)
    )
    AND (p_mode <> 'scheduled' OR m.status = 'scheduled')
    AND (
      p_mode <> 'search'
      OR (
        (p_date IS NOT NULL AND m.meeting_date = p_date)
        OR (
          p_date IS NULL
          AND NULLIF(BTRIM(COALESCE(p_search, '')), '') IS NOT NULL
          AND m.subject ILIKE '%' || BTRIM(p_search) || '%'
        )
      )
    );

  SELECT COALESCE(jsonb_agg(pg_catalog.to_jsonb(page_rows)), '[]'::jsonb)
    INTO v_items
  FROM (
    SELECT
      m.id, m.meeting_date, m.start_time, m.end_time, m.subject,
      m.location, m.description, m.status, m.is_public
    FROM public.meetings m
    WHERE (m.created_by = v_actor OR private.can_access_meeting(m.id))
      AND (p_mode <> 'today' OR m.meeting_date = v_today)
      AND (
        p_mode <> 'week'
        OR (m.meeting_date >= v_week_start AND m.meeting_date < v_week_start + 7)
      )
      AND (p_mode <> 'scheduled' OR m.status = 'scheduled')
      AND (
        p_mode <> 'search'
        OR (
          (p_date IS NOT NULL AND m.meeting_date = p_date)
          OR (
            p_date IS NULL
            AND NULLIF(BTRIM(COALESCE(p_search, '')), '') IS NOT NULL
            AND m.subject ILIKE '%' || BTRIM(p_search) || '%'
          )
        )
      )
    ORDER BY m.meeting_date ASC, m.start_time ASC, m.id ASC
    LIMIT v_limit OFFSET v_offset
  ) AS page_rows;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'offset', v_offset,
    'limit', v_limit,
    'has_more', v_offset + v_limit < v_total
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.bale_bot_get_meeting(
  p_chat_id text,
  p_meeting_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid;
  v_meeting jsonb;
  v_guests jsonb;
BEGIN
  IF p_chat_id IS NULL OR length(p_chat_id) NOT BETWEEN 1 AND 128 OR p_meeting_id IS NULL THEN
    RAISE EXCEPTION 'شناسه گفت‌وگو یا جلسه معتبر نیست' USING errcode = '22023';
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

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text,
    true
  );

  SELECT pg_catalog.to_jsonb(m) INTO v_meeting
  FROM public.meetings m
  WHERE m.id = p_meeting_id
    AND (m.created_by = v_actor OR private.can_access_meeting(m.id));

  IF v_meeting IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('guest_name', mg.guest_name)
      ORDER BY mg.created_at, mg.id
    ),
    '[]'::jsonb
  )
  INTO v_guests
  FROM public.meeting_guests mg
  WHERE mg.meeting_id = p_meeting_id;

  RETURN v_meeting || jsonb_build_object('meeting_guests', v_guests);
END;
$function$;

REVOKE ALL ON FUNCTION public.bale_bot_list_meetings(text,text,text,date,integer,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bale_bot_list_meetings(text,text,text,date,integer,integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.bale_bot_get_meeting(text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bale_bot_get_meeting(text,uuid)
  TO service_role;
