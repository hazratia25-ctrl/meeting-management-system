-- Complete event-driven in-app and Bale notifications.
-- Notifications are inserted only for users directly related to the affected item.
-- The existing notifications_enqueue_delivery trigger fans each notification out
-- to in_app and, when the recipient has a verified Bale connection, to Bale.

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
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Cancellation and postponement already create targeted notifications
  -- inside private.manage_meeting_schedule(); avoid duplicate messages.
  IF NEW.status IN ('cancelled', 'postponed') THEN
    RETURN NEW;
  END IF;

  v_old_label := CASE OLD.status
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
    ELSE OLD.status
  END;

  v_new_label := CASE NEW.status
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
    ELSE NEW.status
  END;

  v_reason := NULLIF(BTRIM(COALESCE(
    NEW.cancellation_reason,
    NEW.postponement_reason,
    current_setting('app.audit_reason', true),
    ''
  )), '');

  v_body := pg_catalog.format(
    'وضعیت جلسه «%s» از «%s» به «%s» تغییر کرد.%s',
    NEW.subject,
    v_old_label,
    v_new_label,
    CASE WHEN v_reason IS NOT NULL THEN E'\nدلیل: ' || v_reason ELSE '' END
  );

  FOR v_recipient IN
    SELECT DISTINCT recipients.user_id
    FROM (
      SELECT NEW.created_by AS user_id
      UNION
      SELECT aa.assignee_id
      FROM public.actions a
      JOIN public.action_assignments aa
        ON aa.action_id = a.id AND aa.is_current = true
      WHERE a.meeting_id = NEW.id
    ) AS recipients
    JOIN public.profiles p
      ON p.id = recipients.user_id AND p.is_active = true
    WHERE recipients.user_id IS NOT NULL
      AND (v_actor IS NULL OR recipients.user_id <> v_actor)
  LOOP
    INSERT INTO public.notifications (
      user_id, title, body, category, related_meeting_id
    )
    VALUES (
      v_recipient,
      'تغییر وضعیت جلسه',
      v_body,
      'meeting_status',
      NEW.id
    );
  END LOOP;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS meetings_notify_related_users_on_status_change ON public.meetings;
CREATE TRIGGER meetings_notify_related_users_on_status_change
AFTER UPDATE OF status ON public.meetings
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION private.notify_meeting_status_change();


CREATE OR REPLACE FUNCTION private.notify_action_report_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_action_title text;
  v_meeting_id uuid;
  v_meeting_subject text;
  v_action_creator uuid;
  v_recipient uuid;
  v_actor uuid;
  v_title text;
  v_body text;
BEGIN
  SELECT a.title, a.meeting_id, a.created_by, m.subject
    INTO v_action_title, v_meeting_id, v_action_creator, v_meeting_subject
  FROM public.actions a
  JOIN public.meetings m ON m.id = a.meeting_id
  WHERE a.id = NEW.action_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    FOR v_recipient IN
      SELECT DISTINCT ur.user_id
      FROM public.user_roles ur
      JOIN public.profiles p
        ON p.id = ur.user_id AND p.is_active = true
      WHERE ur.is_active = true
        AND ur.role IN ('director_general', 'responsible_expert')
        AND ur.user_id <> NEW.submitted_by
    LOOP
      INSERT INTO public.notifications (
        user_id, title, body, category, related_meeting_id, related_action_id
      )
      VALUES (
        v_recipient,
        'گزارش پیشرفت جدید برای بررسی ثبت شد',
        pg_catalog.format(
          'برای اقدام «%s» در جلسه «%s»، گزارش پیشرفت با میزان %s%% ثبت شده و در انتظار بررسی است.',
          v_action_title, v_meeting_subject, NEW.progress_percent
        ),
        'action_report',
        v_meeting_id,
        NEW.action_id
      );
    END LOOP;

    RETURN NEW;
  END IF;

  IF OLD.review_status IS DISTINCT FROM NEW.review_status
     AND OLD.review_status = 'pending'
     AND NEW.review_status IN ('approved', 'returned') THEN

    v_actor := NEW.reviewed_by;
    v_title := CASE NEW.review_status
      WHEN 'approved' THEN 'گزارش پیشرفت اقدام تأیید شد'
      ELSE 'گزارش پیشرفت برای اصلاح بازگشت'
    END;

    v_body := pg_catalog.format(
      'گزارش پیشرفت اقدام «%s» در جلسه «%s» با میزان پیشرفت %s%% %s.%s',
      v_action_title,
      v_meeting_subject,
      NEW.progress_percent,
      CASE NEW.review_status WHEN 'approved' THEN 'تأیید شد' ELSE 'برای اصلاح بازگشت' END,
      CASE
        WHEN NEW.review_status = 'returned' AND NULLIF(BTRIM(NEW.review_reason), '') IS NOT NULL
          THEN E'\nدلیل: ' || BTRIM(NEW.review_reason)
        ELSE ''
      END
    );

    FOR v_recipient IN
      SELECT DISTINCT recipients.user_id
      FROM (
        SELECT NEW.submitted_by AS user_id
        UNION
        SELECT v_action_creator AS user_id
        UNION
        SELECT aa.assignee_id
        FROM public.action_assignments aa
        WHERE aa.action_id = NEW.action_id AND aa.is_current = true
      ) AS recipients
      JOIN public.profiles p
        ON p.id = recipients.user_id AND p.is_active = true
      WHERE recipients.user_id IS NOT NULL
        AND (v_actor IS NULL OR recipients.user_id <> v_actor)
    LOOP
      INSERT INTO public.notifications (
        user_id, title, body, category, related_meeting_id, related_action_id
      )
      VALUES (
        v_recipient,
        v_title,
        v_body,
        'action_report',
        v_meeting_id,
        NEW.action_id
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS action_reports_notify_managers_on_insert ON public.action_reports;
CREATE TRIGGER action_reports_notify_managers_on_insert
AFTER INSERT ON public.action_reports
FOR EACH ROW
EXECUTE FUNCTION private.notify_action_report_event();

DROP TRIGGER IF EXISTS action_reports_notify_related_users_on_review ON public.action_reports;
CREATE TRIGGER action_reports_notify_related_users_on_review
AFTER UPDATE OF review_status ON public.action_reports
FOR EACH ROW
WHEN (OLD.review_status IS DISTINCT FROM NEW.review_status)
EXECUTE FUNCTION private.notify_action_report_event();


CREATE OR REPLACE FUNCTION private.notify_user_request_decision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_role_label text;
  v_title text;
  v_body text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status
     OR OLD.status <> 'pending'
     OR NEW.status NOT IN ('approved', 'rejected') THEN
    RETURN NEW;
  END IF;

  v_role_label := CASE NEW.assigned_role
    WHEN 'responsible_expert' THEN 'کارشناس مسئول'
    WHEN 'followup_expert' THEN 'کارشناس پیگیری'
    ELSE NULL
  END;

  IF NEW.status = 'approved' THEN
    v_title := 'درخواست عضویت شما تأیید شد';
    v_body := 'درخواست عضویت شما در سامانه تأیید شد.'
      || CASE WHEN v_role_label IS NOT NULL THEN E'\nنقش تخصیص‌یافته: ' || v_role_label ELSE '' END;
  ELSE
    v_title := 'درخواست عضویت شما رد شد';
    v_body := 'درخواست عضویت شما در سامانه تأیید نشد.'
      || CASE
        WHEN NULLIF(BTRIM(NEW.decision_reason), '') IS NOT NULL
          THEN E'\nدلیل: ' || BTRIM(NEW.decision_reason)
        ELSE ''
      END;
  END IF;

  INSERT INTO public.notifications (user_id, title, body, category)
  SELECT p.id, v_title, v_body, 'user_request'
  FROM public.profiles p
  WHERE p.id = NEW.user_id AND p.is_active = true;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS user_requests_notify_decision ON public.user_requests;
CREATE TRIGGER user_requests_notify_decision
AFTER UPDATE OF status ON public.user_requests
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION private.notify_user_request_decision();


CREATE OR REPLACE FUNCTION private.finalize_action(
  p_action_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_action public.actions%rowtype;
  v_meeting_subject text;
  v_recipient uuid;
  v_title text;
  v_body text;
BEGIN
  IF v_actor IS NULL OR NOT private.is_manager() THEN
    RAISE EXCEPTION 'فقط کارشناس مسئول مجاز به تصمیم نهایی است' USING errcode='42501';
  END IF;
  IF p_decision NOT IN ('completed','returned') THEN
    RAISE EXCEPTION 'تصمیم نهایی معتبر نیست' USING errcode='22023';
  END IF;
  IF p_decision='returned' AND NULLIF(BTRIM(p_reason),'') IS NULL THEN
    RAISE EXCEPTION 'برای بازگشت اقدام، ذکر دلیل الزامی است' USING errcode='22023';
  END IF;

  SELECT * INTO v_action
  FROM public.actions
  WHERE id = p_action_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'اقدام یافت نشد' USING errcode='P0002';
  END IF;
  IF v_action.status <> 'submitted_for_review' THEN
    RAISE EXCEPTION 'اقدام در انتظار تأیید نهایی نیست' USING errcode='22023';
  END IF;

  UPDATE public.actions
  SET status = CASE WHEN p_decision='completed' THEN 'completed' ELSE 'returned' END
  WHERE id = p_action_id;

  SELECT m.subject INTO v_meeting_subject
  FROM public.meetings m
  WHERE m.id = v_action.meeting_id;

  v_title := CASE p_decision
    WHEN 'completed' THEN 'اقدام نهایی و تکمیل شد'
    ELSE 'اقدام برای اصلاح بازگشت'
  END;

  v_body := pg_catalog.format(
    'اقدام «%s» در جلسه «%s» %s.%s',
    v_action.title,
    COALESCE(v_meeting_subject, 'جلسه مرتبط'),
    CASE p_decision WHEN 'completed' THEN 'به‌صورت نهایی تکمیل شد' ELSE 'برای اصلاح بازگردانده شد' END,
    CASE
      WHEN p_decision = 'returned' AND NULLIF(BTRIM(p_reason), '') IS NOT NULL
        THEN E'\nدلیل: ' || BTRIM(p_reason)
      ELSE ''
    END
  );

  FOR v_recipient IN
    SELECT DISTINCT recipients.user_id
    FROM (
      SELECT v_action.created_by AS user_id
      UNION
      SELECT aa.assignee_id
      FROM public.action_assignments aa
      WHERE aa.action_id = p_action_id AND aa.is_current = true
    ) AS recipients
    JOIN public.profiles p
      ON p.id = recipients.user_id AND p.is_active = true
    WHERE recipients.user_id IS NOT NULL
      AND recipients.user_id <> v_actor
  LOOP
    INSERT INTO public.notifications (
      user_id, title, body, category, related_meeting_id, related_action_id
    )
    VALUES (
      v_recipient,
      v_title,
      v_body,
      'action_finalized',
      v_action.meeting_id,
      p_action_id
    );
  END LOOP;

  RETURN p_action_id;
END;
$function$;


CREATE OR REPLACE FUNCTION private.send_daily_meeting_digest()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Tehran')::date;
  v_day_start timestamptz;
  v_director uuid;
  v_lines text;
  v_body text;
  v_count integer := 0;
BEGIN
  v_day_start := v_today::timestamp AT TIME ZONE 'Asia/Tehran';

  SELECT pg_catalog.string_agg(
    E'• ' || pg_catalog.to_char(m.start_time, 'HH24:MI') || ' — ' || m.subject,
    E'\n'
    ORDER BY m.start_time, m.subject
  )
  INTO v_lines
  FROM public.meetings m
  WHERE m.meeting_date = v_today
    AND m.status NOT IN ('cancelled', 'rejected', 'pending_approval', 'returned_for_revision');

  v_body := 'برنامه جلسات امروز'
    || E'\n'
    || COALESCE(v_lines, 'برای امروز جلسه‌ای در برنامه ثبت نشده است.');

  FOR v_director IN
    SELECT DISTINCT ur.user_id
    FROM public.user_roles ur
    JOIN public.profiles p
      ON p.id = ur.user_id AND p.is_active = true
    WHERE ur.role = 'director_general'
      AND ur.is_active = true
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('daily-meeting-digest:' || v_today::text || ':' || v_director::text, 0)
    );

    IF NOT EXISTS (
      SELECT 1
      FROM public.notifications n
      WHERE n.user_id = v_director
        AND n.category = 'daily_meeting_digest'
        AND n.created_at >= v_day_start
        AND n.created_at < v_day_start + interval '1 day'
    ) THEN
      INSERT INTO public.notifications (user_id, title, body, category)
      VALUES (v_director, 'برنامه جلسات امروز', v_body, 'daily_meeting_digest');
      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION private.send_daily_meeting_digest() FROM PUBLIC, anon, authenticated;

-- Supabase pg_cron uses GMT in this project. 04:30 GMT = 08:00 Asia/Tehran.
DO $schedule$
DECLARE
  v_job_id bigint;
BEGIN
  FOR v_job_id IN
    SELECT jobid FROM cron.job WHERE jobname = 'meeting-daily-director-digest'
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'meeting-daily-director-digest',
    '30 4 * * *',
    'SELECT private.send_daily_meeting_digest();'
  );
END;
$schedule$;
