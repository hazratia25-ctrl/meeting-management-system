-- Update the director-facing meeting approval notification to show the
-- actual creator and approver, plus the final scheduled status.
CREATE OR REPLACE FUNCTION private.notify_meeting_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_recipient uuid;
  v_old_label text;
  v_new_label text;
  v_reason text;
  v_body text;
  v_title text;
  v_creator_name text;
  v_approver_name text;
  v_weekday text;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status IN ('cancelled', 'postponed', 'revision_submitted') THEN RETURN NEW; END IF;

  IF NEW.status = 'scheduled' AND OLD.status IN ('pending_approval', 'revision_submitted') THEN
    SELECT COALESCE(NULLIF(BTRIM(p.full_name), ''), NULLIF(BTRIM(p.username), ''), 'کاربر سامانه')
      INTO v_creator_name FROM public.profiles p WHERE p.id = NEW.created_by;
    v_creator_name := COALESCE(v_creator_name, 'کاربر سامانه');

    SELECT COALESCE(NULLIF(BTRIM(p.full_name), ''), NULLIF(BTRIM(p.username), ''), 'کاربر سامانه')
      INTO v_approver_name FROM public.profiles p WHERE p.id = NEW.approved_by;
    v_approver_name := COALESCE(v_approver_name, 'کاربر سامانه');

    v_weekday := CASE EXTRACT(DOW FROM NEW.meeting_date)::integer
      WHEN 0 THEN 'یکشنبه' WHEN 1 THEN 'دوشنبه' WHEN 2 THEN 'سه‌شنبه'
      WHEN 3 THEN 'چهارشنبه' WHEN 4 THEN 'پنجشنبه' WHEN 5 THEN 'جمعه'
      WHEN 6 THEN 'شنبه' END;

    v_body := '📌 موضوع جلسه: ' || NEW.subject
      || E'\n📅 تاریخ برگزاری: ' || v_weekday || ' ' || private.to_jalali_date(NEW.meeting_date)
      || E'\n🕒 ساعت: ' || to_char(NEW.start_time, 'HH24:MI')
      || CASE WHEN NEW.end_time IS NOT NULL THEN ' تا ' || to_char(NEW.end_time, 'HH24:MI') ELSE '' END
      || CASE WHEN NULLIF(BTRIM(COALESCE(NEW.location, '')), '') IS NOT NULL
           THEN E'\n📍 مکان: ' || BTRIM(NEW.location) ELSE '' END
      || E'\n\n👤 ثبت‌کننده جلسه: ' || v_creator_name
      || E'\n✅ تأییدکننده جلسه: ' || v_approver_name
      || E'\n\nوضعیت نهایی: برنامه‌ریزی‌شده';

    FOR v_recipient IN
      SELECT DISTINCT ur.user_id
      FROM public.user_roles ur
      JOIN public.profiles p ON p.id = ur.user_id AND p.is_active = true
      WHERE ur.role = 'director_general' AND ur.is_active = true
        AND ur.user_id <> NEW.created_by
        AND (v_actor IS NULL OR ur.user_id <> v_actor)
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id = v_recipient AND n.category = 'meeting_created'
          AND n.related_meeting_id = NEW.id
      ) THEN
        PERFORM private.enqueue_notification_for_roles(
          v_recipient, ARRAY['director_general']::text[],
          'جلسه جدید ثبت و تأیید شد', v_body, 'meeting_created', NEW.id, NULL
        );
      END IF;
    END LOOP;
  END IF;

  v_old_label := CASE OLD.status
    WHEN 'pending_approval' THEN 'در انتظار تأیید'
    WHEN 'revision_submitted' THEN 'اصلاح‌شده؛ آماده بررسی مجدد'
    WHEN 'scheduled' THEN 'برنامه‌ریزی‌شده'
    WHEN 'in_progress' THEN 'در حال برگزاری'
    WHEN 'completed' THEN 'برگزارشده'
    WHEN 'cancelled' THEN 'لغوشده'
    WHEN 'postponed' THEN 'به تعویق افتاده'
    WHEN 'returned_for_revision' THEN 'ارجاع‌شده برای اصلاح'
    WHEN 'rejected' THEN 'ردشده'
    WHEN 'in_follow_up' THEN 'در حال پیگیری'
    WHEN 'closed' THEN 'مختومه'
    ELSE OLD.status END;
  v_new_label := CASE NEW.status
    WHEN 'pending_approval' THEN 'در انتظار تأیید'
    WHEN 'revision_submitted' THEN 'اصلاح‌شده؛ آماده بررسی مجدد'
    WHEN 'scheduled' THEN 'برنامه‌ریزی‌شده'
    WHEN 'in_progress' THEN 'در حال برگزاری'
    WHEN 'completed' THEN 'برگزارشده'
    WHEN 'cancelled' THEN 'لغوشده'
    WHEN 'postponed' THEN 'به تعویق افتاده'
    WHEN 'returned_for_revision' THEN 'ارجاع‌شده برای اصلاح'
    WHEN 'rejected' THEN 'ردشده'
    WHEN 'in_follow_up' THEN 'در حال پیگیری'
    WHEN 'closed' THEN 'مختومه'
    ELSE NEW.status END;

  v_reason := NULLIF(BTRIM(COALESCE(
    NEW.cancellation_reason, NEW.postponement_reason,
    current_setting('app.audit_reason', true), ''
  )), '');

  IF NEW.status = 'returned_for_revision' THEN
    v_title := 'درخواست جلسه برای اصلاح بازگشت داده شد';
    v_body := 'درخواست جلسه «' || NEW.subject || '» برای اصلاح به ثبت‌کننده بازگردانده شد.'
      || CASE WHEN v_reason IS NOT NULL THEN E'\nدلیل: ' || v_reason ELSE '' END;
  ELSIF NEW.status = 'rejected' THEN
    v_title := 'درخواست جلسه رد شد';
    v_body := 'درخواست جلسه «' || NEW.subject || '» رد شد.'
      || CASE WHEN v_reason IS NOT NULL THEN E'\nدلیل: ' || v_reason ELSE '' END;
  ELSE
    v_title := 'تغییر وضعیت جلسه';
    v_body := pg_catalog.format(
      'وضعیت جلسه «%s» از «%s» به «%s» تغییر کرد.%s',
      NEW.subject, v_old_label, v_new_label,
      CASE WHEN v_reason IS NOT NULL THEN E'\nدلیل: ' || v_reason ELSE '' END
    );
  END IF;

  FOR v_recipient IN
    SELECT DISTINCT recipients.user_id
    FROM (
      SELECT NEW.created_by AS user_id
      UNION
      SELECT aa.assignee_id
      FROM public.actions a
      JOIN public.action_assignments aa ON aa.action_id = a.id AND aa.is_current = true
      WHERE a.meeting_id = NEW.id
    ) AS recipients
    JOIN public.profiles p ON p.id = recipients.user_id AND p.is_active = true
    JOIN public.user_roles ur ON ur.user_id = recipients.user_id AND ur.is_active = true
    WHERE recipients.user_id IS NOT NULL
      AND recipients.user_id <> COALESCE(v_actor, '00000000-0000-0000-0000-000000000000'::uuid)
      AND ur.role IN ('responsible_expert', 'followup_expert')
      AND (NEW.status <> 'returned_for_revision' OR ur.role = 'followup_expert')
  LOOP
    PERFORM private.enqueue_notification_for_roles(
      v_recipient,
      CASE WHEN NEW.status = 'returned_for_revision'
        THEN ARRAY['followup_expert']::text[]
        ELSE ARRAY['responsible_expert', 'followup_expert']::text[] END,
      v_title, v_body, 'meeting_status', NEW.id, NULL
    );
  END LOOP;
  RETURN NEW;
END;
$function$;
