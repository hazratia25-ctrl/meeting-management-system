
create or replace function public.bale_bot_list_review_requests(
  p_chat_id text,
  p_offset integer default 0,
  p_limit integer default 20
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
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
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
      select 1 from public.user_roles ur
      where ur.user_id = mc.user_id
        and ur.is_active = true
        and ur.role = any (array['director_general','responsible_expert']::text[])
    )
  for update of mc;

  if v_actor is null then
    raise exception 'این بخش فقط برای مدیرکل و کارشناس مسئول فعال است' using errcode = '42501';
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
  where m.status in ('pending_approval','revision_submitted');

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
      m.is_public,
      m.created_at,
      creator.full_name as creator_name,
      latest_review.decision as latest_review_decision,
      latest_review.reason as latest_review_reason
    from public.meetings m
    left join public.profiles creator on creator.id = m.created_by
    left join lateral (
      select mr.decision, mr.reason
      from public.meeting_reviews mr
      where mr.meeting_id = m.id
      order by mr.reviewed_at desc, mr.id desc
      limit 1
    ) latest_review on true
    where m.status in ('pending_approval','revision_submitted')
    order by m.created_at asc, m.meeting_date asc, m.start_time asc, m.id asc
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

create or replace function public.bale_bot_review_meeting_request(
  p_chat_id text,
  p_meeting_id uuid,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor uuid;
  v_review_id uuid;
  v_status text;
  v_reason text;
begin
  if p_chat_id is null or length(p_chat_id) not between 1 and 128 or p_meeting_id is null then
    raise exception 'شناسه گفت‌وگو یا جلسه معتبر نیست' using errcode = '22023';
  end if;

  if p_decision is null or p_decision not in ('approved','returned','rejected') then
    raise exception 'تصمیم بررسی معتبر نیست' using errcode = '22023';
  end if;

  select mc.user_id into v_actor
  from public.messenger_connections mc
  join public.profiles pr on pr.id = mc.user_id and pr.is_active = true
  where mc.provider = 'bale'
    and mc.chat_id = p_chat_id
    and mc.is_verified = true
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = mc.user_id
        and ur.is_active = true
        and ur.role = any (array['director_general','responsible_expert']::text[])
    )
  for update of mc;

  if v_actor is null then
    raise exception 'این عملیات فقط برای مدیرکل و کارشناس مسئول مجاز است' using errcode = '42501';
  end if;

  perform pg_catalog.set_config('request.jwt.claim.sub', v_actor::text, true);
  perform pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
  perform pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text,
    true
  );

  select m.status into v_status
  from public.meetings m
  where m.id = p_meeting_id
  for update;

  if not found then
    raise exception 'درخواست جلسه یافت نشد' using errcode = 'P0002';
  end if;

  if v_status not in ('pending_approval','revision_submitted') then
    raise exception 'این درخواست قبلاً بررسی شده یا در وضعیت قابل بررسی نیست' using errcode = '22023';
  end if;

  v_reason := case p_decision
    when 'returned' then 'درخواست جلسه از طریق ربات بله برای اصلاح بازگردانده شد؛ لطفاً اطلاعات جلسه را بازبینی و تکمیل کنید.'
    when 'rejected' then 'درخواست جلسه از طریق دکمه ربات بله رد شد.'
    else null
  end;

  v_review_id := private.review_meeting_request(p_meeting_id, p_decision, v_reason);

  select m.status into v_status
  from public.meetings m
  where m.id = p_meeting_id;

  return pg_catalog.jsonb_build_object(
    'review_id', v_review_id,
    'meeting_id', p_meeting_id,
    'status', v_status,
    'decision', p_decision,
    'reason', v_reason
  );
end;
$function$;

revoke all on function public.bale_bot_list_review_requests(text, integer, integer) from public, anon, authenticated;
revoke all on function public.bale_bot_review_meeting_request(text, uuid, text) from public, anon, authenticated;
grant execute on function public.bale_bot_list_review_requests(text, integer, integer) to service_role;
grant execute on function public.bale_bot_review_meeting_request(text, uuid, text) to service_role;
