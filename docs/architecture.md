# Architecture

Vite serves a React and TypeScript SPA on GitHub Pages. Hash routes support reloads and shared links under the repository path. The application loads the workspace and public demonstration as separate bundles. The demo is read-only sample data and has no access to authenticated organization data.

Supabase Auth provides the hosted account identity. PostgreSQL stores organization-specific fictional identities and gated records. The public RPC functions validate account membership and tenant scope, execute mutations in a transaction, and write durable audit records. Markdown is rendered without raw HTML or external inline images. Private uploads are authenticated byte downloads without public or signed links.

Realtime sends a per-recipient change counter. A connected client refreshes through the same authenticated RPCs used during navigation. A periodic refresh covers reconnects and authorization changes. The loopback development adapter uses the same SQL with scoped polling. It stores synthetic accounts and sessions in a private local PostgreSQL database.

## Expansion

Build future game and Discord integrations as trusted server adapters with explicitly scoped account linking, event delivery and permissions. Neither the client bundle nor third-party integrations should receive administrative credentials or private subscription streams. No external integrations are enabled.

The launch uses small authenticated PostgreSQL attachments. Larger deployments should use a private object pipeline with an authenticated gateway, quarantine and scanning, content retention policies, and dedicated quotas. Use a background queue for batched notification fan-out on large communities. Keep the authorization gate on the read path.

Candidate extensions include multi-assignment rank records, configurable application questionnaires and automatic actions, emergency protocol templates, independent chat conversations and threaded messages, admin appeals, and organization configuration restore.
