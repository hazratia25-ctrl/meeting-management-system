-- Add RLS-protected tables used by live dashboards and operational views.
-- Every table in this publication has row-level security enabled.
alter publication supabase_realtime add table
  public.assignment_history,
  public.audit_logs,
  public.chat_conversation_members,
  public.chat_conversations,
  public.file_attachments,
  public.meeting_guests,
  public.meeting_reviews,
  public.profiles,
  public.user_requests,
  public.user_roles;
