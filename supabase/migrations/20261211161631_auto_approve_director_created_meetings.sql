create or replace function private.auto_approve_director_meeting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is not null
     and new.created_by = v_actor
     and private.has_role(array['director_general']::text[]) then
    new.status := 'scheduled';
    new.approved_by := v_actor;
    new.approved_at := now();
  end if;
  return new;
end;
$function$;
revoke all on function private.auto_approve_director_meeting() from public, anon, authenticated;
drop trigger if exists meetings_auto_approve_director on public.meetings;
create trigger meetings_auto_approve_director before insert on public.meetings
for each row execute function private.auto_approve_director_meeting();

create or replace function private.record_director_meeting_auto_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.created_by = (select auth.uid())
     and new.status = 'scheduled'
     and new.approved_by = new.created_by
     and private.has_role(array['director_general']::text[]) then
    insert into public.meeting_reviews(meeting_id, reviewer_id, decision, reason)
    values(new.id, new.created_by, 'approved', 'تأیید خودکار؛ جلسه توسط مدیرکل ثبت شده است');
  end if;
  return new;
end;
$function$;
revoke all on function private.record_director_meeting_auto_approval() from public, anon, authenticated;
drop trigger if exists meetings_record_director_auto_approval on public.meetings;
create trigger meetings_record_director_auto_approval after insert on public.meetings
for each row execute function private.record_director_meeting_auto_approval();
