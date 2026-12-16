-- Add a private location field to meetings.
alter table public.meetings
  add column if not exists location text;

-- The two management roles (director general and responsible expert) approve
-- their own registrations immediately; follow-up experts still submit requests.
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
      and private.has_role(array['director_general', 'responsible_expert']::text[])
    )
  )
);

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
     and private.has_role(array['director_general', 'responsible_expert']::text[]) then
    new.status := 'scheduled';
    new.approved_by := v_actor;
    new.approved_at := now();
  end if;
  return new;
end;
$function$;
revoke all on function private.auto_approve_director_meeting() from public, anon, authenticated;

create or replace function private.record_director_meeting_auto_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role_label text;
begin
  if new.created_by = (select auth.uid())
     and new.status = 'scheduled'
     and new.approved_by = new.created_by
     and private.has_role(array['director_general', 'responsible_expert']::text[]) then
    v_role_label := case
      when private.has_role(array['director_general']::text[]) then 'مدیرکل'
      else 'کارشناس مسئول'
    end;
    insert into public.meeting_reviews(meeting_id, reviewer_id, decision, reason)
    values(new.id, new.created_by, 'approved', 'تأیید خودکار؛ جلسه توسط ' || v_role_label || ' ثبت شده است');
  end if;
  return new;
end;
$function$;
revoke all on function private.record_director_meeting_auto_approval() from public, anon, authenticated;

-- New overload includes location and permits follow-up experts to edit only
-- meetings they created or meetings connected to their active assignments.
create or replace function private.update_meeting_details(
  p_meeting_id uuid,
  p_meeting_date date,
  p_start_time time without time zone,
  p_end_time time without time zone,
  p_subject text,
  p_description text,
  p_location text,
  p_guest_names text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_meeting public.meetings%rowtype;
  v_recipient uuid;
  v_schedule_changed boolean;
begin
  if v_actor is null or not (
    private.is_manager()
    or (
      private.has_role(array['followup_expert']::text[])
      and (
        private.can_access_meeting(p_meeting_id)
        or exists (
          select 1
          from public.meetings m
          where m.id = p_meeting_id and m.created_by = v_actor
        )
      )
    )
  ) then
    raise exception 'اجازه ویرایش جزئیات این جلسه را ندارید' using errcode = '42501';
  end if;

  if p_meeting_id is null
     or p_meeting_date is null
     or p_start_time is null
     or p_end_time is null
     or p_end_time <= p_start_time
     or nullif(btrim(p_subject), '') is null
     or length(btrim(p_subject)) > 300
     or length(btrim(coalesce(p_location, ''))) > 300 then
    raise exception 'تاریخ، ساعت شروع، ساعت پایان، موضوع و مکان معتبر الزامی است' using errcode = '22023';
  end if;

  if coalesce(cardinality(p_guest_names), 0) > 30 then
    raise exception 'حداکثر ۳۰ مهمان قابل ثبت است' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(coalesce(p_guest_names, array[]::text[])) as g(name)
    where nullif(btrim(g.name), '') is null or length(btrim(g.name)) > 200
  ) then
    raise exception 'نام مهمان خالی یا بیش از حد مجاز است' using errcode = '22023';
  end if;

  select *
  into v_meeting
  from public.meetings
  where id = p_meeting_id
  for update;

  if not found then
    raise exception 'جلسه یافت نشد' using errcode = 'P0002';
  end if;

  if v_meeting.status not in ('scheduled', 'in_progress', 'postponed') then
    raise exception 'فقط جلسه تأییدشده و فعال قابل ویرایش است' using errcode = '22023';
  end if;

  v_schedule_changed := (
    p_meeting_date, p_start_time, p_end_time
  ) is distinct from (
    v_meeting.meeting_date, v_meeting.start_time, v_meeting.end_time
  );

  update public.meetings
  set
    previous_meeting_date = case when v_schedule_changed then v_meeting.meeting_date else previous_meeting_date end,
    previous_start_time = case when v_schedule_changed then v_meeting.start_time else previous_start_time end,
    previous_end_time = case when v_schedule_changed then v_meeting.end_time else previous_end_time end,
    meeting_date = p_meeting_date,
    start_time = p_start_time,
    end_time = p_end_time,
    subject = btrim(p_subject),
    description = nullif(btrim(coalesce(p_description, '')), ''),
    location = nullif(btrim(coalesce(p_location, '')), '')
  where id = p_meeting_id;

  delete from public.meeting_guests
  where meeting_id = p_meeting_id;

  insert into public.meeting_guests(meeting_id, guest_name)
  select p_meeting_id, trimmed.name
  from (
    select distinct btrim(g.name) as name
    from unnest(coalesce(p_guest_names, array[]::text[])) as g(name)
    where nullif(btrim(g.name), '') is not null
  ) trimmed;

  for v_recipient in
    select distinct x.user_id
    from (
      select v_meeting.created_by as user_id
      union
      select aa.assignee_id
      from public.actions a
      join public.action_assignments aa
        on aa.action_id = a.id and aa.is_current
      where a.meeting_id = p_meeting_id
    ) x
    where x.user_id is not null and x.user_id <> v_actor
  loop
    insert into public.notifications(user_id, title, body, category, related_meeting_id)
    values (
      v_recipient,
      case when v_schedule_changed then 'تغییر زمان و جزئیات جلسه' else 'ویرایش جزئیات جلسه' end,
      case
        when v_schedule_changed then
          'جزئیات جلسه «' || v_meeting.subject || '» به‌روزرسانی شد. زمان جدید: '
          || p_meeting_date::text || ' از ' || p_start_time::text || ' تا ' || p_end_time::text || '.'
        else
          'جزئیات جلسه «' || v_meeting.subject || '» به‌روزرسانی شد.'
      end,
      'meeting_update',
      p_meeting_id
    );
  end loop;

  return p_meeting_id;
end;
$$;
revoke all on function private.update_meeting_details(uuid, date, time without time zone, time without time zone, text, text, text, text[]) from public, anon;
grant execute on function private.update_meeting_details(uuid, date, time without time zone, time without time zone, text, text, text, text[]) to authenticated;

create or replace function public.update_meeting_details(
  p_meeting_id uuid,
  p_meeting_date date,
  p_start_time time without time zone,
  p_end_time time without time zone,
  p_subject text,
  p_description text,
  p_location text,
  p_guest_names text[]
)
returns uuid
language sql
set search_path = ''
as $$
  select private.update_meeting_details(
    p_meeting_id, p_meeting_date, p_start_time, p_end_time,
    p_subject, p_description, p_location, p_guest_names
  );
$$;
revoke all on function public.update_meeting_details(uuid, date, time without time zone, time without time zone, text, text, text, text[]) from public, anon;
grant execute on function public.update_meeting_details(uuid, date, time without time zone, time without time zone, text, text, text, text[]) to authenticated;

-- A short-lived, per-user allow-list lets follow-up experts delete only the
-- exact attached objects for the meeting they are currently removing.
create table if not exists private.meeting_deletion_storage_access (
  user_id uuid not null references public.profiles(id) on delete cascade,
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  bucket_id text not null,
  object_path text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, bucket_id, object_path)
);
revoke all on table private.meeting_deletion_storage_access from public, anon, authenticated;

create or replace function private.can_access_meeting_deletion_file(
  p_bucket_id text,
  p_object_path text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.meeting_deletion_storage_access d
    where d.user_id = (select auth.uid())
      and d.bucket_id = p_bucket_id
      and d.object_path = p_object_path
      and d.expires_at > now()
  );
$$;
revoke all on function private.can_access_meeting_deletion_file(text, text) from public, anon;
grant execute on function private.can_access_meeting_deletion_file(text, text) to authenticated;

create or replace function public.prepare_meeting_deletion(p_meeting_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_objects jsonb;
begin
  if v_actor is null
     or not private.has_role(array['director_general', 'responsible_expert', 'followup_expert']::text[]) then
    raise exception 'اجازه حذف جلسه را ندارید' using errcode = '42501';
  end if;

  if p_meeting_id is null or not exists (
    select 1 from public.meetings where id = p_meeting_id
  ) then
    raise exception 'جلسه یافت نشد' using errcode = 'P0002';
  end if;

  delete from private.meeting_deletion_storage_access
  where user_id = v_actor and expires_at <= now();

  with related_files as (
    select distinct fa.bucket_id, fa.object_path
    from public.file_attachments fa
    left join public.actions a on a.id = fa.action_id
    left join public.action_reports r on r.id = fa.report_id
    left join public.actions ra on ra.id = r.action_id
    where fa.meeting_id = p_meeting_id
       or a.meeting_id = p_meeting_id
       or ra.meeting_id = p_meeting_id
  )
  insert into private.meeting_deletion_storage_access(
    user_id, meeting_id, bucket_id, object_path, expires_at
  )
  select v_actor, p_meeting_id, rf.bucket_id, rf.object_path, now() + interval '10 minutes'
  from related_files rf
  on conflict (user_id, bucket_id, object_path)
  do update set meeting_id = excluded.meeting_id, expires_at = excluded.expires_at;

  select coalesce(
    jsonb_agg(jsonb_build_object('bucket_id', rf.bucket_id, 'object_path', rf.object_path)),
    '[]'::jsonb
  )
  into v_objects
  from (
    select distinct d.bucket_id, d.object_path
    from private.meeting_deletion_storage_access d
    where d.user_id = v_actor and d.meeting_id = p_meeting_id and d.expires_at > now()
  ) rf;

  return v_objects;
end;
$$;
revoke all on function public.prepare_meeting_deletion(uuid) from public, anon;
grant execute on function public.prepare_meeting_deletion(uuid) to authenticated;

create or replace function public.finalize_meeting_deletion(p_meeting_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null
     or not private.has_role(array['director_general', 'responsible_expert', 'followup_expert']::text[]) then
    raise exception 'اجازه حذف جلسه را ندارید' using errcode = '42501';
  end if;

  perform 1
  from public.meetings
  where id = p_meeting_id
  for update;

  if not found then
    raise exception 'جلسه یافت نشد' using errcode = 'P0002';
  end if;

  -- Do not remove database references while any actual Storage object remains.
  if exists (
    select 1
    from public.file_attachments fa
    left join public.actions a on a.id = fa.action_id
    left join public.action_reports r on r.id = fa.report_id
    left join public.actions ra on ra.id = r.action_id
    join storage.objects so
      on so.bucket_id = fa.bucket_id and so.name = fa.object_path
    where fa.meeting_id = p_meeting_id
       or a.meeting_id = p_meeting_id
       or ra.meeting_id = p_meeting_id
  ) then
    raise exception 'ابتدا حذف فایل‌های پیوست باید کامل شود؛ اطلاعات جلسه حفظ شد.' using errcode = '55000';
  end if;

  delete from public.notifications n
  where n.related_meeting_id = p_meeting_id
     or n.related_action_id in (
       select a.id from public.actions a where a.meeting_id = p_meeting_id
     );

  delete from public.actions
  where meeting_id = p_meeting_id;

  delete from public.meetings
  where id = p_meeting_id;

  return true;
end;
$$;
revoke all on function public.finalize_meeting_deletion(uuid) from public, anon;
grant execute on function public.finalize_meeting_deletion(uuid) to authenticated;

-- Keep the existing private-file read scope; add access only to the exact,
-- short-lived objects prepared for a user's deletion operation.
drop policy if exists meeting_files_read_related_users on storage.objects;
create policy meeting_files_read_related_users
on storage.objects
for select
to authenticated
using (
  bucket_id = 'meeting-files'
  and (
    (
      (storage.foldername(name))[1] = 'meetings'
      and private.can_access_meeting(((storage.foldername(name))[2])::uuid)
    )
    or (
      (storage.foldername(name))[1] = 'actions'
      and private.can_access_action(((storage.foldername(name))[2])::uuid)
    )
    or private.can_access_meeting_deletion_file(bucket_id, name)
  )
);

-- Managers keep their former delete capability; follow-up experts can delete
-- only objects explicitly listed in their short-lived deletion allow-list.
drop policy if exists meeting_files_delete_manager on storage.objects;
create policy meeting_files_delete_authorized_roles
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'meeting-files'
  and (
    private.is_manager()
    or (
      private.has_role(array['followup_expert']::text[])
      and private.can_access_meeting_deletion_file(bucket_id, name)
    )
  )
);
