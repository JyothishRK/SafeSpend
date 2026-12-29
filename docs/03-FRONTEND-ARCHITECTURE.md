# Frontend Architecture — Design System, State, PWA & Offline Sync

Stack: React 18 + TypeScript + Vite 6 + Tailwind v4 + shadcn-style UI (Radix
primitives + CVA) + React Router 7 + Zustand 5 + Axios + Zod + React Hook
Form + Recharts + Lucide + date-fns + vite-plugin-pwa + Vitest/RTL + Playwright.

---

## 1. Folder Structure

Atomic design tiers, primitive → composed. A tier may import its own tier plus
anything earlier in this list, never anything later — enforced by
`eslint-plugin-boundaries` (`eslint.config.js`), not just convention.

```
src/
├── atoms/          # shadcn-style primitives: button, input, dialog, sheet,
│                   #   switch, badge, card, select, progress, skeleton,
│                   #   textarea, label, segmented. No app-specific imports.
├── molecules/      # small composed pieces: BottomNav, CategoryIcon,
│                   #   ConfirmDialog, EmptyState, OfflineBanner (+ its
│                   #   colocated useOnlineStatus/useServerWaking hooks),
│                   #   PageHeader, SyncBadge, Toaster
├── organisms/       # feature-specific composed UI with local state,
│   ├── expenses/    #   domain-grouped: ExpenseCard, ExpenseFormSheet,
│   ├── budget/       #   ExpenseDetailsSheet, ManageRecurringSheet,
│   ├── categories/    #   BudgetSheet, CategoryFormSheet
│   └── landing/       #   the bands of the landing page (WelcomePage); its
│                      #   pictures and video are in public/landing
├── templates/       # pure layout shells: AuthLayout (no business logic)
├── pages/           # route-level compositions, domain-grouped —
│   ├── dashboard/   #   DashboardPage, CalendarPage, AnalyticsPage,
│   ├── calendar/    #   CategoriesPage, SearchPage, ProfilePage,
│   ├── analytics/   #   WelcomePage, BudgetSetupPage, Login/Register/
│   ├── categories/  #   ForgotPassword/ResetPasswordPage, NotFoundPage.
│   ├── search/      #   A page may also own single-consumer local
│   ├── profile/     #   lib/services (e.g. pages/profile/lib/csv.ts) —
│   ├── onboarding/  #   the same reuse-breadth colocation rule that
│   ├── auth/        #   applies everywhere else in this taxonomy.
│   └── misc/
├── shared/          # business logic used by 3+ consumers, or consumed
│   ├── lib/         #   only by other shared-tier files: cn, dates, money,
│   ├── services/    #   budget calc, motion constants, recurring date-math,
│   └── stores/      #   axios client + endpoints, sync outbox, all 5
│                     #   Zustand stores. UI-agnostic — imports nothing
│                     #   from atoms/molecules/organisms/templates/pages.
├── app/             # composition root: App.tsx, routes.tsx, AppShell.tsx
│                     #   (the real app shell — nav, global sheets, store
│                     #   wiring; distinct from the pure AuthLayout
│                     #   template), and app-shell-scoped services
│                     #   (recurring/process.ts, single consumer = App.tsx)
├── constants/        # default categories, payment methods, colors, icons
├── types/            # domain models (Expense, Category, Budget, ...)
├── test/             # Vitest setup (jest-dom matchers)
└── index.css         # Tailwind v4 @theme tokens (the design system)
```

**Non-UI tiering rule** (hooks/lib/services/stores have no native atomic-design
tier): reuse-breadth, same principle the component tiers already use. Used by
3+ consumers, or consumed only by other shared-tier files → promoted to
`shared/`. Used by exactly one page/component → colocated directly next to
that consumer, regardless of which tier it lives in.

**Import aliases** (`tsconfig.app.json` + `vite.config.ts`): `@/atoms/*`,
`@/molecules/*`, `@/organisms/*`, `@/templates/*`, `@/pages/*`, `@/shared/*`
plus a fallback `@/*` for `app/`, `constants/`, `types/`. Boundary violations
(e.g. an atom importing from `organisms/`) fail `npm run lint`, not just code
review.

## Testing

```bash
npm run lint       # ESLint, incl. tier-boundary enforcement
npm run typecheck  # tsc -b --noEmit
npm run test        # Vitest — unit/component tests, colocated *.test.ts(x)
npm run test:e2e   # Playwright — e2e/*.spec.ts, critical user flows
npm run build       # production build (also type-checks)
```

CI (`.github/workflows/ci.yml`) runs all of the above on every push/PR to
`main`, plus the Playwright suite in a separate job with the HTML report
uploaded as an artifact on failure.

## 2. Design System

### Color palette (OKLCH, Tailwind v4 `@theme` tokens)

Identity: **emerald/teal** primary — money-positive, calm, encouraging (the
product tone is "coach", not "auditor"). Danger is reserved exclusively for
over-budget states so it retains meaning.

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | near-white warm gray | oklch 0.16 neutral | page |
| `card` | white | oklch 0.21 | surfaces |
| `primary` | emerald 600 | emerald 400 | actions, active nav, hero |
| `primary-foreground` | white | emerald 950 | text on primary |
| `muted / muted-foreground` | gray 100/500 | gray 800/400 | secondary text |
| `destructive` | red 600 | red 400 | over-budget, delete |
| `warning` | amber 500 | amber 400 | 80–100 % budget zone |
| `ring/border/input` | gray 200 | gray 700 | strokes |

Category accent palette: 12 named swatches (orange, blue, purple, pink, red,
amber, teal, indigo, lime, cyan, rose, slate) — each resolves to a light/dark
pair for icon chips.

### Typography

System font stack (`-apple-system, "SF Pro", Segoe UI, Roboto, Inter, ...`) —
zero network cost, native feel, offline-safe. Numbers use `font-variant-numeric:
tabular-nums` everywhere money is displayed.

Scale: display 40/44 bold (hero DSS) · title 22 semibold · section 17 semibold ·
body 15 · caption 13 muted · micro 11. Line-height 1.4 body, 1.1 display.

### Shape, depth, motion

- Radius: cards 20 px (`rounded-[1.25rem]`), sheets 24 px top, buttons 12 px,
  chips full.
- Shadows: soft ambient (`0 1px 2px / 5 %` + `0 8px 24px / 6 %`), never harsh;
  dark mode relies on surface elevation instead of shadows.
- Motion: 150–250 ms ease-out; sheet slide-up, number transitions on the hero,
  list-item fade-in; all gated by `prefers-reduced-motion`. Shared spring
  presets live in `shared/lib/motion.ts` (`SPRING_SNAPPY`, `SPRING_BOUNCY`,
  `SPRING_FAB`) — reuse these instead of inlining new spring configs.
- Spacing: 4-px base grid; screen gutter 16 px; card padding 16–20 px.

## 3. State Management

| Concern | Owner | Persistence |
|---|---|---|
| Domain data (expenses, categories, budgets) | `useDataStore` (Zustand) | `persist` → localStorage (source of truth in local/guest mode) |
| Settings (theme, currency, name, notifications) | `useSettingsStore` | persisted |
| Auth (user, access token in memory, mode) | `useAuthStore` | user + mode persisted; access token **never** persisted |
| Server cache (remote mode) | plain axios calls from store actions | in-memory only, no client-side cache layer |
| Ephemeral UI (open sheets, selected day) | local `useState` / router state | none |

**Repository seam:** UI calls store actions (`addExpense`, `updateExpense`,
…). Each mutation (a) applies to the local store immediately (optimistic,
instant UI) and (b) appends an operation to the **outbox**. In local/guest
mode the outbox is dormant; in API mode the sync engine drains it. Reads are
pure selectors over the store — dashboard math is derived, never stored.

All budget math lives in `shared/lib/budget.ts` as pure functions
(`getBudgetSummary(expenses, budget, date)`), unit-testable and shared by
every screen — one implementation of the DSS formula.

## 4. Authentication Flow (client)

```
boot → useAuthStore.mode: "guest" | "authenticated" | "anonymous"
anonymous → /welcome (the landing page)
guest → full app, local data only, Profile shows "Create account" CTA
authenticated → axios attaches Bearer token
  401 → POST /auth/refresh (cookie) → retry once → else logout + /login
login/register success → store user + access token → drain outbox →
  GET /sync → merge into store
guest upgrade → POST /auth/guest/upgrade with local snapshot
```

`VITE_API_URL` unset ⇒ the app runs in pure local mode (current default);
set ⇒ remote mode activates. No UI code changes either way.

## 5. PWA Strategy

- **vite-plugin-pwa** (`registerType: "autoUpdate"`, Workbox `generateSW`).
- **Precache:** app shell — all built JS/CSS/HTML/icons (hashed, immutable).
- **Runtime cache:** API GETs `NetworkFirst` (3 s timeout → cache);
  images `StaleWhileRevalidate`.
- **Manifest:** standalone display, portrait, theme-colored splash, maskable
  512/192 icons, app shortcuts ("Add expense" → `/?add=1`).
- **Update flow:** new SW → toast "Update available → Refresh".
- **Install:** `beforeinstallprompt` captured → contextual "Install app" row
  in Profile (never a nag dialog).

## 6. Offline Sync Strategy

```
Mutation → store (instant) → outbox.push({ opId, entity, op, payload, ts })
online + authed → replay outbox in order via POST /expenses/batch
  (client UUIDs make creates idempotent; replay-safe on network retry)
→ on success clear ops → GET /sync?since=lastSyncAt → LWW merge (updatedAt)
'online' event / app-focus / post-login all trigger a drain attempt
```

- The **UI never blocks on the network** — offline and online are the same
  code path; sync is a background concern.
- Deletions propagate via soft-delete rows in the delta pull.
- Failure handling: per-op retry with backoff; a poisoned op (422) is parked
  and surfaced in Profile → "Sync issues" rather than blocking the queue.
- Live sync status (syncing / error / pending-offline-changes) is surfaced by
  `molecules/SyncBadge.tsx`, driven by a pub/sub in `shared/services/sync/outbox.ts`.

## 7. Performance

- Route-level `React.lazy` (Recharts loads only on /analytics — biggest chunk).
- Derived dashboard values memoized via selector; expense lists keyed by id;
  heavy lists virtualize only past ~500 rows/screen (not needed at v1 scale;
  history is paged by day/month naturally).
- Tailwind v4 JIT + tree-shaken Lucide imports; no icon font.
- Skeletons render from persisted data instantly (localStorage hydration is
  synchronous) — effective TTI is the shell render.
- `vite.config.ts` `manualChunks` splits `recharts` and `motion` into their
  own vendor chunks as a guardrail against a future non-lazy import silently
  ballooning the main bundle.
