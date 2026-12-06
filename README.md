# SCiPNET Operations

An unofficial SCP Foundation roleplaying platform for persistent organizations, authorized records, and live fictional operations.

- [Live site and read-only demo](https://d1detorres.github.io/scipnet-operations/#/demo)
- [SCiPNET Archives](https://d1detorres.github.io/scipnet-archives/)
- [Hosted deployment](docs/deployment.md) · [Architecture](docs/architecture.md) · [Database](docs/database.md) · [Authorization](docs/authorization.md)

## Run locally

Use Node.js 24 and npm. The development adapter uses a local persistent PostgreSQL instance through PGlite. It does not need Docker or a Supabase account.

```sh
npm ci
npm run dev:local
```

In a second terminal, set `VITE_LOCAL_API=true` and run `npm run dev`. PowerShell example:

```powershell
$env:VITE_LOCAL_API='true'
npm run dev
```

The local server binds to 127.0.0.1 on port 8761. It creates local test accounts with server-hashed passwords and HttpOnly sessions. Email verification and email delivery are Supabase production features. Use synthetic identities with the local adapter. Development rows live in ignored `.ops-data/`.

## Play

1. Register and confirm your email, then create an organization or join with a group access code.
2. Owners can generate codes under **Organization settings**. A blank maximum use count makes a code reusable. Expiry and guest access are optional.
3. Review pending members in **Personnel**. Use role assignments for administrative authority and permanent or temporary clearance for information access.
4. Open **Documents** to create a draft or publish an authorized record. Add classified sections after saving the record. Attachments can inherit a section’s access.
5. Use **Incidents**, **Facilities**, **Events**, **Operations**, and **Communications** to coordinate a fictional session. Ctrl+K or Cmd+K searches authorized records.

## Quality checks

```sh
npm run check
npm run lint
npm test
npx playwright install chromium
npm run test:e2e
npm run test:scale
npm run build
```

Browser tests start the local adapter and exercise separate accounts. Set `TEST_SITE_URL` for deployment smoke checks, `CAPTURE_DIR` for screenshots, or `BROWSER_CHANNEL=chrome` to use an installed Chrome. The hosted smoke suite covers the public interface. It skips synthetic-account scenarios unless run against the local adapter.

See [contributing](CONTRIBUTING.md), [security reporting](SECURITY.md), [licensing](CONTENT-LICENSE.md), and [troubleshooting](docs/troubleshooting.md).
