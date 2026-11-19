// Shared data model for the Sukhna Job + PMR tool.
// Mirrors the manual PACT flow: pick a production date -> a Group (cost center for
// that date) -> pick BOMs (products) -> each becomes a Job -> each Job expands into
// N batch PMRs (Production Material Requests) pulling Stage 1 + Stage 2 materials.
//
// PACT is a desktop ERP (no public API seen in the recording). The backend prepares
// the vouchers and tracks the PACT Job No / PMR No that come back once posted.

export type ID = string;

export type UOM = "KG" | "G" | "GMS" | "L" | "ML" | "PCS" | "PKT" | "BOX" | "BAG" | "CARTON" | "BUNCH" | "BOTTLE";

export type SyncStatus = "draft" | "queued" | "synced" | "error";
export type PactStatus = "not_posted" | "posting" | "posted" | "failed";

// ---- BOM master (reference data, autofetched like the costing dashboard) ----

export interface BomLine {
  materialCode: string;
  materialName: string;
  qtyPerBatch: number;   // qty of this material for ONE batch
  uom: UOM;
}

export interface StageOut { qty: number; uom: UOM; defUom?: UOM }

export interface Bom {
  bomCode: string;               // e.g. BOM000158 / B000053
  name: string;                  // e.g. "ALOO SABJI (1 KG)"
  category: string;              // Gravy / Snacks / Beverages ...
  uom: UOM;                      // finished-good UOM
  sizeType: string;              // "1 KG", "8 Pkt/Carton", "10 Pkt/Bunch" ...
  batchSize: number;             // output qty produced by ONE batch (in `batchUom`)
  batchUom: UOM;
  stage1: BomLine[];             // Stage 1 materials
  stage2: BomLine[];             // Stage 2 materials (empty for stage-1-only BOMs)
  hasSecondaryPackaging: boolean;
  secondaryBomCode?: string;     // the packaging BOM that consumes this BOM's output
  // Stage-wise OUTPUT per batch (from the feed's OUTPUT rows). S1 = Stage 1 output
  // (the WIP for a 2-stage BOM, or the finished pack for a stage-1-only BOM); S2 = Stage 2 output.
  // qty/uom are in the item's L1 unit (as the feed reports them); defUom = default unit for display.
  stage1Out?: StageOut;
  stage2Out?: StageOut;
  // On a primary with secondary packaging: how much of THIS BOM's output one batch of the
  // secondary BOM consumes (e.g. 8000 Gms of the 1 KG pack per 8 KG carton).
  secondaryInputQty?: number;
  secondaryInputUom?: UOM;
}

// ---- Production group (per date) ----

export interface ProductionGroup {
  id: ID;
  productionDate: string;        // ISO date (yyyy-mm-dd) — the schedule date
  name: string;                  // e.g. "Production 15-11-2026"
  status: "open" | "submitted" | "posted";
  createdBy: string;
  createdAt: string;
}

// ---- A selected product row on the planning sheet ----
// This is what the user edits in the table before submitting.

export interface JobRow {
  bomCode: string;
  bomName: string;
  category: string;
  stage1Qty: number;
  stage1Uom: UOM;
  stage2Qty: number;
  stage2Uom: UOM;
  bomSizeType: string;
  batches: number;               // how many batch PMRs to create
  secondaryPackaging: boolean;
  secondaryBomCode?: string;
  autoFromSecondaryOf?: string;  // set when this row was auto-added as a packaging BOM
  packInputQty?: number;         // auto pack row: total primary output it consumes (all batches)
  packInputUom?: UOM;
  stage1DefUom?: UOM;            // default unit to show beside the L1 qty (display only)
  stage1DefPer?: number;         // carton row: g/ml one carton holds (for the default-unit view)
  stage2DefUom?: UOM;
}

// ---- Persisted vouchers (created on submit) ----

export interface BatchLine {
  materialCode: string;
  materialName: string;
  qty: number;
  uom: UOM;
  stage: 1 | 2;
}

export interface Pmr {
  id: ID;
  jobId: ID;
  groupId: ID;
  batchNo: number;               // 1..N
  bomCode: string;
  bomName: string;
  lines: BatchLine[];            // Stage 1 + Stage 2 materials for this batch
  pmrNo?: string;                // filled once posted in PACT
  pactStatus: PactStatus;
  createdAt: string;
}

export interface Job {
  id: ID;
  groupId: ID;
  productionDate: string;
  bomCode: string;
  bomName: string;
  category: string;
  docName: string;               // "<bom> <dd-mm-yyyy> <N>BATCH"
  stage1Qty: number;
  stage1Uom: UOM;
  stage2Qty: number;
  stage2Uom: UOM;
  bomSizeType: string;
  batches: number;
  secondaryPackaging: boolean;
  parentJobId?: string;          // set for an auto-added packaging job
  jobNo?: string;                // filled once posted in PACT
  pactStatus: PactStatus;
  createdBy: string;
  createdAt: string;
}

// ---- API payloads ----

export interface SubmitRequest {
  groupId: ID;
  productionDate: string;
  createdBy: string;
  rows: JobRow[];
}

export interface SubmitResult {
  groupId: ID;
  jobs: Job[];
  pmrs: Pmr[];
}
