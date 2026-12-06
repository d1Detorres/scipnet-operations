# Deployment

## GitHub Pages

1. Under **Settings → Pages**, set the source to **GitHub Actions**.
2. Add repository Actions variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Use the publishable key. Keep all service keys out of GitHub Pages.
3. Push to `main` or run **Test and deploy Operations** manually. The workflow checks types, lint, database security, and two browser projects before publishing.

The frontend supports a GitHub organization/user base path or a custom origin. Update the Auth allowlist and the Edge Function's `OPS_WEB_ORIGINS` setting when moving to a custom domain.

An Operations-only custom origin also isolates browser session storage from other sites served under the same GitHub Pages account origin. Enable it before hosting unrelated or untrusted content on that origin.

## Supabase

Link the Supabase CLI to the intended project and apply the committed migrations. Existing deployed versions are recorded in the project migration ledger. Deploy `delete-account` with `--no-verify-jwt` so that the function can handle CORS preflights. It verifies the bearer token with Supabase Auth inside the function and requires explicit confirmation before administrative deletion.

Set **Authentication → URL Configuration** to the public Operations URL. Allow both exact redirect URLs below, and keep email confirmation enabled.

- `https://d1detorres.github.io/scipnet-operations/?auth=verified`
- `https://d1detorres.github.io/scipnet-operations/?auth=reset`

Under **Authentication → SMTP Settings**, configure a transactional SMTP provider you control. The default Supabase sender only serves organization team addresses and has a low sending limit. Store SMTP credentials in Supabase. Verify an account from outside the Supabase organization and test password recovery after configuration. See [Supabase SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp) and [redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls).

## Hosting capacity

GitHub Pages serves the public frontend. Supabase hosts Auth, PostgreSQL, Realtime, and the account-deletion function. The Free tier currently lists 500 MB of database storage, shared CPU, 5 GB of egress, and 50,000 monthly active users. Those are service allowances, not tested application capacity. Free projects can pause after inactivity. There is no application membership cap. Attachments in this release count toward database storage and are limited to 1 MiB per file. An SMTP provider may have separate quotas or charges. [Supabase pricing](https://supabase.com/pricing)
