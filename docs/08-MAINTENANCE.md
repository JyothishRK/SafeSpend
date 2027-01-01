# Maintenance mode

One switch, `MAINTENANCE=on`, set on both Render services (the API and the static site), for when SafeSpend
is down under load and the owner needs to act — scale up, clear something, wait out a provider outage —
without people losing data or getting signed out for good.

## What it looks like

- **The API** answers every `/api/v1` and connector request with a plain, readable message, instead of
  trying the database. `/health`, the public pages (privacy, terms, support, the connector guide) and the
  icon keep working, so the host's health check stays green and a visitor can still read what is going on.
  Nothing talks to Supabase while it is on.
- **Sign-in and sign-up** (`/oauth/authorize`, `/forgot-password`, `/oauth/token`) show the same message
  instead of a broken form. A sign-in already in Claude is never told its token is bad — it is told to try
  again later, so nobody is forced to reconnect once maintenance ends.
- **The Claude connector** still lists its tools, so the connector stays attached and people can see why
  it isn't answering, but every tool call returns the maintenance message and changes nothing.
- **The web app**, hosted separately as a static site, keeps running — it asks its own host for
  `/status.json` (built from the same switch) rather than the API, so this works even while the API is
  fully down. Someone with the app already open, or signed in from before, keeps using their budget:
  expenses save on the device as always, syncing only pauses. Someone new, or on `/login`, `/register` or
  a reset link, sees a short screen that explains it and offers to start as a guest; it checks again on its
  own and opens the page they came for once maintenance ends, roughly once a minute.

## Turn it on

1. In the Render dashboard, open **SafeSpend** (the API) → Environment → add `MAINTENANCE` = `on` → Save,
   Deploy.
2. Open **SafeSpend-1** (the web app) → Environment → add `MAINTENANCE` = `on` → Save, Deploy (a static
   site only reads this at build time, so the deploy matters, not a restart).
3. Do whatever the maintenance is for (scale the plan, wait out Supabase or Render, etc).

## Turn it off

Set `MAINTENANCE` back to anything else, or remove it, on both services, and deploy both. The web app opens
the page people were waiting on by itself, within about a minute; no one needs to reload. The next
scheduled run of the recurring-expense and notification jobs picks up anything that was due while it was
on — nothing is lost, only delayed.

## Testing it

`MAINTENANCE=on node dist/index.js` locally, or `MAINTENANCE=on npm run build` for the web app. The scripted
checks (`server/src/maintenance.test.ts`, `e2e/maintenance.spec.ts`) cover both without ever needing it on
for real visitors; never set it on Render's live services to test — that is the real outage switch.
