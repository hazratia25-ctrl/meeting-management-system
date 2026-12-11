-- Applied to Supabase project mbualzdpoajaqgibmlom on 2026-12-11.
-- Idempotent migration record for the director meeting-insert RLS fix and
-- manager-controlled Kanban status transition. Keep this in sync with production.

drop policy if exists meetings_create_authenticated on public.meetings;
create policy meetings_create_authenticated
on public.meetings
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and (
    (status = 'pending_approval' and approved_by is null)
    or (
      status = 'scheduled'
      and approved_by = (select auth.uid())
      and private.has_role(array['director_general']::text[])
    )
  )
);

create or replace function public.manager_move_action(p_action_id uuid, p_new_status text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_current_status text;
begin
  if not private.is_manager() then
    raise exception 'اجازه تغییر وضعیت اقدام را ندارید' using errcode = '42501';
  end if;

  if p_new_status is null or p_new_status not in ('assigned', 'in_progress') then
    raise exception 'این وضعیت از طریق کانبان قابل تغییر نیست' using errcode = '22023';
  end if;

  select a.status into v_current_status
  from public.actions a
  where a.id = p_action_id
  for update;

  if not found then
    raise exception 'اقدام موردنظر یافت نشد' using errcode = 'P0002';
  end if;

  if v_current_status not in ('assigned', 'in_progress') then
    raise exception 'اقدامات برگشتی، در انتظار بررسی یا نهایی‌شده باید از گردش‌کار رسمی پیگیری شوند' using errcode = '22023';
  end if;

  if v_current_status <> p_new_status then
    update public.actions
       set status = p_new_status
     where id = p_action_id;
  end if;

  return p_action_id;
end;
$function$;

revoke all on function public.manager_move_action(uuid, text) from public, anon;
grant execute on function public.manager_move_action(uuid, text) to authenticated;
