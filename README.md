<p align="center"><img src="public/favicon.svg" width="72" alt=""></p>
<h1 align="center">SafeSpend</h1>
<p align="center"><strong>Spend without second-guessing.</strong><br>Your entire month in one number, and an expense tracker you just talk to.</p>
<p align="center">
  <a href="https://github.com/JyothishRK/SafeSpend/actions/workflows/ci.yml"><img src="https://github.com/JyothishRK/SafeSpend/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <img src="https://img.shields.io/badge/MCP-13_tools-0b7468" alt="MCP, 13 tools">
  <img src="https://img.shields.io/badge/PWA-works_offline-0b7468" alt="PWA, works offline">
  <img src="https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white" alt="TypeScript">
</p>
<p align="center">
  <a href="https://claude.ai/directory/safespend"><img src="https://img.shields.io/badge/Add_to_Claude-0b7468?style=for-the-badge" alt="Add to Claude"></a>
</p>
<p align="center">
  <a href="https://www.producthunt.com/products/safespend-2"><img src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1388892&amp;theme=light" width="250" height="54" alt="SafeSpend on Product Hunt"></a>
</p>
<p align="center">
  <a href="https://safespend-1.onrender.com"><strong>Open the app</strong></a> ·
  <a href="https://safespend-1.onrender.com/connect.html"><strong>Claude guide</strong></a> ·
  <a href="docs/media/safespend-promo.mp4"><strong>Watch with sound (45 s)</strong></a>
</p>

<a href="docs/media/safespend-promo.mp4"><img src="docs/media/preview.gif" width="100%" alt="A month of spending becomes one number, 85 dollars safe to spend today. Then someone tells Claude to add lunch and the bus, and the number and the app update."></a>

## Your month, in one number

You have a budget for the month. But nobody tells you what you can spend *right now*. SafeSpend does:

```
safe to spend today = (budget − spent before today) ÷ days left − spent today
```

Hold back today and tomorrow's number goes up. Overspend and it goes down. No spreadsheets, no guilt, no maths in the shop.

**And there's not a single form to fill in.** SafeSpend is built for the way people use AI now: it is a full
[MCP](https://modelcontextprotocol.io) server, so you tell Claude what you spent and it's logged. Your number moves, and
your phone shows it too.

- **One number** that already accounts for everything you spent this month
- **13 tools, one conversation:** budgets, bills, categories and every expense
- **Any currency:** it starts in the one used where you are, and you can change it in the app or by telling Claude
- **Yours alone:** no bank login, no ads, no trackers, and no way to move your money

## Use it with Claude

1. Open [SafeSpend in Claude's directory](https://claude.ai/directory/safespend).
2. Press **Connect**, then sign in to SafeSpend or create an account.

To add it by hand instead, open **Customize → Connectors** in Claude and add a custom connector with the address
`https://safespend-3f05.onrender.com/mcp`.

Then say things like:

> Add 12 for lunch and 4 for the bus.
>
> How much can I spend today?
>
> Where did my money go this month, compared with last month?
>
> Rent of 900 goes out on the 1st of each month.

| Look up | Add | Change |
| --- | --- | --- |
| `get_overview` | `add_expense` | `set_budget` |
| `list_expenses` | `create_category` | `update_expense` |
| `get_spending_summary` | `add_recurring_expense` | `delete_expense` |
| `list_categories` | | `stop_recurring_expense` |
| `list_recurring_expenses` | | `update_settings` |

There are also three prompts: `set_up`, `daily_check_in` and `monthly_review`.

SafeSpend never connects to your bank and can't move money. You can sign Claude out at any time under
**Profile → Devices and connected apps**.

## The app

<img src="docs/media/screens.png" width="100%" alt="Four screens of the app: today's number and expenses, the calendar, analytics, and the list of connected devices and apps">

- **Offline first.** Log without a connection, and it syncs later. Install it on your phone from the browser.
- **No account needed.** Guest data stays on your device. Create an account later and bring it along.
- **Calendar and analytics.** See each day, this week against last week, categories and a month-end forecast.
- **Recurring expenses, categories and search.**
- **Reminders and budget alerts** through push notifications.
- **Your data is yours.** Import CSV, export CSV, Excel or PDF, and delete your account from the app.

## How it works

```mermaid
flowchart LR
  claude[Claude] -- "MCP + OAuth 2.1 (PKCE)" --> api
  pwa["React PWA<br>offline store + outbox"] -- "REST + delta sync" --> api
  api["Express API"] --> db[(PostgreSQL)]
```

| Part | Built with |
| --- | --- |
| Web app (`src/`) | React 18, TypeScript, Vite, Tailwind CSS 4, Zustand, Recharts, Workbox |
| API and MCP server (`server/`) | Node.js, Express 5, Prisma, PostgreSQL, Zod, MCP TypeScript SDK |
| Tests | Vitest, Testing Library, Playwright, end-to-end suites for the API, MCP and security |

## Run it yourself

You need Node.js 22. For the API you also need a PostgreSQL database.

```bash
git clone https://github.com/JyothishRK/SafeSpend.git
cd SafeSpend
npm install
npm run dev          # http://localhost:5173, guest mode, no API needed
```

With the API, for accounts, sync and Claude:

```bash
cd server
npm install
cp .env.example .env # set DATABASE_URL, DIRECT_URL and JWT_SECRET
npm run db:push
npm run dev          # http://localhost:4000

# in the project root, then restart the web app
echo "VITE_API_URL=http://localhost:4000" > .env
```

### Tests

```bash
npm run lint && npm run typecheck && npm test
npm run test:e2e                   # browser flows
cd server && npm test
npm run test:e2e:mcp               # needs the API running on an empty test database
```

## Documentation

- **[Product plan](docs/01-PRODUCT-PLAN.md)**: screens, flows and accessibility
- **[Backend design](docs/02-BACKEND-DESIGN.md)**: schema, endpoints and the sync protocol
- **[Frontend architecture](docs/03-FRONTEND-ARCHITECTURE.md)**: structure, design system and offline engine
- **[Claude connector](docs/04-MCP-CONNECTOR.md)**: tools, sign-in and configuration
- **[Security](docs/05-SECURITY.md)**: rate limits, sessions and data protection
- **[Maintenance mode](docs/08-MAINTENANCE.md)**: the one switch for an outage, and what it changes

Found a bug or have an idea? [Open an issue](https://github.com/JyothishRK/SafeSpend/issues). To change code, see
[CONTRIBUTING.md](CONTRIBUTING.md). For a security problem, see [SECURITY.md](SECURITY.md).

[Privacy policy](https://safespend-1.onrender.com/privacy.html) · [Terms](https://safespend-1.onrender.com/terms.html) · [Support](https://safespend-1.onrender.com/support.html)
