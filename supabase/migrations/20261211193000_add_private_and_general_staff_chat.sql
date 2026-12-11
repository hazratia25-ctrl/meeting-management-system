-- Chat tables and role-scoped access for the meeting management system.
-- Applied to Supabase project mbualzdpoajaqgibmlom.

create table public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct','group')),
  title text,
  created_by uuid references public.profiles(id) on delete set null,
  direct_key text,
  is_system_room boolean not null default false,
  created_at timestamptz not null default now(),
  constraint chat_conversations_direct_key_check check (
    (kind = 'direct' and direct_key is not null and is_system_room = false)
    or (kind = 'group' and direct_key is null)
  )
);
create unique index chat_conversations_direct_key_uidx on public.chat_conversations(direct_key) where direct_key is not null;
create unique index chat_conversations_system_room_uidx on public.chat_conversations(is_system_room) where is_system_room = true;
create table public.chat_conversation_members (
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id,user_id)
);
create index chat_conversation_members_user_idx on public.chat_conversation_members(user_id,conversation_id);
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete restrict,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index chat_messages_conversation_created_idx on public.chat_messages(conversation_id,created_at desc);
alter table public.chat_conversations enable row level security;
alter table public.chat_conversation_members enable row level security;
alter table public.chat_messages enable row level security;

create or replace function private.is_active_chat_staff(p_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    where p.id = p_user_id and p.is_active = true and ur.is_active = true
      and ur.role = any(array['director_general','responsible_expert','followup_expert'])
  );
$$;
create or replace function private.is_chat_member(p_conversation_id uuid,p_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.chat_conversation_members cm
    where cm.conversation_id = p_conversation_id and cm.user_id = p_user_id)
    and private.is_active_chat_staff(p_user_id);
$$;
revoke all on function private.is_active_chat_staff(uuid) from public,anon;
revoke all on function private.is_chat_member(uuid,uuid) from public,anon;
grant execute on function private.is_active_chat_staff(uuid) to authenticated;
grant execute on function private.is_chat_member(uuid,uuid) to authenticated;

create policy chat_conversations_read_members on public.chat_conversations for select to authenticated
using (private.is_chat_member(id,(select auth.uid())));
create policy chat_members_read_shared_conversation on public.chat_conversation_members for select to authenticated
using (private.is_chat_member(conversation_id,(select auth.uid())));
create policy chat_messages_read_members on public.chat_messages for select to authenticated
using (private.is_chat_member(conversation_id,(select auth.uid())));
create policy chat_messages_insert_as_self on public.chat_messages for insert to authenticated
with check (sender_id = (select auth.uid())
  and private.is_chat_member(conversation_id,(select auth.uid()))
  and private.is_active_chat_staff((select auth.uid())));

create or replace function public.chat_list_contacts()
returns table(user_id uuid,full_name text,username text,role text)
language sql stable security definer set search_path = ''
as $$
  select p.id,p.full_name,p.username,ur.role
  from public.profiles p join public.user_roles ur on ur.user_id = p.id
  where p.is_active = true and ur.is_active = true
    and ur.role = any(array['director_general','responsible_expert','followup_expert'])
    and p.id <> (select auth.uid()) and (select auth.uid()) is not null
  order by case ur.role when 'director_general' then 1 when 'responsible_expert' then 2 else 3 end,p.full_name;
$$;
revoke all on function public.chat_list_contacts() from public,anon;
grant execute on function public.chat_list_contacts() to authenticated;

create or replace function public.chat_create_direct_conversation(p_other_user_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := auth.uid(); v_key text; v_conversation_id uuid;
begin
  if v_me is null or p_other_user_id is null or p_other_user_id = v_me then
    raise exception 'درخواست گفت‌وگوی خصوصی معتبر نیست.';
  end if;
  if not private.is_active_chat_staff(v_me) or not private.is_active_chat_staff(p_other_user_id) then
    raise exception 'گفت‌وگو فقط میان کاربران فعال سامانه مجاز است.';
  end if;
  v_key := least(v_me::text,p_other_user_id::text) || ':' || greatest(v_me::text,p_other_user_id::text);
  insert into public.chat_conversations(kind,created_by,direct_key)
  values ('direct',v_me,v_key)
  on conflict (direct_key) where direct_key is not null do nothing;
  select id into v_conversation_id from public.chat_conversations where direct_key = v_key;
  insert into public.chat_conversation_members(conversation_id,user_id)
  values (v_conversation_id,v_me),(v_conversation_id,p_other_user_id) on conflict do nothing;
  return v_conversation_id;
end;
$$;
revoke all on function public.chat_create_direct_conversation(uuid) from public,anon;
grant execute on function public.chat_create_direct_conversation(uuid) to authenticated;

insert into public.chat_conversations(kind,title,is_system_room)
values ('group','گفت‌وگوی عمومی کارکنان',true)
on conflict (is_system_room) where is_system_room = true do nothing;
insert into public.chat_conversation_members(conversation_id,user_id)
select c.id,ur.user_id from public.chat_conversations c cross join public.user_roles ur
join public.profiles p on p.id=ur.user_id
where c.is_system_room = true and ur.is_active = true and p.is_active = true
  and ur.role = any(array['director_general','responsible_expert','followup_expert'])
on conflict do nothing;

create or replace function private.add_staff_to_general_chat()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_room_id uuid;
begin
  if new.is_active = true and new.role = any(array['director_general','responsible_expert','followup_expert']) then
    select id into v_room_id from public.chat_conversations where is_system_room = true limit 1;
    if v_room_id is not null then
      insert into public.chat_conversation_members(conversation_id,user_id)
      select v_room_id,new.user_id where exists
        (select 1 from public.profiles p where p.id=new.user_id and p.is_active=true)
      on conflict do nothing;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.add_staff_to_general_chat() from public,anon,authenticated;
create trigger add_staff_to_general_chat_after_role_change
after insert or update of is_active on public.user_roles
for each row execute function private.add_staff_to_general_chat();

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;
grant select on public.chat_conversations,public.chat_conversation_members,public.chat_messages to authenticated;
grant insert on public.chat_messages to authenticated;


-- Keep exposed RPC entry points SECURITY INVOKER; privileged checks live in private schema.
create or replace function private.chat_list_contacts()
returns table(user_id uuid,full_name text,username text,role text)
language sql stable security definer set search_path = ''
as $$
  select p.id,p.full_name,p.username,ur.role
  from public.profiles p join public.user_roles ur on ur.user_id=p.id
  where p.is_active=true and ur.is_active=true
    and ur.role=any(array['director_general','responsible_expert','followup_expert'])
    and p.id<>(select auth.uid()) and (select auth.uid()) is not null
  order by case ur.role when 'director_general' then 1 when 'responsible_expert' then 2 else 3 end,p.full_name;
$$;
revoke all on function private.chat_list_contacts() from public,anon;
grant execute on function private.chat_list_contacts() to authenticated;
create or replace function public.chat_list_contacts()
returns table(user_id uuid,full_name text,username text,role text)
language sql stable security invoker set search_path = ''
as $$ select * from private.chat_list_contacts(); $$;
revoke all on function public.chat_list_contacts() from public,anon;
grant execute on function public.chat_list_contacts() to authenticated;

create or replace function private.chat_create_direct_conversation(p_other_user_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_me uuid:=auth.uid(); v_key text; v_conversation_id uuid;
begin
  if v_me is null or p_other_user_id is null or p_other_user_id=v_me then
    raise exception 'درخواست گفت‌وگوی خصوصی معتبر نیست.';
  end if;
  if not private.is_active_chat_staff(v_me) or not private.is_active_chat_staff(p_other_user_id) then
    raise exception 'گفت‌وگو فقط میان کاربران فعال سامانه مجاز است.';
  end if;
  v_key:=least(v_me::text,p_other_user_id::text)||':'||greatest(v_me::text,p_other_user_id::text);
  insert into public.chat_conversations(kind,created_by,direct_key)
  values('direct',v_me,v_key)
  on conflict(direct_key) where direct_key is not null do nothing;
  select id into v_conversation_id from public.chat_conversations where direct_key=v_key;
  insert into public.chat_conversation_members(conversation_id,user_id)
  values(v_conversation_id,v_me),(v_conversation_id,p_other_user_id) on conflict do nothing;
  return v_conversation_id;
end;
$$;
revoke all on function private.chat_create_direct_conversation(uuid) from public,anon;
grant execute on function private.chat_create_direct_conversation(uuid) to authenticated;
create or replace function public.chat_create_direct_conversation(p_other_user_id uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select private.chat_create_direct_conversation(p_other_user_id); $$;
revoke all on function public.chat_create_direct_conversation(uuid) from public,anon;
grant execute on function public.chat_create_direct_conversation(uuid) to authenticated;
