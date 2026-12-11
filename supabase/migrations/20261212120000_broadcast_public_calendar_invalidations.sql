-- Broadcast only an invalidation signal for public-calendar clients.
-- No meeting fields, guest data, or private metadata are sent over the public topic.
create or replace function public.broadcast_public_calendar_invalidation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  should_broadcast boolean := false;
  meeting_id uuid;
begin
  if tg_op = 'DELETE' then
    should_broadcast := coalesce(old.is_public, false);
    meeting_id := old.id;
  elsif tg_op = 'UPDATE' then
    should_broadcast := coalesce(new.is_public, false) or coalesce(old.is_public, false);
    meeting_id := new.id;
  else
    should_broadcast := coalesce(new.is_public, false);
    meeting_id := new.id;
  end if;

  if should_broadcast then
    perform realtime.send(
      jsonb_build_object('meeting_id', meeting_id, 'refresh', true),
      'calendar_changed',
      'public-calendar',
      false
    );
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.broadcast_public_calendar_invalidation() from public, anon, authenticated;

drop trigger if exists broadcast_public_calendar_invalidation on public.meetings;
create trigger broadcast_public_calendar_invalidation
after insert or update or delete on public.meetings
for each row
execute function public.broadcast_public_calendar_invalidation();
