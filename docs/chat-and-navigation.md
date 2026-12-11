# Navigation and staff chat

## Dashboard navigation
- The authenticated dashboard uses a right-to-left, role-aware sidebar.
- The sidebar is fixed on desktop and opens as a right-side drawer on mobile.
- Navigation visibility is derived from the active database role; pending accounts receive a waiting-for-approval screen.
- The interaction pattern follows the VibeFarsi Sidebar guidance (grouped navigation, active route, compact labels and mobile drawer). The current implementation is local project code, not a dependency on a VibeFarsi npm package.

## Staff chat
- One shared room, «گفت‌وگوی عمومی کارکنان», is available to active director-general, responsible-expert and follow-up-expert accounts.
- One-to-one conversations are created on demand and are unique per pair of users.
- Messages are stored in Supabase and delivered to connected clients through Supabase Realtime.
- RLS restricts conversation and message access to active staff who are members of the conversation.
- The exposed RPC functions are SECURITY INVOKER wrappers; privileged operations are implemented in the non-exposed private schema.
- The database migration is in `supabase/migrations/20261211193000_add_private_and_general_staff_chat.sql`.

## Verification boundary
The chat tables, RLS policies, shared room membership and Realtime publication have been verified in the target Supabase project. Full browser-based, two-account end-to-end testing remains necessary after the latest frontend build is deployed.
