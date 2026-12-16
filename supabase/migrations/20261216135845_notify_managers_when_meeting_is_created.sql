create or replace function private.notify_meeting_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_recipient uuid;
  v_title text;
  v_status_label text;
  v_body text;
begin
  v_status_label := case new.status
    when 'scheduled' then 'تأیید و برنامه‌ریزی شد'
    when 'pending_approval' then 'در انتظار تأیید'
    when 'returned_for_revision' then 'برای اصلاح برگشت داده شد'
    else new.status
  end;

  if new.status = 'scheduled' then
    v_title := 'جلسه جدید ثبت و تأیید شد';
  else
    v_title := 'درخواست جلسه جدید ثبت شد';
  end if;

  v_body := 'جلسه «' || new.subject || '» توسط کاربر سامانه ثبت شد و وضعیت آن «'
    || v_status_label || '» است.'
    || E'\nتاریخ: ' || to_char(new.meeting_date, 'YYYY-MM-DD')
    || E'\nساعت: ' || to_char(new.start_time, 'HH24:MI')
    || case when new.end_time is not null then ' تا ' || to_char(new.end_time, 'HH24:MI') else '' end
    || case when nullif(btrim(coalesce(new.location, '')), '') is not null
       then E'\nمکان: ' || btrim(new.location) else '' end;

  for v_recipient in
    select distinct ur.user_id
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.is_active = true
    where ur.is_active = true
      and ur.role in ('director_general', 'responsible_expert')
      and ur.user_id <> new.created_by
  loop
    insert into public.notifications(
      user_id, title, body, category, related_meeting_id
    )
    select v_recipient, v_title, v_body, 'meeting_created', new.id
    where not exists (
      select 1
      from public.notifications n
      where n.user_id = v_recipient
        and n.category = 'meeting_created'
        and n.related_meeting_id = new.id
    );
  end loop;

  return new;
end;
$function$;

revoke all on function private.notify_meeting_created() from public, anon, authenticated;

drop trigger if exists meetings_notify_on_insert on public.meetings;
create trigger meetings_notify_on_insert
after insert on public.meetings
for each row
execute function private.notify_meeting_created();

-- Backfill today's already-registered meetings once. Notifications created here
-- automatically enter the same in-app and Bale delivery queue as future events.
do $backfill$
declare
  m record;
  r record;
  v_title text;
  v_status_label text;
  v_body text;
begin
  for m in
    select *
    from public.meetings
    where created_at >= date_trunc('day', now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran'
    order by created_at
  loop
    v_status_label := case m.status
      when 'scheduled' then 'تأیید و برنامه‌ریزی شد'
      when 'pending_approval' then 'در انتظار تأیید'
      when 'returned_for_revision' then 'برای اصلاح برگشت داده شد'
      else m.status
    end;
    v_title := case when m.status = 'scheduled'
      then 'جلسه جدید ثبت و تأیید شد'
      else 'درخواست جلسه جدید ثبت شد'
    end;
    v_body := 'جلسه «' || m.subject || '» توسط کاربر سامانه ثبت شد و وضعیت آن «'
      || v_status_label || '» است.'
      || E'\nتاریخ: ' || to_char(m.meeting_date, 'YYYY-MM-DD')
      || E'\nساعت: ' || to_char(m.start_time, 'HH24:MI')
      || case when m.end_time is not null then ' تا ' || to_char(m.end_time, 'HH24:MI') else '' end
      || case when nullif(btrim(coalesce(m.location, '')), '') is not null
         then E'\nمکان: ' || btrim(m.location) else '' end;

    for r in
      select distinct ur.user_id
      from public.user_roles ur
      join public.profiles p on p.id = ur.user_id and p.is_active = true
      where ur.is_active = true
        and ur.role in ('director_general', 'responsible_expert')
        and ur.user_id <> m.created_by
    loop
      insert into public.notifications(
        user_id, title, body, category, related_meeting_id
      )
      select r.user_id, v_title, v_body, 'meeting_created', m.id
      where not exists (
        select 1
        from public.notifications n
        where n.user_id = r.user_id
          and n.category = 'meeting_created'
          and n.related_meeting_id = m.id
      );
    end loop;
  end loop;
end;
$backfill$;
