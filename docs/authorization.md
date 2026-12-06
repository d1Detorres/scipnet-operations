# Authorization

1. Confirm the authenticated account has active, unexpired membership in the requested organization.
2. Apply independent access domains for applications and private channels.
3. Reject a direct denial before considering user-specific grants.
4. Apply author/reviewer rules for drafts and documents under review.
5. Apply an active named grant or the ordinary clearance, department, division, rank, role, task force, and optional facility conditions.
6. Evaluate section access separately. Attachments inherit both record and optional section access.
7. Require separate administrative permissions for each mutation, including its facility or department scope. Owner-only functions manage roles, permanent and temporary clearance, and ownership transfer. A high clearance alone grants no administrative authority.

Application tables default to no direct browser access. RLS is enabled throughout the operations schema. The only directly granted table is the per-user realtime signal, which has an authenticated RLS policy for current membership. Controlled RPCs use explicit authenticated identity checks and a fixed search path.

Audit rows are server-generated. Ordinary clients and organization administrators have no audit-write endpoint. Audit visibility also checks access to classified target records. The owner can remove a named denial against their own account using a separately audited recovery operation, which never returns record contents.

Revocation is immediate on the next server request. Material already viewed, copied, or downloaded may persist outside the service. Download via the application passes the handler’s current authorization check.
