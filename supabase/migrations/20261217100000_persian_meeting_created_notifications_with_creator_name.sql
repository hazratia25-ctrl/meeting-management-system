CREATE OR REPLACE FUNCTION private.notify_meeting_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_recipient uuid;
  v_title text;
  v_status_label text;
  v_creator_name text;
  v_body text;
BEGIN
  SELECT COALESCE(NULLIF(BTRIM(p.full_name), ''), NULLIF(BTRIM(p.username), ''), 'کاربر سامانه')
    INTO v_creator_name
  FROM public.profiles p WHERE p.id = NEW.created_by;
  v_creator_name := COALESCE(v_creator_name, 'کاربر سامانه');

  v_status_label := CASE NEW.status
    WHEN 'pending_approval' THEN 'در انتظار تأیید'
    WHEN 'scheduled' THEN 'برنامه‌ریزی‌شده'
    WHEN 'in_progress' THEN 'در حال برگزاری'
    WHEN 'completed' THEN 'برگزارشده'
    WHEN 'cancelled' THEN 'لغوشده'
    WHEN 'postponed' THEN 'به تعویق افتاده'
    WHEN 'returned_for_revision' THEN 'ارجاع‌شده برای اصلاح'
    WHEN 'rejected' THEN 'ردشده'
    WHEN 'in_follow_up' THEN 'در حال پیگیری'
    WHEN 'closed' THEN 'مختومه'
    WHEN 'approved' THEN 'تأییدشده'
    ELSE 'وضعیت نامشخص'
  END;

  IF NEW.status = 'scheduled' THEN
    v_title := 'جلسه جدید ثبت و تأیید شد';
  ELSIF NEW.status = 'pending_approval' THEN
    v_title := 'درخواست جلسه جدید ثبت شد';
  ELSIF NEW.status = 'returned_for_revision' THEN
    v_title := 'جلسه برای اصلاح ثبت شد';
  ELSE
    v_title := 'جلسه جدید ثبت شد';
  END IF;

  v_body := 'جلسه «' || NEW.subject || '» توسط ' || v_creator_name
    || ' ثبت شد و وضعیت آن «' || v_status_label || '» است.'
    || E'\nتاریخ: ' || to_char(NEW.meeting_date, 'YYYY-MM-DD')
    || E'\nساعت: ' || to_char(NEW.start_time, 'HH24:MI')
    || CASE WHEN NEW.end_time IS NOT NULL THEN ' تا ' || to_char(NEW.end_time, 'HH24:MI') ELSE '' END
    || CASE WHEN NULLIF(BTRIM(COALESCE(NEW.location, '')), '') IS NOT NULL
       THEN E'\nمکان: ' || BTRIM(NEW.location) ELSE '' END;

  FOR v_recipient IN
    SELECT DISTINCT ur.user_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id AND p.is_active = true
    WHERE ur.is_active = true
      AND ur.role IN ('director_general', 'responsible_expert')
      AND ur.user_id <> NEW.created_by
  LOOP
    INSERT INTO public.notifications(user_id, title, body, category, related_meeting_id)
    SELECT v_recipient, v_title, v_body, 'meeting_created', NEW.id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = v_recipient AND n.category = 'meeting_created'
        AND n.related_meeting_id = NEW.id
    );
  END LOOP;
  RETURN NEW;
END;
$function$;