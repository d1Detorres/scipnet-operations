# Troubleshooting

- **Registration email fails.** Check SMTP credentials, sender verification, the redirect allowlist, and Auth logs. Default Supabase email only serves organization team addresses.
- **Membership is pending.** The owner or authorized administrator can review it in Personnel. Joining with a code never assigns an administrative role.
- **A record is unavailable.** Check active membership, clearance, facility and department rules, and any named denial. The owner can use the audited recovery action to remove their own accidental denial.
- **Revision conflict.** Reload the current revision and reconcile edits. Autosave applies only to an author's existing draft. Concurrent changes are rejected by the server version check.
- **Realtime appears delayed.** Check the Supabase publication for `public.ops_signals`. The app falls back to periodic authorized refreshes. Browser background tabs may defer checks.
- **The local backend is missing.** Start `npm run dev:local`, then run the frontend with `VITE_LOCAL_API=true`. Local email confirmation is intentionally bypassed for synthetic test accounts.
