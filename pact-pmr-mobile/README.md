# Sukhna Job + PMR tool

Mobile **and** web app to prepare the next day's production **Job** and **PMR**
(Production Material Request) vouchers, replacing the manual entry into PACT ERP.
One Expo codebase runs on phone and in the browser; an AWS backend stores the
vouchers and posts them to PACT.

```
┌─────────────────────┐   HTTPS   ┌───────────────────────────┐   file drop / bridge   ┌──────────┐
│ Expo app (phone+web)│ ────────▶ │ AWS: API GW + Lambda +     │ ─────────────────────▶ │ PACT ERP │
│ plan → submit → post│           │ DynamoDB + S3 export       │   Job No / PMR No back │ (desktop)│
└─────────────────────┘           └───────────────────────────┘                        └──────────┘
```

## The flow (matches the manual PACT process in the recording)

1. **Pick a production date** → the app finds or **creates the Group** (cost-center)
   for that date.
2. **Autofetch all BOMs** (same list as the Sukhna costing dashboard — name, Stage 1
   & Stage 2). Search and add the products you're scheduling.
3. Each product becomes a row in a table: `# · BOM name · Stage 1 Qty/UOM ·
   Stage 2 Qty/UOM · Size · Secondary-Pack · Batches`.
   - Set the **batch count** per product (e.g. Aloo Sabji = 4).
   - If a product has **Secondary Packaging = YES**, its packaging BOM (Stage-1-only)
     is **auto-added**, its batch count **auto-calculated** from the primary output,
     and the primary's finished good becomes the packaging PMR's input line.
4. **Submit** → the backend creates **1 Job per product** (named
   `<BOM> <dd-mm-yyyy> <N>BATCH`) and **1 PMR per batch** (Batch 1…N), each pulling
   the BOM's Stage 1 + Stage 2 materials.
5. **Post to PACT** → records get a **Job No / PMR No** and show on the **Submitted**
   dashboard tab.

> Worked example (from the recording): *Aloo Sabji, 4 batches* → Job
> `ALOO SABJI (1 KG) 15-11-2026 4BATCH` + 4 batch PMRs, and because it has secondary
> packaging, an auto `…PACK …20BATCH` job + its PMRs.

## Layout

| Folder | What |
|--------|------|
| [`app/`](app) | Expo (React Native + TS) — runs on **iOS, Android, and web** |
| [`backend/`](backend) | AWS SAM API + the tested voucher-generation core |
| [`shared/`](shared) | the data model ([`types.ts`](shared/types.ts)) |

## Run it locally (no AWS needed)

```bash
cd backend && npm install && node local-server.js
```

```bash
cd app && npm install && cp .env.example .env && npx expo start
```

Press `w` for web, or scan the QR with Expo Go. The app talks to the local server
with the seed BOMs and a simulated PACT posting — the entire flow works offline of AWS.

## Verify

```bash
cd backend && node --test
```

11 tests cover the scenarios: single/multi product, 4-batch expansion, secondary-
packaging auto-add, dedupe, and the full group → submit → post → dashboard route.

## Deploy to AWS

See [`backend/README.md`](backend/README.md). After `sam deploy`, put the `ApiUrl`
in `app/.env` as `EXPO_PUBLIC_API_URL`.

## What's real vs. assumed

See **[ASSUMPTIONS.md](ASSUMPTIONS.md)** — it lists the two integration seams (the
real BOM feed and how PACT actually ingests) and the modelling choices to confirm.
