ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS meetings_public_calendar_idx
  ON public.meetings (meeting_date, start_time)
  WHERE is_public IS TRUE
    AND status IN ('scheduled', 'in_progress', 'postponed', 'completed');

CREATE OR REPLACE FUNCTION public.get_public_calendar_meetings()
RETURNS TABLE (
  id uuid,
  meeting_date date,
  start_time time without time zone,
  subject text,
  status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    m.id,
    m.meeting_date,
    m.start_time,
    m.subject,
    m.status
  FROM public.meetings AS m
  WHERE m.is_public IS TRUE
    AND m.status IN ('scheduled', 'in_progress', 'postponed', 'completed')
  ORDER BY m.meeting_date ASC, m.start_time ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_calendar_meetings()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_calendar_meetings()
  TO anon, authenticated;
