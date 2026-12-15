-- Allow the notification worker Edge Function to persist Bale delivery results.
-- Keep privileges limited to the columns it filters and updates.
GRANT SELECT (id) ON TABLE public.notification_deliveries TO service_role;

GRANT UPDATE (
  delivery_status,
  external_message_id,
  error_detail,
  attempted_at,
  delivered_at,
  attempt_count,
  next_attempt_at,
  processing_started_at
) ON TABLE public.notification_deliveries TO service_role;
