-- Add operational meeting statuses and automate meeting/follow-up lifecycle.
alter table public.meetings drop constraint if exists meetings_status_check;
alter table public.meetings add constraint meetings_status_check
check (status = any (array[
  'pending_approval','scheduled','in_progress','completed','cancelled','postponed',
  'returned_for_revision','rejected','in_follow_up','closed'
]::text[]));

create or replace function private.sync_meeting_followup_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting_id uuid;
  v_total integer;
  v_completed integer;
begin
  v_meeting_id := case when tg_op = 'DELETE' then old.meeting_id else new.meeting_id end;
  select count(*), count(*) filter (where a.status = 'completed')
    into v_total, v_completed
  from public.actions a where a.meeting_id = v_meeting_id;

  if v_total > 0 and v_completed = v_total then
    update public.meetings set status = 'closed'
    where id = v_meeting_id and status = 'in_follow_up';
  elsif v_total > 0 then
    update public.meetings set status = 'in_follow_up'
    where id = v_meeting_id and status in ('scheduled','postponed','in_progress','completed','closed');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists actions_sync_meeting_followup_insert on public.actions;
create trigger actions_sync_meeting_followup_insert
after insert on public.actions
for each row execute function private.sync_meeting_followup_status();

drop trigger if exists actions_sync_meeting_followup_update on public.actions;
create trigger actions_sync_meeting_followup_update
after update of status on public.actions
for each row execute function private.sync_meeting_followup_status();

create or replace function private.advance_meeting_statuses()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_now timestamp without time zone; v_count integer := 0;
begin
  v_now := timezone('Asia/Tehran', now());
  with desired as (
    select m.id,
      case
        when v_now >= (m.meeting_date + m.end_time) then
          case
            when exists(select 1 from public.actions a where a.meeting_id=m.id)
             and not exists(select 1 from public.actions a where a.meeting_id=m.id and a.status <> 'completed')
              then 'closed'
            when exists(select 1 from public.actions a where a.meeting_id=m.id) then 'in_follow_up'
            else 'completed'
          end
        when v_now >= (m.meeting_date + m.start_time) then 'in_progress'
        when m.status='postponed' then 'postponed'
        else 'scheduled'
      end as next_status
    from public.meetings m
    where m.status in ('scheduled','postponed','in_progress','completed')
      and m.end_time is not null
  )
  update public.meetings m set status=d.next_status
  from desired d
  where m.id=d.id and m.status is distinct from d.next_status
    and d.next_status in ('scheduled','postponed','in_progress','completed','in_follow_up','closed');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.set_meeting_status(p_meeting_id uuid, p_status text, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_manager() then
    raise exception 'فقط مدیرکل و کارشناس مسئول مجاز به تغییر وضعیت هستند' using errcode='42501';
  end if;
  if p_status not in ('scheduled','in_progress','completed','in_follow_up','closed') then
    raise exception 'از این فهرست فقط وضعیت اجرایی جلسه قابل تغییر است؛ تأیید، رد، اصلاح، لغو و تعویق مسیر اختصاصی دارند' using errcode='22023';
  end if;
  if nullif(btrim(p_reason),'') is null then
    raise exception 'برای تغییر دستی وضعیت، ثبت توضیح الزامی است' using errcode='22023';
  end if;
  perform 1 from public.meetings where id=p_meeting_id for update;
  if not found then raise exception 'جلسه یافت نشد' using errcode='P0002'; end if;
  perform set_config('app.audit_reason', btrim(p_reason), true);
  update public.meetings set status=p_status where id=p_meeting_id;
  return p_meeting_id;
end;
$$;
revoke all on function public.set_meeting_status(uuid,text,text) from public, anon;
grant execute on function public.set_meeting_status(uuid,text,text) to authenticated;

do $$
begin
  if not exists (select 1 from cron.job where jobname='meeting-auto-status-every-minute') then
    perform cron.schedule(
      'meeting-auto-status-every-minute',
      '* * * * *',
      $job$select private.advance_meeting_statuses();$job$
    );
  end if;
end $$;

-- Restrict manual changes to operational statuses and preserve request review workflow.
create or replace function public.set_meeting_status(p_meeting_id uuid, p_status text, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_current text;
begin
  if auth.uid() is null or not private.is_manager() then
    raise exception 'فقط مدیرکل و کارشناس مسئول مجاز به تغییر وضعیت هستند' using errcode='42501';
  end if;
  if p_status not in ('scheduled','in_progress','completed','in_follow_up','closed') then
    raise exception 'از این فهرست فقط وضعیت اجرایی جلسه قابل تغییر است؛ وضعیت‌های درخواست مسیر اختصاصی دارند' using errcode='22023';
  end if;
  if nullif(btrim(p_reason),'') is null then
    raise exception 'برای تغییر دستی وضعیت، ثبت توضیح الزامی است' using errcode='22023';
  end if;
  select status into v_current from public.meetings where id=p_meeting_id for update;
  if not found then raise exception 'جلسه یافت نشد' using errcode='P0002'; end if;
  if v_current not in ('scheduled','postponed','in_progress','completed','in_follow_up','closed') then
    raise exception 'درخواست‌های در انتظار تأیید، برگشتی یا ردشده از این بخش قابل تغییر نیستند' using errcode='22023';
  end if;
  perform set_config('app.audit_reason', btrim(p_reason), true);
  update public.meetings set status=p_status where id=p_meeting_id;
  return p_meeting_id;
end;
$$;
revoke all on function public.set_meeting_status(uuid,text,text) from public, anon;
grant execute on function public.set_meeting_status(uuid,text,text) to authenticated;
