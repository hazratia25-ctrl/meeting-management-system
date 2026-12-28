CREATE OR REPLACE FUNCTION private.escape_bale_markdown(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $function$
 SELECT replace(replace(replace(replace(COALESCE(p_value,''), E'\\', E'\\\\'), '*', E'\\*'), '_', E'\\_'), chr(96), E'\\' || chr(96));
$function$;

CREATE OR REPLACE FUNCTION private.notify_meeting_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
 v_recipient uuid; v_title text; v_status_label text; v_creator_name text; v_body text;
BEGIN
 SELECT COALESCE(NULLIF(BTRIM(p.full_name),''),NULLIF(BTRIM(p.username),''),'کاربر سامانه')
 INTO v_creator_name FROM public.profiles p WHERE p.id=NEW.created_by;
 v_creator_name:=COALESCE(v_creator_name,'کاربر سامانه');
 v_status_label:=CASE NEW.status
  WHEN 'pending_approval' THEN 'در انتظار تأیید' WHEN 'scheduled' THEN 'برنامه‌ریزی‌شده'
  WHEN 'in_progress' THEN 'در حال برگزاری' WHEN 'completed' THEN 'برگزارشده'
  WHEN 'cancelled' THEN 'لغوشده' WHEN 'postponed' THEN 'به تعویق افتاده'
  WHEN 'returned_for_revision' THEN 'ارجاع‌شده برای اصلاح' WHEN 'rejected' THEN 'ردشده'
  WHEN 'in_follow_up' THEN 'در حال پیگیری' WHEN 'closed' THEN 'مختومه' ELSE 'وضعیت نامشخص' END;
 v_title:=CASE WHEN NEW.status='scheduled' THEN 'جلسه جدید ثبت و تأیید شد'
  WHEN NEW.status='pending_approval' THEN 'درخواست جلسه جدید ثبت شد'
  WHEN NEW.status='returned_for_revision' THEN 'جلسه برای اصلاح ثبت شد' ELSE 'جلسه جدید ثبت شد' END;
 v_body:='جلسه *«'||private.escape_bale_markdown(NEW.subject)||'»* توسط '
  ||private.escape_bale_markdown(v_creator_name)||' ثبت شد و وضعیت آن *«'
  ||private.escape_bale_markdown(v_status_label)||'»* است.'
  ||E'\n*تاریخ:* '||private.to_jalali_date(NEW.meeting_date)
  ||E'\n*ساعت:* '||to_char(NEW.start_time,'HH24:MI')
  ||CASE WHEN NEW.end_time IS NOT NULL THEN ' تا '||to_char(NEW.end_time,'HH24:MI') ELSE '' END
  ||CASE WHEN NULLIF(BTRIM(COALESCE(NEW.location,'')),'') IS NOT NULL
    THEN E'\n*مکان:* '||private.escape_bale_markdown(BTRIM(NEW.location)) ELSE '' END;
 FOR v_recipient IN
  SELECT DISTINCT ur.user_id FROM public.user_roles ur
  JOIN public.profiles p ON p.id=ur.user_id AND p.is_active=true
  WHERE ur.is_active=true AND ur.role IN ('director_general','responsible_expert') AND ur.user_id<>NEW.created_by
 LOOP
  INSERT INTO public.notifications(user_id,title,body,category,related_meeting_id)
  SELECT v_recipient,v_title,v_body,'meeting_created',NEW.id
  WHERE NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=v_recipient
   AND n.category='meeting_created' AND n.related_meeting_id=NEW.id);
 END LOOP;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.manage_meeting_schedule(
 p_meeting_id uuid,p_operation text,p_new_date date,p_new_time time without time zone,p_reason text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
 v_actor uuid:=(SELECT auth.uid()); v_meeting public.meetings%rowtype;
 v_recipient uuid; v_title text; v_body text; v_new_end time without time zone;
BEGIN
 IF v_actor IS NULL OR NOT private.is_manager() THEN RAISE EXCEPTION 'اجازه انجام این عملیات را ندارید' USING errcode='42501'; END IF;
 IF p_meeting_id IS NULL OR NULLIF(BTRIM(p_reason),'') IS NULL THEN RAISE EXCEPTION 'جلسه و دلیل عملیات الزامی است' USING errcode='22023'; END IF;
 SELECT * INTO v_meeting FROM public.meetings WHERE id=p_meeting_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'جلسه یافت نشد' USING errcode='P0002'; END IF;
 IF p_operation='cancel' THEN
  IF v_meeting.status NOT IN ('scheduled','in_progress','postponed') THEN RAISE EXCEPTION 'فقط جلسه برنامه‌ریزی‌شده یا در حال برگزاری قابل لغو است' USING errcode='22023'; END IF;
  UPDATE public.meetings SET status='cancelled',cancellation_reason=BTRIM(p_reason) WHERE id=p_meeting_id;
  v_title:='لغو جلسه';
  v_body:='جلسه *«'||private.escape_bale_markdown(v_meeting.subject)||'»* لغو شد.'
   ||E'\n*دلیل:* *'||private.escape_bale_markdown(BTRIM(p_reason))||'*';
 ELSIF p_operation='postpone' THEN
  IF v_meeting.status NOT IN ('scheduled','in_progress','postponed') THEN RAISE EXCEPTION 'وضعیت فعلی جلسه اجازه تعویق را نمی‌دهد' USING errcode='22023'; END IF;
  IF p_new_date IS NULL OR p_new_time IS NULL THEN RAISE EXCEPTION 'تاریخ و ساعت جدید الزامی است' USING errcode='22023'; END IF;
  IF (p_new_date,p_new_time)=(v_meeting.meeting_date,v_meeting.start_time) THEN RAISE EXCEPTION 'تاریخ و ساعت جدید با زمان فعلی یکسان است' USING errcode='22023'; END IF;
  v_new_end:=p_new_time+(COALESCE(v_meeting.end_time,(v_meeting.start_time+interval '1 hour')::time)-v_meeting.start_time);
  IF v_new_end<=p_new_time THEN RAISE EXCEPTION 'بازه جلسه نمی‌تواند از نیمه‌شب عبور کند؛ ساعت جدید دیگری انتخاب کنید.' USING errcode='22023'; END IF;
  UPDATE public.meetings SET previous_meeting_date=v_meeting.meeting_date,previous_start_time=v_meeting.start_time,
   previous_end_time=v_meeting.end_time,meeting_date=p_new_date,start_time=p_new_time,end_time=v_new_end,
   status='postponed',postponement_reason=BTRIM(p_reason) WHERE id=p_meeting_id;
  v_title:='تغییر زمان جلسه';
  v_body:='زمان جلسه *«'||private.escape_bale_markdown(v_meeting.subject)||'»* تغییر کرد.'
   ||E'\n*زمان جدید:* '||private.to_jalali_date(p_new_date)||' از '||to_char(p_new_time,'HH24:MI')
   ||' تا '||to_char(v_new_end,'HH24:MI')||E'\n*دلیل:* '||private.escape_bale_markdown(BTRIM(p_reason));
 ELSE RAISE EXCEPTION 'عملیات نامعتبر است' USING errcode='22023';
 END IF;
 FOR v_recipient IN
  SELECT DISTINCT ur.user_id FROM public.user_roles ur
  JOIN public.profiles p ON p.id=ur.user_id AND p.is_active=true
  WHERE ur.is_active=true AND ur.user_id<>v_actor AND (
   ur.role='director_general' OR (ur.role='followup_expert' AND (
    ur.user_id=v_meeting.created_by OR EXISTS(
     SELECT 1 FROM public.actions a JOIN public.action_assignments aa ON aa.action_id=a.id AND aa.is_current=true
     WHERE a.meeting_id=p_meeting_id AND aa.assignee_id=ur.user_id))))
 LOOP
  PERFORM private.enqueue_notification_for_roles(v_recipient,
   ARRAY['director_general','followup_expert']::text[],v_title,v_body,'meeting_update',p_meeting_id,NULL);
 END LOOP;
 RETURN p_meeting_id;
END;
$function$;

CREATE OR REPLACE FUNCTION private.notify_meeting_status_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
 v_actor uuid:=(SELECT auth.uid()); v_recipient uuid; v_old_label text; v_new_label text;
 v_reason text; v_body text; v_title text; v_creator_name text; v_approver_name text; v_weekday text;
BEGIN
 IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
 IF NEW.status IN ('cancelled','postponed','revision_submitted') THEN RETURN NEW; END IF;
 IF NEW.status='scheduled' AND OLD.status IN ('pending_approval','revision_submitted') THEN
  SELECT COALESCE(NULLIF(BTRIM(p.full_name),''),NULLIF(BTRIM(p.username),''),'کاربر سامانه')
   INTO v_creator_name FROM public.profiles p WHERE p.id=NEW.created_by;
  v_creator_name:=COALESCE(v_creator_name,'کاربر سامانه');
  SELECT COALESCE(NULLIF(BTRIM(p.full_name),''),NULLIF(BTRIM(p.username),''),'کاربر سامانه')
   INTO v_approver_name FROM public.profiles p WHERE p.id=NEW.approved_by;
  v_approver_name:=COALESCE(v_approver_name,'کاربر سامانه');
  v_weekday:=CASE EXTRACT(DOW FROM NEW.meeting_date)::integer
   WHEN 0 THEN 'یکشنبه' WHEN 1 THEN 'دوشنبه' WHEN 2 THEN 'سه‌شنبه'
   WHEN 3 THEN 'چهارشنبه' WHEN 4 THEN 'پنجشنبه' WHEN 5 THEN 'جمعه' WHEN 6 THEN 'شنبه' END;
  v_body:='*موضوع جلسه:* '||private.escape_bale_markdown(NEW.subject)
   ||E'\n*تاریخ برگزاری:* '||v_weekday||' '||private.to_jalali_date(NEW.meeting_date)
   ||E'\n*ساعت:* '||to_char(NEW.start_time,'HH24:MI')
   ||CASE WHEN NEW.end_time IS NOT NULL THEN ' تا '||to_char(NEW.end_time,'HH24:MI') ELSE '' END
   ||CASE WHEN NULLIF(BTRIM(COALESCE(NEW.location,'')),'') IS NOT NULL
    THEN E'\n*مکان:* '||private.escape_bale_markdown(BTRIM(NEW.location)) ELSE '' END
   ||E'\n\n*ثبت‌کننده جلسه:* '||private.escape_bale_markdown(v_creator_name)
   ||E'\n*تأییدکننده جلسه:* '||private.escape_bale_markdown(v_approver_name)
   ||E'\n\n*وضعیت نهایی:* برنامه‌ریزی‌شده';
  FOR v_recipient IN
   SELECT DISTINCT ur.user_id FROM public.user_roles ur JOIN public.profiles p ON p.id=ur.user_id AND p.is_active=true
   WHERE ur.role='director_general' AND ur.is_active=true AND ur.user_id<>NEW.created_by
    AND (v_actor IS NULL OR ur.user_id<>v_actor)
  LOOP
   IF NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=v_recipient
    AND n.category='meeting_created' AND n.related_meeting_id=NEW.id) THEN
    PERFORM private.enqueue_notification_for_roles(v_recipient,ARRAY['director_general']::text[],
     'جلسه جدید ثبت و تأیید شد',v_body,'meeting_created',NEW.id,NULL);
   END IF;
  END LOOP;
 END IF;
 v_old_label:=CASE OLD.status
  WHEN 'pending_approval' THEN 'در انتظار تأیید' WHEN 'revision_submitted' THEN 'اصلاح‌شده؛ آماده بررسی مجدد'
  WHEN 'scheduled' THEN 'برنامه‌ریزی‌شده' WHEN 'in_progress' THEN 'در حال برگزاری'
  WHEN 'completed' THEN 'برگزارشده' WHEN 'cancelled' THEN 'لغوشده' WHEN 'postponed' THEN 'به تعویق افتاده'
  WHEN 'returned_for_revision' THEN 'ارجاع‌شده برای اصلاح' WHEN 'rejected' THEN 'ردشده'
  WHEN 'in_follow_up' THEN 'در حال پیگیری' WHEN 'closed' THEN 'مختومه' ELSE OLD.status END;
 v_new_label:=CASE NEW.status
  WHEN 'pending_approval' THEN 'در انتظار تأیید' WHEN 'revision_submitted' THEN 'اصلاح‌شده؛ آماده بررسی مجدد'
  WHEN 'scheduled' THEN 'برنامه‌ریزی‌شده' WHEN 'in_progress' THEN 'در حال برگزاری'
  WHEN 'completed' THEN 'برگزارشده' WHEN 'cancelled' THEN 'لغوشده' WHEN 'postponed' THEN 'به تعویق افتاده'
  WHEN 'returned_for_revision' THEN 'ارجاع‌شده برای اصلاح' WHEN 'rejected' THEN 'ردشده'
  WHEN 'in_follow_up' THEN 'در حال پیگیری' WHEN 'closed' THEN 'مختومه' ELSE NEW.status END;
 v_reason:=NULLIF(BTRIM(COALESCE(NEW.cancellation_reason,NEW.postponement_reason,current_setting('app.audit_reason',true),'')),'');
 IF NEW.status='returned_for_revision' THEN
  v_title:='درخواست جلسه برای اصلاح بازگشت داده شد';
  v_body:='درخواست جلسه *«'||private.escape_bale_markdown(NEW.subject)||'»* برای اصلاح به ثبت‌کننده بازگردانده شد.'
   ||CASE WHEN v_reason IS NOT NULL THEN E'\n*دلیل:* '||private.escape_bale_markdown(v_reason) ELSE '' END;
 ELSIF NEW.status='rejected' THEN
  v_title:='درخواست جلسه رد شد';
  v_body:='درخواست جلسه *«'||private.escape_bale_markdown(NEW.subject)||'»* رد شد.'
   ||CASE WHEN v_reason IS NOT NULL THEN E'\n*دلیل:* '||private.escape_bale_markdown(v_reason) ELSE '' END;
 ELSE
  v_title:='تغییر وضعیت جلسه';
  v_body:=pg_catalog.format('وضعیت جلسه *«%s»* از «%s» به «%s» تغییر کرد.%s',
   private.escape_bale_markdown(NEW.subject),v_old_label,v_new_label,
   CASE WHEN v_reason IS NOT NULL THEN E'\n*دلیل:* '||private.escape_bale_markdown(v_reason) ELSE '' END);
 END IF;
 FOR v_recipient IN
  SELECT DISTINCT recipients.user_id FROM (
   SELECT NEW.created_by AS user_id UNION
   SELECT aa.assignee_id FROM public.actions a JOIN public.action_assignments aa
    ON aa.action_id=a.id AND aa.is_current=true WHERE a.meeting_id=NEW.id
  ) AS recipients
  JOIN public.profiles p ON p.id=recipients.user_id AND p.is_active=true
  JOIN public.user_roles ur ON ur.user_id=recipients.user_id AND ur.is_active=true
  WHERE recipients.user_id IS NOT NULL
   AND recipients.user_id<>COALESCE(v_actor,'00000000-0000-0000-0000-000000000000'::uuid)
   AND ur.role IN ('responsible_expert','followup_expert')
   AND (NEW.status<>'returned_for_revision' OR ur.role='followup_expert')
 LOOP
  PERFORM private.enqueue_notification_for_roles(v_recipient,
   CASE WHEN NEW.status='returned_for_revision' THEN ARRAY['followup_expert']::text[]
    ELSE ARRAY['responsible_expert','followup_expert']::text[] END,
   v_title,v_body,'meeting_status',NEW.id,NULL);
 END LOOP;
 RETURN NEW;
END;
$function$;
