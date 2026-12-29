# Claude connector (MCP)

Lets a user tell Claude "add ₹200 for lunch" or "how much can I spend today?". It runs inside the
existing API, so there is no second service to host.

Public guide: `/connect.html` on the web app. Publishing: [06-DIRECTORY-LISTING.md](06-DIRECTORY-LISTING.md).

## Connect

1. In Claude: Settings → Connectors → Add custom connector.
2. URL: `https://<api-host>/mcp`. Leave the OAuth fields empty.
3. Press Connect and sign in with a SafeSpend account, or create one on the same page. Guest data lives on the device and is not reachable.

## Tools

| Tool | Kind | Purpose |
| --- | --- | --- |
| `get_overview` | read | Today's expenses, spent, safe to spend today, left this month |
| `list_expenses` | read | List or search expenses between two days (last 7 by default) |
| `get_spending_summary` | read | Totals by category, largest expenses, comparison with the period before |
| `list_categories` | read | Category names |
| `list_recurring_expenses` | read | Rent, subscriptions and so on, with next dates |
| `add_expense` | add | Saves one expense. A repeat within a minute is treated as a retry |
| `create_category` | add | A new category |
| `add_recurring_expense` | add | An expense the server records on a schedule |
| `set_budget` | change | Sets a month's budget, which later months keep |
| `update_expense` | change | Edits one expense |
| `delete_expense` | change | Soft-deletes one expense, as the app does |
| `stop_recurring_expense` | change | Stops a recurring expense |

Tools marked *change* carry `destructiveHint`, so Claude asks before each call. No tool moves money.
Prompts: `set_up`, `daily_check_in`, `monthly_review`.

Amounts are in main units (rupees). "Today" follows `time_zone`, default `APP_TIMEZONE`
(`Asia/Kolkata`), not the server's clock. The app picks up changes on its next sync.

## Sign-in

OAuth 2.1 authorization code with PKCE (S256), public clients only.

- Discovery: `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-authorization-server`.
- Registration is stateless. Only Claude's callback URLs and loopback `/callback` are accepted.
- Codes last 5 minutes, work once and are held in memory. **Move them to a shared store before running more than one instance.**
- Access tokens last 1 hour and carry the `/mcp` URL as audience, so they do not open `/api/v1`, and app tokens do not open `/mcp`.
- Refresh tokens rotate on each use, last 30 days, and are stored hashed. Reuse outside a 2-minute grace, or a password reset, signs the connector out. So does removing its session (`DELETE /api/v1/me/sessions/:id`).
- Limits: see [05-SECURITY.md](05-SECURITY.md).

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `API_PUBLIC_URL` | `RENDER_EXTERNAL_URL` | Set it when a custom domain is added: it must equal the URL users enter |
| `APP_TIMEZONE` | `Asia/Kolkata` | |
| `APP_URL` | `http://localhost:5173` | The web app, opened by the link in a password reset mail. The connector's own pages are served by the API |

No database migration is needed.

## Test

`npm test`, then with the server running on a test database: `npm run test:e2e:mcp`.
