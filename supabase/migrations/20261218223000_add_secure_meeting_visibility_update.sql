create or replace function private.update_meeting_visibility(
  p_meeting_id uuid,
  p_is_public boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not (
    private.is_manager()
    or (
      private.has_role(array['followup_expert']::text[])
      and (
        private.can_access_meeting(p_meeting_id)
        or exists (select 1 from public.meetings m where m.id = p_meeting_id and m.created_by = v_actor)
      )
    )
  ) then
    raise exception 'اجازه ویرایش این جلسه را ندارید' using errcode = '42501';
  end if;

  update public.meetings
  set is_public = coalesce(p_is_public, false)
  where id = p_meeting_id;

  if not found then
    raise exception 'جلسه یافت نشد' using errcode = 'P0002';
  end if;
  return true;
end;
$$;
revoke all on function private.update_meeting_visibility(uuid, boolean) from public, anon, authenticated;
grant execute on function private.update_meeting_visibility(uuid, boolean) to authenticated;

create or replace function public.update_meeting_visibility(
  p_meeting_id uuid,
  p_is_public boolean
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select private.update_meeting_visibility(p_meeting_id, p_is_public);
$$;
revoke all on function public.update_meeting_visibility(uuid, boolean) from public, anon;
grant execute on function public.update_meeting_visibility(uuid, boolean) to authenticated;
