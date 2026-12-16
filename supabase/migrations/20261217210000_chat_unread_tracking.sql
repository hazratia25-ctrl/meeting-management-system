-- Persist per-user chat read state so unread indicators are accurate across devices.
-- Existing conversations start as read; only messages received after this migration
-- will count as unread until a member opens the corresponding conversation.

ALTER TABLE public.chat_conversation_members
  ADD COLUMN IF NOT EXISTS last_read_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.get_unread_chat_count()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT COUNT(*)::integer
  FROM public.chat_conversation_members AS cm
  JOIN public.chat_messages AS msg
    ON msg.conversation_id = cm.conversation_id
  WHERE cm.user_id = (SELECT auth.uid())
    AND msg.sender_id <> (SELECT auth.uid())
    AND msg.created_at > cm.last_read_at;
$function$;

REVOKE ALL ON FUNCTION public.get_unread_chat_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unread_chat_count() TO authenticated;

CREATE OR REPLACE FUNCTION public.chat_mark_conversation_read(p_conversation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'برای ثبت وضعیت خواندن، ورود به حساب الزامی است.'
      USING errcode = '42501';
  END IF;

  IF NOT private.is_chat_member(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'دسترسی به این گفت‌وگو مجاز نیست.'
      USING errcode = '42501';
  END IF;

  UPDATE public.chat_conversation_members
  SET last_read_at = now()
  WHERE conversation_id = p_conversation_id
    AND user_id = v_user_id;

  RETURN FOUND;
END;
$function$;

REVOKE ALL ON FUNCTION public.chat_mark_conversation_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_mark_conversation_read(uuid) TO authenticated;
