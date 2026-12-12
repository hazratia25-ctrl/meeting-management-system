-- Meeting end-time support and overlap protection.
alter table public.meetings add column if not exists previous_end_time time without time zone;
alter table public.meetings drop constraint if exists meetings_end_time_after_start_check;
alter table public.meetings add constraint meetings_end_time_after_start_check check (end_time is null or end_time > start_time);

create or replace function private.enforce_meeting_time_window()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_conflict record;
begin
  if tg_op = 'INSERT' and new.end_time is null then
    raise exception 'ساعت پایان جلسه الزامی است.' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE'
     and (new.meeting_date, new.start_time, new.end_time) is distinct from (old.meeting_date, old.start_time, old.end_time)
     and new.end_time is null then
    raise exception 'برای تغییر زمان جلسه، ساعت پایان را نیز مشخص کنید.' using errcode = '22023';
  end if;
  if new.end_time is not null and new.end_time <= new.start_time then
    raise exception 'ساعت پایان باید بعد از ساعت شروع باشد.' using errcode = '22023';
  end if;
  if new.end_time is null or new.status in ('cancelled', 'rejected') then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.meeting_date::text, 0));
  select m.id, m.subject, m.start_time, m.end_time into v_conflict
  from public.meetings m
  where m.meeting_date = new.meeting_date and m.id <> new.id
    and m.status not in ('cancelled', 'rejected') and m.end_time is not null
    and m.start_time < new.end_time and m.end_time > new.start_time
  order by m.start_time limit 1;
  if found then
    raise exception 'تداخل زمانی: جلسه «%» در همین روز از ساعت % تا % ثبت شده است.',
      v_conflict.subject, pg_catalog.to_char(v_conflict.start_time, 'HH24:MI'),
      pg_catalog.to_char(v_conflict.end_time, 'HH24:MI') using errcode = '23P01';
  end if;
  return new;
end;
$$;
drop trigger if exists meetings_enforce_time_window on public.meetings;
create trigger meetings_enforce_time_window before insert or update of meeting_date, start_time, end_time, status
on public.meetings for each row execute function private.enforce_meeting_time_window();

drop function if exists public.update_meeting_details(uuid, date, time without time zone, text, text, text[]);
drop function if exists private.update_meeting_details(uuid, date, time without time zone, text, text, text[]);
create or replace function private.update_meeting_details(
 p_meeting_id uuid,p_meeting_date date,p_start_time time without time zone,p_end_time time without time zone,
 p_subject text,p_description text,p_guest_names text[]
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := (select auth.uid()); v_meeting public.meetings%rowtype; v_recipient uuid; v_schedule_changed boolean;
begin
 if v_actor is null or not private.is_manager() then raise exception 'اجازه ویرایش جزئیات جلسه را ندارید' using errcode='42501'; end if;
 if p_meeting_id is null or p_meeting_date is null or p_start_time is null or p_end_time is null or p_end_time <= p_start_time
   or nullif(btrim(p_subject),'') is null or length(btrim(p_subject)) > 300 then
   raise exception 'تاریخ، ساعت شروع، ساعت پایان و موضوع معتبر الزامی است' using errcode='22023';
 end if;
 if coalesce(cardinality(p_guest_names),0) > 30 then raise exception 'حداکثر ۳۰ مهمان قابل ثبت است' using errcode='22023'; end if;
 if exists(select 1 from unnest(coalesce(p_guest_names,array[]::text[])) as g(name)
   where nullif(btrim(g.name),'') is null or length(btrim(g.name)) > 200) then
   raise exception 'نام مهمان خالی یا بیش از حد مجاز است' using errcode='22023';
 end if;
 select * into v_meeting from public.meetings where id=p_meeting_id for update;
 if not found then raise exception 'جلسه یافت نشد' using errcode='P0002'; end if;
 if v_meeting.status not in ('scheduled','in_progress','postponed') then raise exception 'فقط جلسه تأییدشده و فعال قابل ویرایش است' using errcode='22023'; end if;
 v_schedule_changed := (p_meeting_date,p_start_time,p_end_time) is distinct from (v_meeting.meeting_date,v_meeting.start_time,v_meeting.end_time);
 update public.meetings set
  previous_meeting_date=case when v_schedule_changed then v_meeting.meeting_date else previous_meeting_date end,
  previous_start_time=case when v_schedule_changed then v_meeting.start_time else previous_start_time end,
  previous_end_time=case when v_schedule_changed then v_meeting.end_time else previous_end_time end,
  meeting_date=p_meeting_date,start_time=p_start_time,end_time=p_end_time,subject=btrim(p_subject),
  description=nullif(btrim(coalesce(p_description,'')),'') where id=p_meeting_id;
 delete from public.meeting_guests where meeting_id=p_meeting_id;
 insert into public.meeting_guests(meeting_id,guest_name)
 select p_meeting_id, trimmed.name from (
  select distinct btrim(g.name) as name from unnest(coalesce(p_guest_names,array[]::text[])) as g(name)
  where nullif(btrim(g.name),'') is not null
 ) trimmed;
 for v_recipient in
  select distinct x.user_id from (
   select v_meeting.created_by as user_id
   union select aa.assignee_id from public.actions a
   join public.action_assignments aa on aa.action_id=a.id and aa.is_current where a.meeting_id=p_meeting_id
  ) x where x.user_id is not null and x.user_id<>v_actor
 loop
  insert into public.notifications(user_id,title,body,category,related_meeting_id)
  values(v_recipient,case when v_schedule_changed then 'تغییر زمان و جزئیات جلسه' else 'ویرایش جزئیات جلسه' end,
   case when v_schedule_changed then 'جزئیات جلسه «'||v_meeting.subject||'» به‌روزرسانی شد. زمان جدید: '||p_meeting_date::text||' از '||p_start_time::text||' تا '||p_end_time::text||'.'
   else 'جزئیات جلسه «'||v_meeting.subject||'» به‌روزرسانی شد.' end,'meeting_update',p_meeting_id);
 end loop;
 return p_meeting_id;
end;
$$;
create or replace function public.update_meeting_details(
 p_meeting_id uuid,p_meeting_date date,p_start_time time without time zone,p_end_time time without time zone,
 p_subject text,p_description text,p_guest_names text[]
) returns uuid language sql set search_path = ''
as $$ select private.update_meeting_details(p_meeting_id,p_meeting_date,p_start_time,p_end_time,p_subject,p_description,p_guest_names); $$;
revoke all on function public.update_meeting_details(uuid,date,time without time zone,time without time zone,text,text,text[]) from public,anon;
grant execute on function public.update_meeting_details(uuid,date,time without time zone,time without time zone,text,text,text[]) to authenticated;
revoke all on function private.update_meeting_details(uuid,date,time without time zone,time without time zone,text,text,text[]) from public,anon;
grant execute on function private.update_meeting_details(uuid,date,time without time zone,time without time zone,text,text,text[]) to authenticated;

create or replace function private.manage_meeting_schedule(
 p_meeting_id uuid,p_operation text,p_new_date date,p_new_time time without time zone,p_reason text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := (select auth.uid()); v_meeting public.meetings%rowtype; v_recipient uuid;
 v_title text; v_body text; v_new_end time without time zone;
begin
 if v_actor is null or not private.is_manager() then raise exception 'اجازه انجام این عملیات را ندارید' using errcode='42501'; end if;
 if p_meeting_id is null or nullif(btrim(p_reason),'') is null then raise exception 'جلسه و دلیل عملیات الزامی است' using errcode='22023'; end if;
 select * into v_meeting from public.meetings where id=p_meeting_id for update;
 if not found then raise exception 'جلسه یافت نشد' using errcode='P0002'; end if;
 if p_operation='cancel' then
  if v_meeting.status not in ('scheduled','in_progress','postponed') then raise exception 'فقط جلسه برنامه‌ریزی‌شده یا در حال برگزاری قابل لغو است' using errcode='22023'; end if;
  update public.meetings set status='cancelled',cancellation_reason=btrim(p_reason) where id=p_meeting_id;
  v_title:='لغو جلسه'; v_body:='جلسه «'||v_meeting.subject||'» لغو شد. دلیل: '||btrim(p_reason);
 elsif p_operation='postpone' then
  if v_meeting.status not in ('scheduled','in_progress','postponed') then raise exception 'وضعیت فعلی جلسه اجازه تعویق را نمی‌دهد' using errcode='22023'; end if;
  if p_new_date is null or p_new_time is null then raise exception 'تاریخ و ساعت جدید الزامی است' using errcode='22023'; end if;
  if (p_new_date,p_new_time)=(v_meeting.meeting_date,v_meeting.start_time) then raise exception 'تاریخ و ساعت جدید با زمان فعلی یکسان است' using errcode='22023'; end if;
  v_new_end:=p_new_time+(coalesce(v_meeting.end_time,(v_meeting.start_time+interval '1 hour')::time)-v_meeting.start_time);
  if v_new_end<=p_new_time then raise exception 'بازه جلسه نمی‌تواند از نیمه‌شب عبور کند؛ ساعت جدید دیگری انتخاب کنید.' using errcode='22023'; end if;
  update public.meetings set previous_meeting_date=v_meeting.meeting_date,previous_start_time=v_meeting.start_time,
   previous_end_time=v_meeting.end_time,meeting_date=p_new_date,start_time=p_new_time,end_time=v_new_end,
   status='postponed',postponement_reason=btrim(p_reason) where id=p_meeting_id;
  v_title:='تغییر زمان جلسه'; v_body:='زمان جلسه «'||v_meeting.subject||'» تغییر کرد. زمان جدید: '||p_new_date::text||' از '||p_new_time::text||' تا '||v_new_end::text||'. دلیل: '||btrim(p_reason);
 else raise exception 'عملیات نامعتبر است' using errcode='22023'; end if;
 for v_recipient in
  select distinct x.user_id from (
   select v_meeting.created_by as user_id
   union select aa.assignee_id from public.actions a join public.action_assignments aa on aa.action_id=a.id and aa.is_current where a.meeting_id=p_meeting_id
  ) x where x.user_id is not null and x.user_id<>v_actor
 loop
  insert into public.notifications(user_id,title,body,category,related_meeting_id)
  values(v_recipient,v_title,v_body,'meeting_update',p_meeting_id);
 end loop;
 return p_meeting_id;
end;
$$;
