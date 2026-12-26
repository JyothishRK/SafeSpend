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

- scrypt (N=2^15), run off the event loop. Unknown emails take as long to refuse as known ones.
- App access tokens last 14 days, connector tokens 1 hour. Neither works in place of the other.
- Refresh tokens are stored hashed and rotate on use. Reuse signs the family out.
