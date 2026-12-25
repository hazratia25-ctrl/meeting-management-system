-- Secure Bale bot read RPCs for upcoming meetings and assigned actions.

-- These functions validate the verified Bale chat and apply the linked user's authorization context.

CREATE OR REPLACE FUNCTION public.bale_bot_list_meetings(p_chat_id text, p_mode text, p_search text DEFAULT NULL::text, p_date date DEFAULT NULL::date, p_offset integer DEFAULT 0, p_limit integer DEFAULT 10)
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

  IF p_mode NOT IN ('today', 'week', 'scheduled', 'upcoming', 'all', 'search') THEN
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
    AND (p_mode <> 'upcoming' OR m.meeting_date >= v_today)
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
      AND (p_mode <> 'upcoming' OR m.meeting_date >= v_today)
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

CREATE OR REPLACE FUNCTION public.bale_bot_list_actions(p_chat_id text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid;
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 30);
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

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text,
    true
  );

  SELECT count(*)::integer INTO v_total
  FROM public.actions a
  WHERE private.can_access_action(a.id)
     OR EXISTS (
       SELECT 1
       FROM public.meetings m
       WHERE m.id = a.meeting_id AND m.created_by = v_actor
     );

  SELECT COALESCE(jsonb_agg(pg_catalog.to_jsonb(page_rows)), '[]'::jsonb)
    INTO v_items
  FROM (
    SELECT
      a.id,
      a.meeting_id,
      a.title,
      a.description,
      a.due_at,
      a.priority,
      a.status,
      m.subject AS meeting_subject,
      m.meeting_date,
      m.status AS meeting_status,
      assignee.full_name AS assignee_name,
      latest_report.report_text AS latest_report_text,
      latest_report.progress_percent AS latest_progress_percent,
      latest_report.review_status AS latest_review_status,
      latest_report.submitted_at AS latest_report_submitted_at
    FROM public.actions a
    JOIN public.meetings m ON m.id = a.meeting_id
    LEFT JOIN LATERAL (
      SELECT aa.assignee_id
      FROM public.action_assignments aa
      WHERE aa.action_id = a.id
      ORDER BY aa.is_current DESC, aa.assigned_at DESC, aa.id DESC
      LIMIT 1
    ) assignment ON true
    LEFT JOIN public.profiles assignee ON assignee.id = assignment.assignee_id
    LEFT JOIN LATERAL (
      SELECT ar.report_text, ar.progress_percent, ar.review_status, ar.submitted_at
      FROM public.action_reports ar
      WHERE ar.action_id = a.id
      ORDER BY ar.submitted_at DESC, ar.id DESC
      LIMIT 1
    ) latest_report ON true
    WHERE private.can_access_action(a.id)
       OR m.created_by = v_actor
    ORDER BY a.due_at ASC NULLS LAST, a.created_at DESC, a.id ASC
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

CREATE OR REPLACE FUNCTION public.bale_bot_get_action(p_chat_id text, p_action_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid;
  v_action jsonb;
BEGIN
  IF p_chat_id IS NULL OR length(p_chat_id) NOT BETWEEN 1 AND 128 OR p_action_id IS NULL THEN
    RAISE EXCEPTION 'شناسه گفت‌وگو یا اقدام معتبر نیست' USING errcode = '22023';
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

  SELECT pg_catalog.jsonb_build_object(
    'id', a.id,
    'meeting_id', a.meeting_id,
    'title', a.title,
    'description', a.description,
    'due_at', a.due_at,
    'priority', a.priority,
    'status', a.status,
    'created_at', a.created_at,
    'updated_at', a.updated_at,
    'meeting_subject', m.subject,
    'meeting_date', m.meeting_date,
    'meeting_status', m.status,
    'assignee_name', assignee.full_name,
    'reports', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'report_text', recent.report_text,
          'progress_percent', recent.progress_percent,
          'review_status', recent.review_status,
          'review_reason', recent.review_reason,
          'submitted_at', recent.submitted_at,
          'reviewed_at', recent.reviewed_at,
          'submitted_by_name', recent.submitted_by_name,
          'reviewed_by_name', recent.reviewed_by_name
        )
        ORDER BY recent.submitted_at DESC, recent.id DESC
      )
      FROM (
        SELECT
          ar.id,
          ar.report_text,
          ar.progress_percent,
          ar.review_status,
          ar.review_reason,
          ar.submitted_at,
          ar.reviewed_at,
          submitter.full_name AS submitted_by_name,
          reviewer.full_name AS reviewed_by_name
        FROM public.action_reports ar
        LEFT JOIN public.profiles submitter ON submitter.id = ar.submitted_by
        LEFT JOIN public.profiles reviewer ON reviewer.id = ar.reviewed_by
        WHERE ar.action_id = a.id
        ORDER BY ar.submitted_at DESC, ar.id DESC
        LIMIT 5
      ) AS recent
    ), '[]'::jsonb)
  )
  INTO v_action
  FROM public.actions a
  JOIN public.meetings m ON m.id = a.meeting_id
  LEFT JOIN LATERAL (
    SELECT aa.assignee_id
    FROM public.action_assignments aa
    WHERE aa.action_id = a.id
    ORDER BY aa.is_current DESC, aa.assigned_at DESC, aa.id DESC
    LIMIT 1
  ) assignment ON true
  LEFT JOIN public.profiles assignee ON assignee.id = assignment.assignee_id
  WHERE a.id = p_action_id
    AND (
      private.can_access_action(a.id)
      OR m.created_by = v_actor
    );

  RETURN v_action;
END;
$function$;

REVOKE ALL ON FUNCTION public.bale_bot_list_meetings(text,text,text,date,integer,integer) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.bale_bot_list_meetings(text,text,text,date,integer,integer) TO service_role;

REVOKE ALL ON FUNCTION public.bale_bot_list_actions(text,integer,integer) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.bale_bot_list_actions(text,integer,integer) TO service_role;

REVOKE ALL ON FUNCTION public.bale_bot_get_action(text,uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.bale_bot_get_action(text,uuid) TO service_role;

