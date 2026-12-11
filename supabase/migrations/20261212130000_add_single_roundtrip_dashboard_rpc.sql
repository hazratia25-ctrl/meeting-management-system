-- One RLS-respecting round trip for dashboard cards, lists, and chart inputs.
create or replace function public.get_dashboard_overview()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'profile', (
      select jsonb_build_object('full_name', p.full_name)
      from public.profiles p
      where p.id = auth.uid()
      limit 1
    ),
    'role', (
      select ur.role
      from public.user_roles ur
      where ur.user_id = auth.uid()
        and ur.is_active = true
      limit 1
    ),
    'stats', jsonb_build_object(
      'meetings', (select count(*) from public.meetings),
      'pending', (
        select count(*)
        from public.meetings
        where status in ('pending_approval', 'returned_for_revision')
      ),
      'actions', (
        select count(*)
        from public.actions
        where status <> 'completed'
      ),
      'overdue', (
        select count(*)
        from public.actions
        where due_at < now()
          and status <> 'completed'
      )
    ),
    'meetings', coalesce((
      select jsonb_agg(to_jsonb(m))
      from (
        select id, subject, meeting_date, start_time, status
        from public.meetings
        order by meeting_date asc, start_time asc
        limit 5
      ) m
    ), '[]'::jsonb),
    'actions', coalesce((
      select jsonb_agg(to_jsonb(a))
      from (
        select id, title, due_at, status, priority
        from public.actions
        where status <> 'completed'
        order by due_at asc nulls last
        limit 5
      ) a
    ), '[]'::jsonb),
    'chartMeetings', coalesce((
      select jsonb_agg(to_jsonb(m))
      from (
        select id, meeting_date, status
        from public.meetings
        where meeting_date >= (current_date - interval '6 months')::date
        order by meeting_date desc
        limit 1000
      ) m
    ), '[]'::jsonb),
    'chartActions', coalesce((
      select jsonb_agg(to_jsonb(a))
      from (
        select id, status, priority, due_at
        from public.actions
        where created_at >= now() - interval '183 days'
        limit 1000
      ) a
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_dashboard_overview() from public, anon, authenticated;
grant execute on function public.get_dashboard_overview() to authenticated;
