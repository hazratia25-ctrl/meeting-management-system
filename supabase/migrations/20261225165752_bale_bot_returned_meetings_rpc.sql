create or replace function public.bale_bot_list_returned_meetings(
  p_chat_id text,
  p_offset integer default 0,
  p_limit integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor uuid;
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 100);
begin
  if p_chat_id is null or length(p_chat_id) not between 1 and 128 then
    raise exception 'شناسه گفت‌وگوی بله معتبر نیست' using errcode = '22023';
  end if;

  select mc.user_id into v_actor
  from public.messenger_connections mc
  join public.profiles pr on pr.id = mc.user_id and pr.is_active = true
  where mc.provider = 'bale'
    and mc.chat_id = p_chat_id
    and mc.is_verified = true
    and exists (
      select 1
      from public.user_roles ur
      where ur.user_id = mc.user_id
        and ur.is_active = true
        and ur.role = any (array['director_general','responsible_expert','followup_expert']::text[])
    )
  for update of mc;

  if v_actor is null then
    raise exception 'اتصال تأییدشده و فعال بله برای این حساب پیدا نشد' using errcode = '42501';
  end if;

  perform pg_catalog.set_config('request.jwt.claim.sub', v_actor::text, true);
  perform pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
  perform pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text,
    true
  );

  select count(*)::integer into v_total
  from public.meetings m
  where m.status = 'returned_for_revision'
    and (
      m.created_by = v_actor
      or private.can_access_meeting(m.id)
      or exists (
        select 1
        from public.meeting_reviews mr
        where mr.meeting_id = m.id
          and mr.reviewer_id = v_actor
      )
    );

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(page_rows)), '[]'::jsonb)
    into v_items
  from (
    select
      m.id,
      m.meeting_date,
      m.start_time,
      m.end_time,
      m.subject,
      m.location,
      m.description,
      m.status,
      m.is_public
    from public.meetings m
    where m.status = 'returned_for_revision'
      and (
        m.created_by = v_actor
        or private.can_access_meeting(m.id)
        or exists (
          select 1
          from public.meeting_reviews mr
          where mr.meeting_id = m.id
            and mr.reviewer_id = v_actor
        )
      )
    order by m.updated_at desc, m.meeting_date asc, m.start_time asc, m.id asc
    limit v_limit offset v_offset
  ) as page_rows;

  return pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'offset', v_offset,
    'limit', v_limit,
    'has_more', v_offset + v_limit < v_total
  );
end;
$function$;

revoke all on function public.bale_bot_list_returned_meetings(text, integer, integer) from public, anon, authenticated;
grant execute on function public.bale_bot_list_returned_meetings(text, integer, integer) to service_role;
