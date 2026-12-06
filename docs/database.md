# Database

The application uses the PostgreSQL `ops` schema. Auth account IDs are referenced internally. The browser receives fictional personnel IDs and only the caller receives their own account email.

| Area | Relations |
| --- | --- |
| Ownership | organizations, members, invites, join_limits |
| Authority | clearances, roles, assignments, access |
| Structure | units for departments, divisions, ranks, facilities, zones, task forces, channels, and training |
| Records | records, sections, revisions, attachments |
| Community | channel_members, participants, qualifications, votes, reports, mutes |
| Accountability | notifications, audit, public.ops_signals |

Units are discriminated by kind and share composite tenant references. Records use typed classes and states with dedicated tables for visibility exceptions, sections and history. All organization-owned foreign keys that cross tenant-scoped relations include the organization ID. Polymorphic unit links validate kind and organization in PostgreSQL.

The record index combines tenant, type, and update date. Lists use keyset pagination. Public directory queries include only opted-in organizations and no private roster or record metadata. Full-text search uses a PostgreSQL GIN index on common record fields, followed by authorization. Classified section text is excluded from search in this release.

See `supabase/migrations` for the authoritative schema. Execute migrations in timestamp order.
