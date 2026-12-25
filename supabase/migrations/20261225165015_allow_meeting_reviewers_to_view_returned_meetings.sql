-- Allow a meeting request reviewer to read the meeting they returned for revision.
-- This keeps the existing creator/meeting-access rules and adds only the recorded reviewer.

DO $$
DECLARE
  v_def text;
  v_old text := 'm.created_by = v_actor OR private.can_access_meeting(m.id)';
  v_new text := 'm.created_by = v_actor OR private.can_access_meeting(m.id) OR EXISTS (SELECT 1 FROM public.meeting_reviews mr WHERE mr.meeting_id = m.id AND mr.reviewer_id = v_actor)';
  v_count integer;
BEGIN
  SELECT pg_get_functiondef('public.bale_bot_list_meetings(text,text,text,date,integer,integer)'::regprocedure) INTO v_def;
  v_count := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  IF v_count > 0 THEN
    EXECUTE replace(v_def, v_old, v_new);
  ELSIF position(v_new in v_def) = 0 THEN
    RAISE EXCEPTION 'Meeting list reviewer access predicate missing';
  END IF;

  SELECT pg_get_functiondef('public.bale_bot_get_meeting(text,uuid)'::regprocedure) INTO v_def;
  v_count := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  IF v_count > 0 THEN
    EXECUTE replace(v_def, v_old, v_new);
  ELSIF position(v_new in v_def) = 0 THEN
    RAISE EXCEPTION 'Meeting detail reviewer access predicate missing';
  END IF;
END $$;
