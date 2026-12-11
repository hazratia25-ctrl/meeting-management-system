# Realtime and performance architecture

This document records the live-update and query-performance conventions for the meeting-management system.

## Live data paths

- Authenticated operational views use `src/hooks/use-realtime-refresh.ts`. It subscribes only to the tables used by the current view, coalesces cascaded row events for 140 ms, refreshes on focus/visibility return, and removes its channel on unmount.
- Meeting lists, meeting details, review queues, action assignments, action reports, action management, membership approvals, public-contact administration, and director audit views refresh from their relevant Postgres Changes events.
- Chat messages use a conversation-scoped subscription. The conversation list also listens for conversation and membership changes.
- Personal notifications listen for inserts scoped to the signed-in user's user_id.
- The public calendar uses a public Broadcast invalidation topic. The database trigger sends only a meeting identifier and a refresh flag; it never broadcasts subject, guest, description, or other meeting data. Public data is re-read through the sanitized `get_public_calendar_meetings()` RPC.
- Public pages retain a 60-second safety refresh and refresh immediately when the browser regains focus.

## Realtime publication and security

The `supabase_realtime` publication includes the RLS-protected tables used by the live views. Every published public table has RLS enabled. Realtime events are not a replacement for RLS: the database remains the authority for which rows a signed-in user can read. The public calendar Broadcast is an invalidation signal only; clients must call the sanitized RPC to obtain public fields.

## Query and navigation performance

- Dashboard chart queries are bounded to a recent time window and capped at 1,000 rows; the dashboard's visible meeting/action lists are capped at five rows each.
- Action management caps its initial meeting/action working sets at 300 rows before fetching related assignments, history, and attachments.
- The meeting list uses bounded range requests rather than a single unbounded PostgREST response.
- The public contacts list has a partial index matching published rows ordered by display name.
- Remaining chat foreign-key columns are indexed. The public contacts SELECT policies are consolidated to avoid duplicate permissive-policy evaluation for authenticated users.
- Frequently used role-authorized dashboard routes are prefetched after the role is known.
- Do not remove indexes solely because the advisor labels them unused on a newly provisioned, lightly used database. Reassess after representative production traffic.

## Validation

Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run test:xlsx`. Validate live behavior with two authenticated sessions having different roles: create/update a meeting, reassign an action, submit/review a report, add a chat message, create a conversation, and change a public meeting. Confirm each client sees only data permitted by its RLS role. Measure p50/p95 interaction latency under representative data volumes before claiming production performance.
