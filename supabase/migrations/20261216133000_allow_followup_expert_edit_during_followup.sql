-- Follow-up experts may edit linked meeting details while the meeting is
-- in follow-up. The two manager roles retain their previous status scope.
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
          select 1 from public.meetings m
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

  select * into v_meeting
  from public.meetings
  where id = p_meeting_id
  for update;

  if not found then
    raise exception 'جلسه یافت نشد' using errcode = 'P0002';
  end if;

  if v_meeting.status not in ('scheduled', 'in_progress', 'postponed')
     and not (
       v_meeting.status = 'in_follow_up'
       and private.has_role(array['followup_expert']::text[])
       and not private.is_manager()
     ) then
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

  delete from public.meeting_guests where meeting_id = p_meeting_id;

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
