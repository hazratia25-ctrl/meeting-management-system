-- Cover the remaining chat foreign keys used by joins and deletion checks.
create index if not exists chat_conversations_created_by_idx
  on public.chat_conversations (created_by);
create index if not exists chat_messages_sender_id_idx
  on public.chat_messages (sender_id);

-- Keep exactly one SELECT policy per client role on public_contacts.
drop policy if exists public_contacts_read_director_all on public.public_contacts;
drop policy if exists public_contacts_read_published on public.public_contacts;

create policy public_contacts_read_published_anon
  on public.public_contacts
  for select
  to anon
  using (is_published = true);

create policy public_contacts_read_visible_authenticated
  on public.public_contacts
  for select
  to authenticated
  using (is_published = true or private.is_director());

-- Match the public contacts query: published rows ordered by display name.
create index if not exists public_contacts_published_display_name_idx
  on public.public_contacts (display_name)
  where is_published = true;
