# Security

Report suspected vulnerabilities privately through repository security reporting or directly to the operator. Omit session tokens, personal data, and private organizational material from public issues.

Supported release: current main branch. Browser builds contain only Supabase publishable client configuration. Private operations are scoped to authenticated tenant members and evaluated through PostgreSQL RPCs. Do not place customer credentials or production fixtures in tests.

The standalone Node adapter is for development and CI. It binds to loopback and uses a separate local authentication store. Deploy with the hosted Supabase backend and review the [authorization model](docs/authorization.md) before extending permissions.
