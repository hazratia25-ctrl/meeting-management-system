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
