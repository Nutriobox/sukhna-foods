# Inventory → Stock Issue module

New tabs added to the existing Sukhna PMR app. Where **Plan** *creates* Jobs + PMRs in
PACT, this module *consumes* them on the shop floor — scan the raw-material batch codes
being issued, then post a Stock Issue / WIP entry that PACT turns into a challan sticker.

Built from the 01-12-2026 handwritten spec.

## The three screens

| Tab | Flow (from the spec) |
|-----|------|
| **Issue** (`app/app/(tabs)/stock-issue.tsx`) | Fetch all **pending PMRs** → select one → its **pending items** + **active batch codes** (FEFO) → **scan** (camera or manual) → table `PMR qty · Scanned · Pending`, **rows reorder** so still-pending items stay on top → **Post → challan sticker**. |
| **WIP** (`app/app/(tabs)/wip.tsx`) | Pick a **Job + Batch No** → **Ideal WIP** vs **Punched** → variance (**−ve = pending, +ve = excess**) → **Post → challan sticker**. |
| **Report** (`app/app/(tabs)/stock-report.tsx`) | Date-wise **tabular report**: `Job Name · Batch No · Ideal WIP · Punched · Pending · Challan`, with a totals row. |

## Validations (admin-controlled)

Stock Issue enforces two rules, each toggleable by **named admin users** (server-enforced,
not just UI-hidden). A rule is active only when the **master switch** and its own flag are on.

- **FIFO** — the oldest-**received** lot (`receivedAt`) must be issued first; scanning or
  tapping any other lot is blocked (`🔒 FIFO`). This is true FIFO, not FEFO — the oldest
  lot wins even if another expires sooner.
- **Block near-expiry** — a lot within `nearExpiryDays` of its expiry can't be registered
  (`⛔ expiry`, shown struck-through). The margin is admin-configurable.

**Admin gate:** `GET /stock/config?operator=<name>` returns `{ config, isAdmin, admins? }`.
Only operators in the server's `admins` list see the ⚙ gear (→ `app/settings.tsx`) and can
`POST /stock/config`; everyone else is refused (HTTP 403). Seeded admins: `admin`,
`supervisor` (change in the backend). The current rules are shown to every operator as a
chip on the Stock Issue screen (`✓ Validations: FIFO · Expiry −1d`, or `⚠︎ Validations OFF`).

Offline (no server), the config is read from / saved to the device via AsyncStorage, still
gated by the same admin list.

## Key rules (in `stock-core`)

- **Active batch code = Expiry − 1 day**: a lot is issuable only while `expiry ≥ today + 1`
  (a lot expiring today/past is hidden). Margin is `EXPIRY_MARGIN_DAYS`.
- Active lots are sorted **FEFO** (first-expiry-first-out).
- **Pending** on an item = `pmrQty − scannedQty`; a PMR posts only when nothing is pending.
- **WIP variance** = `punched − ideal` (−ve pending / +ve excess).
- **Challan no** uses the Indian fiscal year, e.g. `26-27/5002`.

The logic lives in two kept-in-sync copies (same pattern as `voucher.ts`/`voucher.js`):
`app/src/stock-core.ts` (app) and `backend/src/stock-core.js` (server + tests).

## Run it locally

```bash
cd backend && node stock-server.js
```

```bash
cd app && npm install && npm run web
```

The app points at `EXPO_PUBLIC_STOCK_API` (default `http://localhost:4100`, set in
`app.json → extra.stockApi`). If that server is unreachable (e.g. web preview with
nothing running) the app transparently falls back to a **bundled offline seed**
(`app/src/stock-seed.ts`) so every flow is still demoable.

Barcode scanning uses **expo-camera** on device; web and hardware scanner-guns fall back
to a focused manual-entry field (`app/src/BarcodeScanner.tsx`).

## Verify

```bash
cd backend && node --test
```

`test/stock.test.js` covers the expiry filter, FEFO, scanned/pending, line reordering,
post gating, WIP variance, challan numbering, the report rows, and the seed.

## Wiring to real PACT (the seam)

`backend/stock-server.js` is the mock. To go live, replace its handlers with:
1. a **pending-PMR + active-batch-code feed** from PACT (same shape as the costing BOM
   feed → Supabase), and
2. a **box worker** that posts the Stock Issue / WIP vouchers into PACT and writes the
   challan no back — mirror of `pact-integration/worker/pmr_agent.py` + `pmr_watcher.py`.

The request/response shapes the app expects are the routes in `stock-server.js`
(`/stock/pmrs`, `/stock/batch-codes`, `/stock/wip-batches`, `/stock/post`,
`/stock/report`). Keep those and the rest of the app is unchanged.
