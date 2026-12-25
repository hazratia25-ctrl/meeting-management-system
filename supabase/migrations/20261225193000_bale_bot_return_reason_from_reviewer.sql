drop function if exists public.bale_bot_review_meeting_request(text, uuid, text);

create or replace function public.bale_bot_review_meeting_request(
  p_chat_id text,
  p_meeting_id uuid,
  p_decision text,
  p_reason text default null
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

  if p_decision = 'returned' and (p_reason is null or length(btrim(p_reason)) < 5 or length(p_reason) > 1000) then
    raise exception 'برای برگشت به اصلاح، درج دلیل معتبر الزامی است' using errcode = '22023';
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

  v_reason := case
    when p_decision = 'returned' then btrim(p_reason)
    when p_decision = 'rejected' then 'درخواست جلسه رد شد.'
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

revoke all on function public.bale_bot_review_meeting_request(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.bale_bot_review_meeting_request(text, uuid, text, text) to service_role;
