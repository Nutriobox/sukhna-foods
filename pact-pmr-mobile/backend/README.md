# Backend — AWS SAM

One routed Lambda (`src/index.js`) over API Gateway + DynamoDB, plus an S3 export
bucket for PACT. The voucher logic (`src/voucher.js`) is pure and unit-tested.

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET  | `/boms` | BOM master (autofetch) — seam in `src/boms.js` |
| GET  | `/groups` | list production groups |
| POST | `/groups` | `{productionDate}` → find-or-create the group for a date |
| GET  | `/groups/{id}` | `{group, jobs, pmrs}` |
| POST | `/submit` | create Job + batch PMR vouchers from selected rows |
| GET  | `/submitted` | submitted groups with jobs/pmrs + PACT numbers |
| POST | `/pact/post` | `{groupId}` → post a group to PACT (simulated), assign Job/PMR No |
| POST | `/pact/writeback` | real-bridge write-back: `{jobId,jobNo}` / `{pmrId,pmrNo}` |

## Run locally (no AWS)

```bash
npm install
node local-server.js        # http://localhost:4000, in-memory store
```

## Test

```bash
node --test                 # 11 tests: voucher scenarios + full HTTP flow
```

## Deploy

```bash
npm install
sam build
sam deploy --guided
```

Copy the `ApiUrl` output into `app/.env` as `EXPO_PUBLIC_API_URL`.

## Real BOM data (PACT report)

The BOM feed is the PACT report **"Stage wise BOM with wastage summary"**. Export it
(CSV or Excel) and import:

```bash
node scripts/import-bom.js path/to/report.csv     # or .xlsx (needs: npm i xlsx)
```

This writes `src/boms-real.json`, which `getBoms()` serves instead of the seed.
Columns are matched by header, products grouped, and secondary-packaging links derived.

## Integration seams

- **BOMs** — `src/boms.js` `getBoms()` serves `boms-real.json` (from the PACT report)
  if present, else `seed-boms.json`. For a live feed, run the importer on a schedule
  wherever PACT drops the report (S3 trigger / cron).
- **PACT posting** — `src/pact.js` `simulatePost()` assigns numbers + drops a CSV.
  Replace with the real PACT import/API/RPA; `writeback()` records real numbers.

See [`../ASSUMPTIONS.md`](../ASSUMPTIONS.md).

## Before production
- Add a **Cognito** authorizer to the API (currently open).
- `/groups`, `/submitted` use DynamoDB `Scan` — fine for low volume; add date GSIs if needed.
