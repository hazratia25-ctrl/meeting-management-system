-- Allow signed-in users to submit meeting requests.
-- Row-level security remains responsible for restricting which rows may be inserted.
GRANT INSERT ON TABLE public.meetings TO authenticated;
