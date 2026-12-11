UPDATE public.public_schedules
SET is_published = false
WHERE is_published IS TRUE;

DROP POLICY IF EXISTS public_schedules_read_published
  ON public.public_schedules;

REVOKE ALL PRIVILEGES ON TABLE public.public_schedules
  FROM PUBLIC, anon, authenticated;
