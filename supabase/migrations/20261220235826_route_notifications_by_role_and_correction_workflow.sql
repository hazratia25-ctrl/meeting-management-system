-- Migration source synchronized from the live KARA database.

-- Role-specific Bale and in-app notification routing.

CREATE OR REPLACE FUNCTION private.enqueue_notification_for_roles(p_user_id uuid, p_allowed_roles text[], p_title text, p_body text, p_category text, p_related_meeting_id uuid DEFAULT NULL::uuid, p_related_action_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF p_user_id IS NULL OR COALESCE(cardinality(p_allowed_roles), 0) = 0 THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
    WHERE p.id = p_user_id
      AND p.is_active = true
      AND ur.is_active = true
      AND ur.role = ANY (p_allowed_roles)
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications(
    user_id, title, body, category, related_meeting_id, related_action_id
  )
  VALUES (
    p_user_id, p_title, p_body, p_category, p_related_meeting_id, p_related_action_id
  );
END;
$function$

CREATE OR REPLACE FUNCTION private.finalize_action(p_action_id uuid, p_decision text, p_reason text DEFAULT NULL::text)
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
  IF p_decision NOT IN ('completed', 'returned') THEN
    RAISE EXCEPTION 'تصمیم نهایی معتبر نیست' USING errcode='22023';
  END IF;
  IF p_decision = 'returned' AND NULLIF(BTRIM(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'برای بازگشت اقدام، ثبت دلیل الزامی است' USING errcode='22023';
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

  IF p_decision = 'returned'
     AND NOT EXISTS (
       SELECT 1
       FROM public.action_assignments aa
       WHERE aa.action_id = p_action_id AND aa.is_current
     ) THEN
    UPDATE public.action_assignments aa
    SET is_current = true, ended_at = NULL
    WHERE aa.id = (
      SELECT latest.id
      FROM public.action_assignments latest
      WHERE latest.action_id = p_action_id
      ORDER BY latest.assigned_at DESC, latest.id DESC
      LIMIT 1
    );
  END IF;

  UPDATE public.actions
  SET status = CASE WHEN p_decision = 'completed' THEN 'completed' ELSE 'returned' END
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
    CASE
      WHEN p_decision = 'completed' THEN 'به‌صورت نهایی تکمیل شد'
      ELSE 'برای اصلاح بازگردانده شد'
    END,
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
    JOIN public.profiles p ON p.id = recipients.user_id AND p.is_active = true
    JOIN public.user_roles ur ON ur.user_id = recipients.user_id AND ur.is_active = true
    WHERE recipients.user_id IS NOT NULL
      AND recipients.user_id <> v_actor
      AND ur.role IN ('responsible_expert', 'followup_expert')
  LOOP
    PERFORM private.enqueue_notification_for_roles(
      v_recipient,
      ARRAY['responsible_expert', 'followup_expert']::text[],
      v_title,
      v_body,
      'action_finalized',
      v_action.meeting_id,
      p_action_id
    );
  END LOOP;

  RETURN p_action_id;
END;
$function$

CREATE OR REPLACE FUNCTION private.manage_meeting_schedule(p_meeting_id uuid, p_operation text, p_new_date date, p_new_time time without time zone, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_meeting public.meetings%rowtype;
  v_recipient uuid;
  v_title text;
  v_body text;
  v_new_end time without time zone;
BEGIN
  IF v_actor IS NULL OR NOT private.is_manager() THEN
    RAISE EXCEPTION 'اجازه انجام این عملیات را ندارید' USING errcode='42501';
  END IF;
  IF p_meeting_id IS NULL OR NULLIF(BTRIM(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'جلسه و دلیل عملیات الزامی است' USING errcode='22023';
  END IF;

  SELECT * INTO v_meeting
  FROM public.meetings
  WHERE id = p_meeting_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'جلسه یافت نشد' USING errcode='P0002';
  END IF;

  IF p_operation = 'cancel' THEN
    IF v_meeting.status NOT IN ('scheduled', 'in_progress', 'postponed') THEN
      RAISE EXCEPTION 'فقط جلسه برنامه‌ریزی‌شده یا در حال برگزاری قابل لغو است' USING errcode='22023';
    END IF;

    UPDATE public.meetings
    SET status = 'cancelled', cancellation_reason = BTRIM(p_reason)
    WHERE id = p_meeting_id;

    v_title := 'لغو جلسه';
    v_body := 'جلسه «' || v_meeting.subject || '» لغو شد. دلیل: ' || BTRIM(p_reason);

  ELSIF p_operation = 'postpone' THEN
    IF v_meeting.status NOT IN ('scheduled', 'in_progress', 'postponed') THEN
      RAISE EXCEPTION 'وضعیت فعلی جلسه اجازه تعویق را نمی‌دهد' USING errcode='22023';
    END IF;
    IF p_new_date IS NULL OR p_new_time IS NULL THEN
      RAISE EXCEPTION 'تاریخ و ساعت جدید الزامی است' USING errcode='22023';
    END IF;
    IF (p_new_date, p_new_time) = (v_meeting.meeting_date, v_meeting.start_time) THEN
      RAISE EXCEPTION 'تاریخ و ساعت جدید با زمان فعلی یکسان است' USING errcode='22023';
    END IF;

    v_new_end := p_new_time + (
      COALESCE(v_meeting.end_time, (v_meeting.start_time + interval '1 hour')::time)
      - v_meeting.start_time
    );
    IF v_new_end <= p_new_time THEN
      RAISE EXCEPTION 'بازه جلسه نمی‌تواند از نیمه‌شب عبور کند؛ ساعت جدید دیگری انتخاب کنید.' USING errcode='22023';
    END IF;

    UPDATE public.meetings
    SET previous_meeting_date = v_meeting.meeting_date,
        previous_start_time = v_meeting.start_time,
        previous_end_time = v_meeting.end_time,
        meeting_date = p_new_date,
        start_time = p_new_time,
        end_time = v_new_end,
        status = 'postponed',
        postponement_reason = BTRIM(p_reason)
    WHERE id = p_meeting_id;

    v_title := 'تغییر زمان جلسه';
    v_body := 'زمان جلسه «' || v_meeting.subject || '» تغییر کرد. زمان جدید: '
      || private.to_jalali_date(p_new_date) || ' از ' || p_new_time::text
      || ' تا ' || v_new_end::text || '. دلیل: ' || BTRIM(p_reason);
  ELSE
    RAISE EXCEPTION 'عملیات نامعتبر است' USING errcode='22023';
  END IF;

  FOR v_recipient IN
    SELECT DISTINCT ur.user_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id AND p.is_active = true
    WHERE ur.is_active = true
      AND ur.user_id <> v_actor
      AND (
        ur.role = 'director_general'
        OR (
          ur.role = 'followup_expert'
          AND (
            ur.user_id = v_meeting.created_by
            OR EXISTS (
              SELECT 1
              FROM public.actions a
              JOIN public.action_assignments aa
                ON aa.action_id = a.id AND aa.is_current = true
              WHERE a.meeting_id = p_meeting_id
                AND aa.assignee_id = ur.user_id
            )
          )
        )
      )
  LOOP
    PERFORM private.enqueue_notification_for_roles(
      v_recipient,
      ARRAY['director_general', 'followup_expert']::text[],
      v_title,
      v_body,
      'meeting_update',
      p_meeting_id,
      NULL
    );
  END LOOP;

  RETURN p_meeting_id;
END;
$function$

CREATE OR REPLACE FUNCTION private.notify_action_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_action public.actions%rowtype;
BEGIN
  IF NEW.is_current IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_action
  FROM public.actions
  WHERE id = NEW.action_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  PERFORM private.enqueue_notification_for_roles(
    NEW.assignee_id,
    ARRAY['responsible_expert', 'followup_expert']::text[],
    'اقدام جدید به شما ارجاع شد',
    'اقدام «' || v_action.title || '» برای پیگیری به شما تخصیص یافت.',
    'action_assigned',
    v_action.meeting_id,
    v_action.id
  );

  RETURN NEW;
END;
$function$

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
      JOIN public.profiles p ON p.id = ur.user_id AND p.is_active = true
      WHERE ur.is_active = true
        AND ur.role = 'responsible_expert'
        AND ur.user_id <> NEW.submitted_by
    LOOP
      PERFORM private.enqueue_notification_for_roles(
        v_recipient,
        ARRAY['responsible_expert']::text[],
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
      CASE NEW.review_status
        WHEN 'approved' THEN 'تأیید شد'
        ELSE 'برای اصلاح بازگشت'
      END,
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
      JOIN public.profiles p ON p.id = recipients.user_id AND p.is_active = true
      JOIN public.user_roles ur ON ur.user_id = recipients.user_id AND ur.is_active = true
      WHERE recipients.user_id IS NOT NULL
        AND recipients.user_id <> COALESCE(v_actor, '00000000-0000-0000-0000-000000000000'::uuid)
        AND ur.role IN ('responsible_expert', 'followup_expert')
    LOOP
      PERFORM private.enqueue_notification_for_roles(
        v_recipient,
        ARRAY['responsible_expert', 'followup_expert']::text[],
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
$function$

CREATE OR REPLACE FUNCTION private.notify_meeting_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_recipient uuid;
  v_title text;
  v_status_label text;
  v_creator_name text;
  v_body text;
  v_allowed_roles text[];
BEGIN
  IF NEW.status NOT IN ('pending_approval', 'scheduled') THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(
    NULLIF(BTRIM(p.full_name), ''),
    NULLIF(BTRIM(p.username), ''),
    'کاربر سامانه'
  )
  INTO v_creator_name
  FROM public.profiles p
  WHERE p.id = NEW.created_by;

  v_creator_name := COALESCE(v_creator_name, 'کاربر سامانه');

  v_status_label := CASE NEW.status
    WHEN 'pending_approval' THEN 'در انتظار تأیید'
    ELSE 'برنامه‌ریزی‌شده'
  END;

  v_title := CASE NEW.status
    WHEN 'scheduled' THEN 'جلسه جدید ثبت و تأیید شد'
    ELSE 'درخواست جلسه جدید ثبت شد'
  END;

  v_body := 'جلسه «' || NEW.subject || '» توسط ' || v_creator_name
    || ' ثبت شد و وضعیت آن «' || v_status_label || '» است.'
    || E'\nتاریخ: ' || private.to_jalali_date(NEW.meeting_date)
    || E'\nساعت: ' || to_char(NEW.start_time, 'HH24:MI')
    || CASE WHEN NEW.end_time IS NOT NULL THEN ' تا ' || to_char(NEW.end_time, 'HH24:MI') ELSE '' END
    || CASE
         WHEN NULLIF(BTRIM(COALESCE(NEW.location, '')), '') IS NOT NULL
         THEN E'\nمکان: ' || BTRIM(NEW.location)
         ELSE ''
       END;

  v_allowed_roles := CASE
    WHEN NEW.status = 'scheduled'
      THEN ARRAY['director_general', 'responsible_expert']::text[]
    ELSE ARRAY['responsible_expert']::text[]
  END;

  FOR v_recipient IN
    SELECT DISTINCT ur.user_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id AND p.is_active = true
    WHERE ur.is_active = true
      AND ur.user_id <> NEW.created_by
      AND (
        (NEW.status = 'scheduled' AND ur.role IN ('director_general', 'responsible_expert'))
        OR
        (NEW.status = 'pending_approval' AND ur.role = 'responsible_expert')
      )
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.notifications n
      WHERE n.user_id = v_recipient
        AND n.category = 'meeting_created'
        AND n.related_meeting_id = NEW.id
    ) THEN
      PERFORM private.enqueue_notification_for_roles(
        v_recipient, v_allowed_roles, v_title, v_body, 'meeting_created', NEW.id, NULL
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$function$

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
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- These have their own targeted notification route.
  IF NEW.status IN ('cancelled', 'postponed', 'revision_submitted') THEN
    RETURN NEW;
  END IF;

  -- When a request is approved (including an edited/resubmitted request),
  -- notify the director only now that it has actually become scheduled.
  IF NEW.status = 'scheduled'
     AND OLD.status IN ('pending_approval', 'revision_submitted') THEN

    SELECT COALESCE(
      NULLIF(BTRIM(p.full_name), ''),
      NULLIF(BTRIM(p.username), ''),
      'کاربر سامانه'
    )
    INTO v_creator_name
    FROM public.profiles p
    WHERE p.id = NEW.created_by;

    v_creator_name := COALESCE(v_creator_name, 'کاربر سامانه');

    v_body := 'جلسه «' || NEW.subject || '» توسط ' || v_creator_name
      || ' تأیید و برنامه‌ریزی شد.'
      || E'\nتاریخ: ' || private.to_jalali_date(NEW.meeting_date)
      || E'\nساعت: ' || to_char(NEW.start_time, 'HH24:MI')
      || CASE WHEN NEW.end_time IS NOT NULL THEN ' تا ' || to_char(NEW.end_time, 'HH24:MI') ELSE '' END
      || CASE
           WHEN NULLIF(BTRIM(COALESCE(NEW.location, '')), '') IS NOT NULL
           THEN E'\nمکان: ' || BTRIM(NEW.location)
           ELSE ''
         END;

    FOR v_recipient IN
      SELECT DISTINCT ur.user_id
      FROM public.user_roles ur
      JOIN public.profiles p ON p.id = ur.user_id AND p.is_active = true
      WHERE ur.role = 'director_general'
        AND ur.is_active = true
        AND ur.user_id <> NEW.created_by
        AND (v_actor IS NULL OR ur.user_id <> v_actor)
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id = v_recipient
          AND n.category = 'meeting_created'
          AND n.related_meeting_id = NEW.id
      ) THEN
        PERFORM private.enqueue_notification_for_roles(
          v_recipient,
          ARRAY['director_general']::text[],
          'جلسه جدید ثبت و تأیید شد',
          v_body,
          'meeting_created',
          NEW.id,
          NULL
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
    ELSE OLD.status
  END;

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
    ELSE NEW.status
  END;

  v_reason := NULLIF(BTRIM(COALESCE(
    NEW.cancellation_reason,
    NEW.postponement_reason,
    current_setting('app.audit_reason', true),
    ''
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
      NEW.subject,
      v_old_label,
      v_new_label,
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
      JOIN public.action_assignments aa
        ON aa.action_id = a.id AND aa.is_current = true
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
        ELSE ARRAY['responsible_expert', 'followup_expert']::text[]
      END,
      v_title,
      v_body,
      'meeting_status',
      NEW.id,
      NULL
    );
  END LOOP;

  RETURN NEW;
END;
$function$

CREATE OR REPLACE FUNCTION private.update_meeting_details(p_meeting_id uuid, p_meeting_date date, p_start_time time without time zone, p_end_time time without time zone, p_subject text, p_description text, p_guest_names text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_manager() THEN
    RAISE EXCEPTION 'اجازه ویرایش جزئیات جلسه را ندارید' USING errcode='42501';
  END IF;

  RETURN private.update_meeting_details(
    p_meeting_id,
    p_meeting_date,
    p_start_time,
    p_end_time,
    p_subject,
    p_description,
    NULL::text,
    p_guest_names
  );
END;
$function$

CREATE OR REPLACE FUNCTION private.update_meeting_details(p_meeting_id uuid, p_meeting_date date, p_start_time time without time zone, p_end_time time without time zone, p_subject text, p_description text, p_location text, p_guest_names text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_meeting public.meetings%rowtype;
  v_recipient uuid;
  v_schedule_changed boolean;
  v_is_followup boolean;
BEGIN
  v_is_followup := private.has_role(ARRAY['followup_expert']::text[]);

  IF v_actor IS NULL OR NOT (private.is_manager() OR v_is_followup) THEN
    RAISE EXCEPTION 'اجازه ویرایش جزئیات این جلسه را ندارید' USING errcode='42501';
  END IF;

  IF p_meeting_id IS NULL
     OR p_meeting_date IS NULL
     OR p_start_time IS NULL
     OR p_end_time IS NULL
     OR p_end_time <= p_start_time
     OR NULLIF(BTRIM(p_subject), '') IS NULL
     OR length(BTRIM(p_subject)) > 300
     OR length(BTRIM(COALESCE(p_location, ''))) > 300 THEN
    RAISE EXCEPTION 'تاریخ، ساعت شروع، ساعت پایان، موضوع و مکان معتبر الزامی است' USING errcode='22023';
  END IF;

  IF COALESCE(cardinality(p_guest_names), 0) > 30 THEN
    RAISE EXCEPTION 'حداکثر ۳۰ مهمان قابل ثبت است' USING errcode='22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(p_guest_names, ARRAY[]::text[])) AS g(name)
    WHERE NULLIF(BTRIM(g.name), '') IS NULL OR length(BTRIM(g.name)) > 200
  ) THEN
    RAISE EXCEPTION 'نام مهمان خالی یا بیش از حد مجاز است' USING errcode='22023';
  END IF;

  SELECT * INTO v_meeting
  FROM public.meetings
  WHERE id = p_meeting_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'جلسه یافت نشد' USING errcode='P0002';
  END IF;

  IF v_meeting.status NOT IN ('scheduled', 'in_progress', 'postponed')
     AND NOT v_is_followup THEN
    RAISE EXCEPTION 'فقط جلسه تأییدشده و فعال قابل ویرایش است' USING errcode='22023';
  END IF;

  v_schedule_changed := (
    p_meeting_date, p_start_time, p_end_time
  ) IS DISTINCT FROM (
    v_meeting.meeting_date, v_meeting.start_time, v_meeting.end_time
  );

  UPDATE public.meetings
  SET previous_meeting_date = CASE WHEN v_schedule_changed THEN v_meeting.meeting_date ELSE previous_meeting_date END,
      previous_start_time = CASE WHEN v_schedule_changed THEN v_meeting.start_time ELSE previous_start_time END,
      previous_end_time = CASE WHEN v_schedule_changed THEN v_meeting.end_time ELSE previous_end_time END,
      meeting_date = p_meeting_date,
      start_time = p_start_time,
      end_time = p_end_time,
      subject = BTRIM(p_subject),
      description = NULLIF(BTRIM(COALESCE(p_description, '')), ''),
      location = NULLIF(BTRIM(COALESCE(p_location, '')), '')
  WHERE id = p_meeting_id;

  v_meeting.subject := BTRIM(p_subject);

  DELETE FROM public.meeting_guests
  WHERE meeting_id = p_meeting_id;

  INSERT INTO public.meeting_guests(meeting_id, guest_name)
  SELECT p_meeting_id, trimmed.name
  FROM (
    SELECT DISTINCT BTRIM(g.name) AS name
    FROM unnest(COALESCE(p_guest_names, ARRAY[]::text[])) AS g(name)
    WHERE NULLIF(BTRIM(g.name), '') IS NOT NULL
  ) trimmed;

  FOR v_recipient IN
    SELECT DISTINCT recipients.user_id
    FROM (
      SELECT v_meeting.created_by AS user_id
      UNION
      SELECT aa.assignee_id
      FROM public.actions a
      JOIN public.action_assignments aa
        ON aa.action_id = a.id AND aa.is_current = true
      WHERE a.meeting_id = p_meeting_id
    ) AS recipients
    JOIN public.profiles p ON p.id = recipients.user_id AND p.is_active = true
    JOIN public.user_roles ur ON ur.user_id = recipients.user_id AND ur.is_active = true
    WHERE recipients.user_id IS NOT NULL
      AND recipients.user_id <> v_actor
      AND ur.role IN ('responsible_expert', 'followup_expert')
  LOOP
    PERFORM private.enqueue_notification_for_roles(
      v_recipient,
      ARRAY['responsible_expert', 'followup_expert']::text[],
      CASE WHEN v_schedule_changed THEN 'تغییر زمان و جزئیات جلسه' ELSE 'ویرایش جزئیات جلسه' END,
      CASE
        WHEN v_schedule_changed THEN
          'جزئیات جلسه «' || v_meeting.subject || '» به‌روزرسانی شد. زمان جدید: '
          || private.to_jalali_date(p_meeting_date) || ' از ' || p_start_time::text
          || ' تا ' || p_end_time::text || '، مکان: '
          || COALESCE(NULLIF(BTRIM(p_location), ''), 'ثبت نشده') || '.'
        ELSE
          'جزئیات جلسه «' || v_meeting.subject || '» ویرایش شد.'
      END,
      'meeting_update',
      p_meeting_id,
      NULL
    );
  END LOOP;

  RETURN p_meeting_id;
END;
$function$

CREATE OR REPLACE FUNCTION public.resubmit_returned_meeting(p_meeting_id uuid, p_meeting_date date, p_start_time time without time zone, p_end_time time without time zone, p_subject text, p_location text, p_description text, p_is_public boolean, p_guest_names text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_meeting public.meetings%ROWTYPE;
  v_recipient uuid;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
    WHERE p.id = v_actor AND p.is_active = true AND ur.is_active = true
  ) THEN
    RAISE EXCEPTION 'حساب کاربری فعال برای ارسال اصلاحات معتبر نیست' USING errcode='42501';
  END IF;

  IF p_meeting_id IS NULL
     OR p_meeting_date IS NULL
     OR p_start_time IS NULL
     OR p_end_time IS NULL
     OR p_end_time <= p_start_time
     OR NULLIF(BTRIM(p_subject), '') IS NULL
     OR length(BTRIM(p_subject)) < 3
     OR length(BTRIM(p_subject)) > 300
     OR length(BTRIM(COALESCE(p_location, ''))) > 300 THEN
    RAISE EXCEPTION 'موضوع، تاریخ، ساعت شروع و پایان و مکان جلسه را بررسی کنید؛ ساعت پایان باید بعد از شروع باشد' USING errcode='22023';
  END IF;

  IF COALESCE(cardinality(p_guest_names), 0) > 30 THEN
    RAISE EXCEPTION 'حداکثر ۳۰ مهمان قابل ثبت است' USING errcode='22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(p_guest_names, ARRAY[]::text[])) AS g(name)
    WHERE NULLIF(BTRIM(g.name), '') IS NULL OR length(BTRIM(g.name)) > 200
  ) THEN
    RAISE EXCEPTION 'نام مهمان خالی یا بیش از حد مجاز است' USING errcode='22023';
  END IF;

  SELECT *
  INTO v_meeting
  FROM public.meetings
  WHERE id = p_meeting_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'درخواست جلسه یافت نشد' USING errcode='P0002';
  END IF;

  IF v_meeting.created_by <> v_actor THEN
    RAISE EXCEPTION 'فقط ثبت‌کننده درخواست می‌تواند اصلاحات آن را ارسال کند' USING errcode='42501';
  END IF;

  IF v_meeting.status <> 'returned_for_revision' THEN
    RAISE EXCEPTION 'این درخواست در وضعیت بازگشت برای اصلاح قرار ندارد' USING errcode='22023';
  END IF;

  IF (p_meeting_date, p_start_time, p_end_time)
     IS NOT DISTINCT FROM
     (v_meeting.meeting_date, v_meeting.start_time, v_meeting.end_time) THEN
    PERFORM set_config('app.allow_meeting_overlap', 'true', true);
  END IF;

  PERFORM set_config(
    'app.audit_reason',
    'ثبت اصلاحات و ارسال مجدد درخواست برای بررسی',
    true
  );

  UPDATE public.meetings
  SET previous_meeting_date = CASE
        WHEN (p_meeting_date, p_start_time, p_end_time)
             IS DISTINCT FROM
             (v_meeting.meeting_date, v_meeting.start_time, v_meeting.end_time)
        THEN v_meeting.meeting_date ELSE previous_meeting_date END,
      previous_start_time = CASE
        WHEN (p_meeting_date, p_start_time, p_end_time)
             IS DISTINCT FROM
             (v_meeting.meeting_date, v_meeting.start_time, v_meeting.end_time)
        THEN v_meeting.start_time ELSE previous_start_time END,
      previous_end_time = CASE
        WHEN (p_meeting_date, p_start_time, p_end_time)
             IS DISTINCT FROM
             (v_meeting.meeting_date, v_meeting.start_time, v_meeting.end_time)
        THEN v_meeting.end_time ELSE previous_end_time END,
      meeting_date = p_meeting_date,
      start_time = p_start_time,
      end_time = p_end_time,
      subject = BTRIM(p_subject),
      location = NULLIF(BTRIM(COALESCE(p_location, '')), ''),
      description = NULLIF(BTRIM(COALESCE(p_description, '')), ''),
      is_public = COALESCE(p_is_public, false),
      status = 'revision_submitted'
  WHERE id = p_meeting_id;

  DELETE FROM public.meeting_guests mg
  WHERE mg.meeting_id = p_meeting_id
    AND (
      NOT EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p_guest_names, ARRAY[]::text[])) AS g(name)
        WHERE BTRIM(g.name) = mg.guest_name
      )
      OR EXISTS (
        SELECT 1
        FROM public.meeting_guests duplicate
        WHERE duplicate.meeting_id = mg.meeting_id
          AND duplicate.guest_name = mg.guest_name
          AND duplicate.id < mg.id
      )
    );

  INSERT INTO public.meeting_guests(meeting_id, guest_name)
  SELECT p_meeting_id, trimmed.name
  FROM (
    SELECT DISTINCT BTRIM(g.name) AS name
    FROM unnest(COALESCE(p_guest_names, ARRAY[]::text[])) AS g(name)
    WHERE NULLIF(BTRIM(g.name), '') IS NOT NULL
  ) trimmed
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.meeting_guests existing
    WHERE existing.meeting_id = p_meeting_id
      AND existing.guest_name = trimmed.name
  );

  FOR v_recipient IN
    SELECT DISTINCT ur.user_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id AND p.is_active = true
    WHERE ur.is_active = true
      AND ur.role = 'responsible_expert'
      AND ur.user_id <> v_actor
  LOOP
    PERFORM private.enqueue_notification_for_roles(
      v_recipient,
      ARRAY['responsible_expert']::text[],
      'اصلاحات جلسه انجام شد و برای بررسی مجدد ارسال شد',
      'درخواست جلسه «' || BTRIM(p_subject) || '» پس از انجام اصلاحات توسط ثبت‌کننده، برای بررسی مجدد ارسال شد.',
      'meeting_resubmitted',
      p_meeting_id,
      NULL
    );
  END LOOP;

  RETURN p_meeting_id;
END;
$function$

REVOKE ALL ON FUNCTION private.enqueue_notification_for_roles(uuid,text[],text,text,text,uuid,uuid) FROM PUBLIC, anon, authenticated;

