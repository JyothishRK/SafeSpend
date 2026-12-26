# Claude connector (MCP)

Lets a user tell Claude "add ₹200 for lunch" or "how much can I spend today?". It runs inside the
existing API, so there is no second service to host.

## Connect

1. In Claude: Settings → Connectors → Add custom connector.
2. URL: `https://<api-host>/mcp`. Leave the OAuth fields empty.
3. Press Connect and sign in with a SafeSpend account. Guest data lives on the device and is not reachable.

## Tools

| Tool | Changes data | Purpose |
| --- | --- | --- |
| `get_overview` | no | Today's expenses, spent, safe to spend today, left this month |
| `list_expenses` | no | Expenses between two days (last 7 by default) |
| `list_categories` | no | Category names |
| `add_expense` | yes | Saves one expense. A repeat within a minute is treated as a retry |
| `delete_expense` | yes | Soft-deletes one expense, as the app does |

Amounts are in main units (rupees). "Today" follows `time_zone`, default `APP_TIMEZONE`
(`Asia/Kolkata`), not the server's clock. The app picks up changes on its next sync.

## Sign-in

OAuth 2.1 authorization code with PKCE (S256), public clients only.

- Discovery: `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-authorization-server`.
- Registration is stateless. Only Claude's callback URLs and loopback `/callback` are accepted.
- Codes last 5 minutes, work once and are held in memory. **Move them to a shared store before running more than one instance.**
- Access tokens last 1 hour and carry the `/mcp` URL as audience, so they do not open `/api/v1`, and app tokens do not open `/mcp`.
- Refresh tokens rotate on each use, last 30 days, and are stored hashed. Reuse outside a 2-minute grace, or a password reset, signs the connector out. So does removing its session (`DELETE /api/v1/me/sessions/:id`).
- Password attempts are limited to 5 a minute for each account.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `API_PUBLIC_URL` | `RENDER_EXTERNAL_URL` | Set it when a custom domain is added: it must equal the URL users enter |
| `APP_TIMEZONE` | `Asia/Kolkata` | |

No database migration is needed.

## Test

`npm test`, then with the server running on a test database: `npm run test:e2e:mcp`.
