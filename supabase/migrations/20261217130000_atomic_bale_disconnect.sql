create or replace function public.disconnect_bale_connection(
  p_user_id uuid,
  p_chat_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_connection_id uuid;
  v_now timestamptz := now();
begin
  update public.messenger_connections
     set is_verified = false,
         chat_id = null,
         verified_at = null,
         updated_at = v_now
   where user_id = p_user_id
     and provider = 'bale'
     and is_verified = true
     and (p_chat_id is null or chat_id = p_chat_id)
  returning id into v_connection_id;

  if v_connection_id is null then
    return false;
  end if;

  update public.verification_codes
     set consumed_at = v_now
   where user_id = p_user_id
     and purpose = 'bale_link'
     and consumed_at is null;

  update public.notification_deliveries d
     set delivery_status = 'failed',
         error_detail = 'Bale connection disconnected by account owner',
         processing_started_at = null
   where d.channel = 'bale'
     and d.delivery_status in ('queued', 'processing')
     and exists (
       select 1
         from public.notifications n
        where n.id = d.notification_id
          and n.user_id = p_user_id
     );

  return true;
end;
$$;

revoke all on function public.disconnect_bale_connection(uuid, text) from public, anon, authenticated;
grant execute on function public.disconnect_bale_connection(uuid, text) to service_role;
