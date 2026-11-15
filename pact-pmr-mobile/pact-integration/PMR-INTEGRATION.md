# Job + PMR → PACT integration (parallel of your dispatch pipeline)

On **Submit**, the app enqueues a production day; the always-on **PACT-desktop worker**
creates the **Job voucher + N batch PMRs** and writes the Job No / PMR No back; the app
reads them on the Submitted tab.

Same shape as `DISPATCH-INTEGRATION.md`, **additive and safety-gated** — nothing posts
to PACT until you create `C:\pact\ARM_PMR` after a supervised test.

```
app  --POST /api/pmr-inbox-->  Supabase production_jobs  --polled-->  pmr_watcher.py (ARM_PMR)
 ^                                                                         |
 |  GET /api/pmr-status                                        pmr_agent.py drives PACT.VIEW.exe
 |                                                             (Job voucher + batch PMRs)
 +--------------------  writes Job No / PMR No back  <-------------------- +
```

## Files

| File | Goes to | What |
|---|---|---|
| `supabase/production-jobs-setup.sql` | Supabase SQL editor (once) | creates `public.production_jobs` |
| `app-api/lib/pmr-voucher.ts` | `src/lib/pmr-voucher.ts` | BOM transform + `buildVouchers` |
| `app-api/pmr-inbox/route.ts` | `src/app/api/pmr-inbox/route.ts` | enqueue a day's jobs+batches |
| `app-api/pmr-status/route.ts` | `src/app/api/pmr-status/route.ts` | read back status + voucher numbers |
| `worker/pmr_watcher.py` | `C:\pact\` | drains the queue (dormant w/o `ARM_PMR`) |
| `worker/pmr_agent.py` | `C:\pact\` | posts Job + PMR vouchers into PACT |

## 1. Supabase
Run `production-jobs-setup.sql` once. Uses your existing project — no new secrets.

## 2. Dashboard (Vercel, same app as `/api/costing` and `/api/dispatch-*`)
1. Copy the two routes + `pmr-voucher.ts` into the paths above.
2. Needs `@` path alias (already used) and the existing `SUPABASE_URL` / `SUPABASE_SERVICE_KEY`.
   Optional `BOM_FEED_URL` (defaults to `…/api/costing/bom`).
3. Deploy (git push / your deploy-*.bat). Quick check:
   `curl -X POST .../api/pmr-inbox -H "content-type: application/json" -d '{"productionDate":"2026-11-20","rows":[{"bomCode":"BOM000158","bomName":"65 MASALA (1 KG)","category":"","stage1Qty":155,"stage1Uom":"Pkt","stage2Qty":0,"stage2Uom":"Pkt","bomSizeType":"Pkt","batches":2,"secondaryPackaging":true}]}'`
   → a `production_jobs` row appears with `status=queued`.

## 3. PACT-desktop worker (the Windows PACT box)
1. Copy `pmr_watcher.py` + `pmr_agent.py` to `C:\pact\`.
2. `C:\pact\pmr.env` (or it falls back to `dispatch.env`):
   ```
   SUPABASE_URL=https://lezcgmnmcpgbecqtuqsg.supabase.co
   SUPABASE_SERVICE_KEY=<service key>
   ```
3. Register `pmr_watcher.py` as a scheduled task **in the interactive Administrator
   session** (so pywinauto can drive PACT), same pattern as your other watchers.
4. **Do NOT create `C:\pact\ARM_PMR` yet** — the worker stays dormant and never touches PACT.

## 4. Dry-run the plumbing (no PACT)
With the worker running but `PMR_LIVE` unset, `type nul > C:\pact\ARM_PMR` briefly:
the worker claims a queued row, `pmr_agent.py` **dry-runs** (placeholder JOB/PMR numbers),
and the numbers flow back to `production_jobs.result` and the app's Submitted tab.
Delete `ARM_PMR` again. This proves app→Supabase→worker→writeback works before any real click.

## 5. Wire the real PACT steps (supervised, once)
`pmr_agent.py`'s `create_job()` / `post_pmr()` carry the step plan from your PSR recording
with `TUNE` markers. On the box, fill them using the proven helpers in `pact_agent.py`
(`set_combo`, `pick_list_item`, `read_doc_no`, `cmd_post`, `_write_result`). Test on **one
fresh day** with `PMR_LIVE=1` and `ARM_PMR` present, watch it create the Job + batches, and
confirm the numbers in PACT.

**Golden rule (same as dispatch):** exactly one thing posts to PACT. Keep `ARM_PMR` absent
until the supervised test; `PMR_LIVE` is a second gate so nothing fires during dry-runs.
