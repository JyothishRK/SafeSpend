# Expense Tracker PWA — Product Plan

> **North star:** every screen answers, or leads back to, one question:
> **"How much can I still spend today without blowing my monthly budget?"**

That number is the **Daily Limit** — deliberately *static* so the target never
moves mid-day (revised 2026-07-08; the original dynamic remaining/days model
was replaced to keep the mental model simple):

```
dailyLimit = monthlyBudget / daysInMonth          // same number all month
savings    = Σ over completed days (dailyLimit − spentThatDay)
             // net: surplus days add, overspent days deduct; can go negative
             // today joins the sum only once it's over
```

Savings is spendable — it's a running buffer, not locked away. The hero's
headline is `spent today ₹X / dailyLimit` (limit as the small suffix), with the
remaining-budget · days-to-go line and the monthly progress bar beneath; a
Savings stat card (green when ≥ 0, red when negative) replaces the old
Spent-today card. When `remainingBudget < 0` the hero flips to an "over budget
by ₹X" warning state.

---

## 1. Information Architecture

```
App
├── Onboarding (first launch)
│   ├── Welcome (landing page) → Start free as a guest │ Log in │ Create an account
│   └── Set monthly budget (required before dashboard)
├── Auth
│   ├── Login
│   ├── Register
│   ├── Forgot Password
│   └── Reset Password (token link)
├── Main (bottom-nav shell, authenticated or guest)
│   ├── Today (Dashboard)          /
│   │   ├── Budget hero (DSS, progress, remaining)
│   │   ├── Stat cards
│   │   ├── Today's expense list
│   │   └── FAB → Add Expense (sheet)
│   ├── Calendar                   /calendar
│   │   └── Day drill-down → day's expenses
│   ├── Analytics                  /analytics
│   │   ├── Trend charts, category breakdown
│   │   └── Projection ("on pace to spend ₹X")
│   ├── Categories                 /categories
│   │   └── Create / Edit / Delete (sheets)
│   └── Profile                    /profile
│       ├── Identity (avatar, name, email)
│       ├── Budget settings (+ history)
│       ├── Currency, Theme
│       ├── Notifications
│       ├── Search & Export
│       └── Logout / Reset data
├── Search                         /search   (from Profile & Dashboard)
├── 404
└── Offline (SW-served fallback; in-app offline banner otherwise)
```

Modal-first editing: Add/Edit Expense, Expense Details, Category form, and
Budget edit are **bottom sheets** over the current tab, not separate routes —
this keeps the mobile flow fast and preserves scroll/context.

## 2. User Flows

### First launch (guest-first)
```
Open app → Welcome (landing page) → "Start free"
→ Set monthly budget (single input, big keypad-friendly field)
→ Dashboard (empty state: "No expenses yet — you can spend ₹500 today")
```
Guest data lives on-device. Registering later migrates local data to the
account (queued sync — see offline strategy).

### Daily core loop (must be < 5 seconds)
```
Open app → Dashboard shows DSS instantly (local data, no network)
→ FAB → amount + category (2 taps) → Save
→ Hero animates to new DSS
```
Amount field autofocuses; category grid is one tap; date/time default to now;
everything else optional. Speed of this loop is the product.

### Over-budget flow
```
Expense pushes remaining < 0
→ Hero switches to destructive state: "Over budget by ₹840"
→ DSS shows ₹0 · Analytics projection card explains the pace
```

### Auth flow
```
Login: email+password → JWT access (15 min) + refresh (30 d, rotated)
→ access token in memory, refresh in httpOnly cookie (web) / secure storage
→ axios interceptor refreshes on 401, replays request, logs out on refresh failure
Register: name+email+password → auto-login → budget setup (or keep guest budget)
Forgot: email → reset link with one-time token (1 h expiry) → Reset page → new password
```

### Month rollover
On app open, if the stored "active month" ≠ current month: previous month's
budget row is archived to history (with total spent + saved/overspent), and the
new month starts with the same budget amount (carry-over of leftover is a
roadmap feature, schema already supports it).

## 3. Navigation

- **Bottom nav (5 tabs):** Today · Calendar · **[FAB]** · Analytics · Profile.
  The FAB is docked center in the bar — thumb-reachable, always one tap from
  logging an expense. Categories is reached from Profile and from the
  category picker's "manage" link (keeps the bar at 4 destinations + FAB).
- Active tab: filled icon + primary tint. Inactive: muted outline.
- Safe-area padding (`env(safe-area-inset-bottom)`) for iOS home indicator.
- Desktop (≥ 768 px): the shell centers to a 480 px column (mobile-first app,
  not a dashboard); nav stays at the bottom of the column.
- Hardware/browser back closes open sheets before navigating (history state).

## 4. Screen-by-Screen UI

### Welcome / Onboarding
The landing page, for everyone who is neither signed in nor a guest: "Know what's
safe to spend today", **Start free** (as a guest) and **Add to Claude**, then how
the number adjusts, example conversations with Claude, the video, the app,
answers on price and privacy, and Product Hunt. Everything on it is served from
our own address, and nothing loads from another site. Budget step: oversized numeric input with currency
prefix, helper text showing the resulting per-day figure live.

### Login / Register / Forgot / Reset
Single card, no chrome. Email + password with inline Zod validation, loading
state on submit button, error toast on failure, "continue as guest" escape
hatch. Register adds name + confirm password. Reset shows password strength.

### Today (Dashboard)
- **Hero card** (gradient, rounded-3xl): "You can spend" + huge DSS figure +
  `₹remaining left · N days to go` + slim month progress bar. Over budget →
  destructive gradient, "Over by ₹X", guidance line.
- **Stat row** (2-col grid): Monthly budget · Spent this month · Today's
  spending · Savings-so-far (or Overspent). Each: icon chip, label, value.
- **Today's expenses**: section header with day total; cards with category
  icon chip (category color), title, note, time, amount; tap → details sheet
  with Edit / Delete (delete confirms).
- **Empty state**: soft illustration (icon), "Nothing spent today 🎉 — you have
  ₹X to spend", button "Add your first expense".

### Add / Edit Expense (bottom sheet)
Amount (autofocus, large, currency prefix) → category chip grid → title →
optional collapsed "More details" (note, payment method segmented control,
merchant, location, date & time pickers, recurring toggle placeholder).
Validation: amount > 0, date not in future. Save button pinned above keyboard.

### Expense Details (sheet)
Large amount + category chip, full metadata list (payment method, merchant,
location, created time), Edit (opens form pre-filled) and Delete (confirm).

### Calendar
Month header with ‹ › paging (future months disabled). 7-col grid; each day
cell: date + spend heat (color intensity by amount relative to the month's
max). Badges: 🔥 highest-spend day, subtle ring on no-spend past days, today
outlined. Selecting a day opens the day panel below: total + expense list +
"Add expense on this day". Month summary strip: total, daily average,
no-spend-day count.

### Analytics
Range switcher (This month / Last month / 3 months). Cards:
1. Daily spending bar chart (current month, DSS reference line)
2. Weekly totals
3. Monthly trend line (last 6 months)
4. Category donut + top-categories list (amount, %, per-category bar)
5. KPI row: Average daily spend · Budget utilization %
6. **Projection card**: `projected = spentSoFar / elapsedDays × daysInMonth`,
   phrased "On this pace you'll spend ₹18,400 this month" with an
   under/over-budget tone and delta.
Empty state until ≥ 1 expense exists.

### Categories
List of category rows (icon chip in category color, name, this-month total,
expense count). Default categories seeded on first run; user categories fully
editable. Create/Edit sheet: name, icon picker (curated Lucide grid), color
picker (12 swatches). Delete reassigns that category's expenses to "Others"
(explained in the confirm dialog).

### Profile
Avatar circle (initials), name (inline edit), email or "Guest" badge.
Grouped settings lists:
- **Budget** — current month amount → budget sheet (edit + history list)
- **Preferences** — currency, theme (system/light/dark)
- **Notifications** — master toggle + daily reminder, 80/90/100 % alerts,
  morning DSS message
- **Data** — Search, Export (CSV/Excel/PDF), Reset local data
- **Account** — Login/Register CTA for guests; Logout for users

### 404
Playful empty-wallet illustration, "This page wandered off budget", button
back to Today.

### Offline
Service worker serves the cached app shell, so offline users still get the
full app with local data. A slim banner ("Offline — changes will sync") shows
when `navigator.onLine` is false. A dedicated fallback page exists only for
the cold-start-never-cached case.

## 5. Empty / Error / Loading States (system-wide rules)

| State | Treatment |
|---|---|
| Loading | Skeleton cards matching final layout (never spinners on primary screens) |
| Empty | Icon in soft circle + one encouraging line + one CTA |
| Network error | Inline card: "Couldn't reach the server" + Retry button |
| Unauthorized | Redirect to Login with toast "Session expired" |
| Validation | Inline field errors (Zod messages), submit disabled while invalid |
| Server error | Toast + preserved form state, never lose user input |
| Offline | Banner + queued-changes count; mutations never blocked |

## 6. Accessibility

- Every icon-button has `aria-label`; nav uses `aria-current="page"`.
- Sheets/dialogs: Radix primitives → focus trap, `Esc`, `aria-modal` for free.
- Touch targets ≥ 44 px; bottom-nav items ≥ 56 px.
- Contrast: all text ≥ 4.5:1 in both themes (tokens chosen for this).
- Charts have text equivalents (KPI numbers beside every chart).
- `prefers-reduced-motion` disables hero/list animations.
- Full keyboard path: FAB and cards focusable, logical tab order in forms.

## 7. Development Roadmap

| Phase | Scope | Status |
|---|---|---|
| **0. Foundation** | Vite+TS+Tailwind v4 scaffold, design tokens, theming, routing, layout shell, bottom nav, PWA manifest+SW | ✅ built |
| **1. Core loop** | Data stores, budget math, Dashboard, Expense CRUD sheets, default categories | ✅ built |
| **2. Organize** | Categories CRUD, Calendar view, Search & filters | ✅ built |
| **3. Insight** | Analytics charts, projection, budget history, CSV export | ✅ built |
| **4. Identity** | Auth screens, guest mode, profile, settings, JWT client wiring | ✅ built |
| **5. Backend** | Node/Express + Prisma/Postgres per docs/02, JWT + refresh rotation, guest-data migration endpoint | ✅ built |
| **6. Sync** | Outbox replay against real API, conflict policy (LWW per field), background sync | ✅ built |
| **7. Delight** | Push notifications (80/90/100 %, morning DSS), Excel/PDF export, recurring expenses engine | ✅ built |
| **8. Roadmap features** | Income, wallets, savings goals, shared budgets, imports (UPI/SMS/OCR), AI insights | later |

Future-proofing hooks already in place: `walletId?`, `recurringRuleId?`, and
`currency` fields on models; repository layer isolating storage from UI; sync
outbox pattern; category/budget schemas that support per-category budgets.
