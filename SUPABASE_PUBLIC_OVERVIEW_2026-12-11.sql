-- Public landing-page aggregate overview.
-- Exposes only aggregate counts; no meeting subjects, guests, descriptions,
-- user identifiers, assignments or attachment metadata are returned.

create or replace function public.get_public_meeting_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'totalMeetings', (select count(*)::bigint from public.meetings),
    'pendingMeetings', (select count(*)::bigint from public.meetings where status in ('pending_approval', 'returned_for_revision')),
    'scheduledMeetings', (select count(*)::bigint from public.meetings where status = 'scheduled'),
    'ongoingMeetings', (select count(*)::bigint from public.meetings where status = 'in_progress'),
    'completedMeetings', (select count(*)::bigint from public.meetings where status = 'completed'),
    'openActions', (select count(*)::bigint from public.actions where status in ('assigned', 'in_progress', 'returned', 'submitted_for_review')),
    'completedActions', (select count(*)::bigint from public.actions where status = 'completed'),
    'overdueActions', (select count(*)::bigint from public.actions where due_at < now() and status not in ('completed', 'cancelled'))
  );
$function$;

revoke all on function public.get_public_meeting_overview() from public;
grant execute on function public.get_public_meeting_overview() to anon, authenticated;
