do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messenger_connections'
  ) then
    alter publication supabase_realtime add table public.messenger_connections;
  end if;
end
$$;
