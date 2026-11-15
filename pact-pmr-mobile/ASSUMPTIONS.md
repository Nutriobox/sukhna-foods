# Assumptions & integration seams

This build runs end-to-end today using a BOM **seed** and a **simulated** PACT
posting. Two things need your real data/decisions to go live, plus a few modelling
choices to confirm.

## 1. BOM autofetch source  (seam → `backend/src/boms.js`)  — INVESTIGATED

**What the dashboard actually is:** `opsdashboard.sukhnafoods.com/costing` is a
**Supabase**-backed app (project `lezcgmnmcpgbecqtuqsg`), password-gated, with a
public anon key embedded client-side and a realtime key-value sync store
(channel `ops_sync_all`). It syncs master data from PACT reports and renders costing.

**The BOM data we need** lives in its **"BOM Ideal"** tab (`#bom`), one block per
product, columns:
`Section(INPUT/OUTPUT) · Stage(1/2) · Product Code · Product Name · Category · Unit ·
Usage Qty · Wastage % · Issue Qty · Issue Qty (Yield) · Rate · Value · OPQty`.
This maps cleanly to our `Bom` type — `backend/src/boms.js` `transformBomIdeal()`
does exactly this (validated live against 97 products: Stage 1/2 material lines,
batch size + unit from the FG output, sec-pack value from the `bom_spk_ovr` map, and
secondary-BOM linkage derived where one BOM's output is another's Stage-1 input).

**Chosen source: the PACT report `Stage wise BOM with wastage summary`.** Its columns
(Section, Stage, Product Code/Name, Category, Unit, Usage Qty, Wastage %, Issue Qty…)
are exactly what we map. The pipeline:

```
PACT  ──export──▶  "Stage wise BOM with wastage summary" (CSV/Excel)  ──▶  scripts/import-bom.js  ──▶  src/boms-real.json  ──▶  getBoms()
```

**DONE — now LIVE:** the app reads BOMs directly from your PACT→Supabase feed
`https://opsdashboard.sukhnafoods.com/api/costing/bom` (public, array-of-arrays, the
same "Stage wise BOM" report your worker syncs from PACT). `app/src/bom.ts`
`transformBomIdeal()` turns it into **1218 active BOMs** with Stage 1/2 materials and
**237 secondary-packaging links** (a pack-only BOM consuming a same-named primary's
output, e.g. `65 MASALA (1 KG)` → `65 MASALA (1 KG/8 PACK)`). No Excel, no secrets.
`backend/scripts/import-bom.js <url|file>` can still bake an offline snapshot.

## 2. Posting into PACT  (decided: reuse your dispatch pipeline)

Discovered on the PACT AWS server: PACT RevenU is an **Allsure-hosted SOAP service**
(`140.245.255.130:8443/.../PactWebService.svc`), **no local DB**. You already post
vouchers via an on-server agent: app → `POST /api/dispatch-inbox` → Supabase
`dispatch_jobs` (queued) → `C:\pact\dispatch_watcher.py` (armed by `ARM_DISPATCH`) →
`pact_agent.py` (pywinauto) posts one voucher and writes the number back →
`/api/dispatch-status`. Safety: exactly one poster; disarmed until a supervised test.

**Plan for Job/PMR — a parallel of that (to build):**
1. Supabase table `production_jobs` (mirror `dispatch_jobs`).
2. Next.js routes `api/pmr-inbox` (enqueue a group+jobs+batches) and `api/pmr-status`.
3. `C:\pact\pmr_watcher.py` (copy of `dispatch_watcher.py`, armed by `ARM_PMR`).
4. A `cmd_job` / `cmd_pmr` flow in `pact_agent.py` built from the PSR recording,
   reusing its primitives (`set_combo`, `edit_after_label`, `pick_list_item`,
   `cmd_post`, `read_doc_no`, `_write_result`). Needs on-box tuning like dispatch did.

The app's `buildVouchers` (group → Job + batch PMRs, secondary packaging) produces the
work the agent replays; Job No / PMR No come back through `production_jobs`.
`backend/src/pact.js simulatePost` stays as the local/dev stand-in until the agent is armed.

## 3. Modelling choices to confirm

| Choice | What I assumed | Change if wrong |
|--------|----------------|-----------------|
| **Group** | One per production **date** (the cost-center created on date-select). | If a group is per-shift or per-line, add that key. |
| **Batch count** | Entered per product (defaults to 1; Aloo Sabji = 4). | If it's derived (e.g. total qty ÷ batch size), I'll compute it. |
| **Stage 1 / 2 Qty** | Editable summary qty per stage, prefilled from BOM batch size. | Tell me the exact meaning (planned output? input weight?). |
| **PMR materials** | Each batch PMR = all Stage 1 + Stage 2 lines at the BOM's per-batch qty. | Adjust if qty scales differently per batch. |
| **Secondary packaging** | packaging BOM auto-added; it runs **batch-for-batch with the primary** (same batch count); primary output is a Stage-1 input line. | If PACT sizes pack batches differently (e.g. by cartons), tell me the rule — it's one line in `voucher.js`. |
| **Re-submit / Edit** | A new submit **appends** vouchers (simple). | For true edit, I'll clear a group's prior vouchers before re-creating. |
| **Auth** | Operator name only (placeholder). | Swap to Amazon Cognito before production. |

## Not yet built (easy follow-ups)
- Native date picker (currently a stepper + `YYYY-MM-DD` field).
- Offline queue (the planning flow is online-first; BOM list + group need the server).
- Role-based access / audit trail.
