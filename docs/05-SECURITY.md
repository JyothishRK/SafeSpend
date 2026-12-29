# Security

## Rate limits

All limits are in `server/src/middleware/limits.ts`. A blocked request gets `429` with `Retry-After`;
`RateLimit-*` headers show the tightest limit that applied.

| What | Limit | Counted by |
| --- | --- | --- |
| Password attempts (app login and Claude sign-in together) | 5 a minute | address + email |
| | 60 an hour | address |
| | 100 an hour | email |
| New accounts | 10 an hour | address |
| Password reset requests | 10 an hour / 3 an hour | address / email |
| Password reset attempts | 10 in 15 minutes | address |
| Password change | 5 in 15 minutes | user |
| Token refresh | 60 a minute | address |
| Export | 10 in 10 minutes | user |
| REST API | 300 a minute | user, or address when signed out |
| MCP calls | 120 a minute | user |
| MCP changes | 200 an hour | user |
| OAuth machine endpoints | 1200 a minute | address (Claude's servers share a few) |

- **Address** is `CF-Connecting-IP`, trusted only on Render (`RENDER` is set), where Cloudflare sets it.
  `X-Forwarded-For` is never used, because Render keeps what the caller wrote in it. IPv6 counts by /64.
- Limits live in memory. Use a shared store before running more than one instance.

## Passwords and tokens

- scrypt (N=2^15), run off the event loop and one at a time, so that sign-ins cannot crowd out everyone else. Unknown emails take as long to refuse as known ones.
- App access tokens last 14 days, connector tokens 1 hour. Neither works in place of the other.
- An access token names its sign-in (`sid`). Logging out, removing a session, or changing or resetting the
  password ends it at once. Tokens from before this existed run out within 14 days.
- Refresh tokens are stored hashed and rotate on use. Reuse signs the family out. Renewing and signing out take
  turns on a lock (`lib/refresh.ts`), so a sign-in cannot be renewed while it is being ended.
- Deleting an account needs the password.
- **Password reset mail** has to be [set up](07-RESET-MAIL.md). Until then, production answers that resets are not
  available. The link is never logged in production.

## Data

- Every query is limited to the signed-in user.
- The connection to the database is always encrypted, and its certificate is checked against Supabase's own
  authority and the public ones (`lib/database.ts`). If that fails, the server does not start.
- Requests are limited to 100 KB (2 MB for guest upgrade and offline sync), arrays are measured before their
  items are checked (`lib/bounded.ts`), and an account has row quotas (`lib/quota.ts`).
- Push messages go only to the browsers' own push services, so a saved address cannot reach other hosts.
- The web app has a Content Security Policy (built in `vite.config.ts`), and API answers are never cached.
- Starting as a guest on a device clears the last account's data.

## To check outside the code

The web app's `404.html` is a copy of `index.html`, so direct links work on Render even without a rewrite rule.

- **Supabase:** `prisma db push` creates tables without row-level security, and anyone with the project's public key can
  read those. On the live database it is on for every table, and the `anon` and `authenticated` roles have no rights,
  on later tables either. Do the same on any new Supabase project, or turn its Data API off.
- **Render, API:** `NODE_ENV=production`, a long random `JWT_SECRET`, and `CORS_ORIGIN` and `APP_URL` set to the web address.
- **Render, web:** headers in `render.yaml` apply only to a Blueprint. Otherwise add them under Settings > Headers.
