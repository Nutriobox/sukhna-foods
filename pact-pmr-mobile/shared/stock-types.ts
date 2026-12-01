// Data model for the Inventory → Stock Issue module.
//
// The planning app (Plan tab) CREATES Jobs + PMRs in PACT. This module CONSUMES them
// on the shop floor: an operator picks a pending PMR (or a Job/Batch), scans the raw
// material batch codes being issued, and posts a Stock Issue / WIP entry back to PACT,
// which prints a challan sticker.
//
// Two flows, from the handwritten spec:
//   1. Stock Issue (PMR-driven, "same as Dispatch tool"): pick a pending PMR → see its
//      pending items → fetch ACTIVE batch codes → scan → PMR qty vs Scanned qty vs
//      Pending qty → Post → sticker (challan).
//   2. WIP Punch (Job/Batch-driven): pick a Job + Batch No → ideal WIP qty → punch the
//      actual WIP qty → Ideal vs Punched vs Pending (−ve pending / +ve excess) → Post.
//
// Plus a date-wise tabular report (Job Name · Batch No · Ideal WIP · Punched · Pending).

import type { UOM } from "./types";

// ---- Stock Issue (PMR-driven) ----

/** One raw-material line on a PMR that still needs stock issued against it. */
export interface StockPmrItem {
  materialCode: string;
  materialName: string;
  uom: UOM;
  pmrQty: number;      // qty the PMR requires
  issuedQty: number;   // qty already issued before this session (resumed PMRs); 0 for fresh
}

/** A pending Production Material Request available to issue stock against. */
export interface StockPmr {
  pmrNo: string;             // PACT PMR voucher no, e.g. "26-27/9724"
  jobName: string;           // "DAL MAKHNI (1 KG) 07-12-2026 4BATCH"
  bomCode: string;
  bomName: string;
  batchNo: number;           // 1..N
  productionDate: string;    // yyyy-mm-dd
  items: StockPmrItem[];
}

/** An active stock lot (batch code) for a material — the scannable barcode. */
export interface BatchCode {
  materialCode: string;
  batchCode: string;         // the scannable barcode / lot code
  receivedAt: string;        // yyyy-mm-dd the lot was received/booked in (drives FIFO)
  expiry: string;            // yyyy-mm-dd
  availableQty: number;
  uom: UOM;
}

// ---- Validation config (admin-controlled) ----

/**
 * Admin-controlled validation rules for Stock Issue. A rule is enforced only when
 * BOTH `masterOn` and the rule's own flag are true. Non-admins never see or change this.
 */
export interface ValidationConfig {
  masterOn: boolean;         // master switch over all rules
  enforceFifo: boolean;      // issue oldest-received lot first; block out-of-order scans
  blockNearExpiry: boolean;  // refuse to register a lot within `nearExpiryDays` of expiry
  nearExpiryDays: number;    // shelf-life margin in days (a lot needs ≥ this many days left)
}

/** What the app learns about the current operator's access + the live config. */
export interface ConfigResponse {
  config: ValidationConfig;
  isAdmin: boolean;
  admins?: string[];         // only returned to admins
}

/** A single scan the operator has captured in the current Stock Issue session. */
export interface ScanEntry {
  materialCode: string;
  batchCode: string;
  qty: number;
  at: number;                // ms timestamp — drives "recently scanned" reordering
}

/** The computed view of one item row while issuing (what the table shows). */
export interface IssueLineView {
  materialCode: string;
  materialName: string;
  uom: UOM;
  pmrQty: number;
  scannedQty: number;        // issuedQty + everything scanned this session
  pendingQty: number;        // pmrQty − scannedQty (can go negative = over-issued)
  lastScanAt: number;        // 0 if never scanned this session
}

// ---- WIP Punch (Job/Batch-driven) ----

/** One batch of a Job awaiting its WIP punch. */
export interface WipBatch {
  jobName: string;
  bomCode: string;
  bomName: string;
  batchNo: number;
  batchCode: string;         // active batch code assigned to this batch
  productionDate: string;
  idealWipQty: number;       // ideal WIP output for this batch
  punchedQty: number;        // already punched (0 if not yet)
  uom: UOM;
}

/** The computed view of a WIP batch row. variance = punched − ideal (−ve pending / +ve excess). */
export interface WipLineView {
  jobName: string;
  batchNo: number;
  batchCode: string;
  idealWipQty: number;
  punchedQty: number;
  variance: number;          // −ve = still pending, +ve = excess
  uom: UOM;
}

// ---- Posted entries + report ----

export type StockEntryKind = "ISSUE" | "WIP";

/** A posted Stock Issue / WIP entry — what PACT turns into a challan sticker. */
export interface StockEntry {
  id: string;
  kind: StockEntryKind;
  challanNo: string;         // PACT challan / sticker no (filled on post)
  date: string;             // yyyy-mm-dd the entry belongs to
  jobName: string;
  bomCode: string;
  batchNo: number;
  pmrNo?: string;            // set for ISSUE entries
  lines: {
    materialCode?: string;
    materialName?: string;
    batchCode: string;
    qty: number;
    uom: UOM;
  }[];
  idealWipQty?: number;      // set for WIP entries
  punchedQty?: number;       // set for WIP entries
  createdBy: string;
  createdAt: string;
}

/** One row of the date-wise tabular report. */
export interface ReportRow {
  jobName: string;
  batchNo: number;
  idealWipQty: number;
  punchedQty: number;
  pendingQty: number;        // idealWipQty − punchedQty
  challanNo: string;
  kind: StockEntryKind;
}
