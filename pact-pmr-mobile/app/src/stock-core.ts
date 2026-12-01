// Pure logic for the Stock Issue / WIP module — no React, no I/O, so it is unit-testable
// and shared in spirit with backend/src/stock-core.js (kept in sync, like voucher.ts/js).
import type {
  StockPmrItem, BatchCode, ScanEntry, IssueLineView, WipBatch, WipLineView, StockEntry, ReportRow, ValidationConfig,
} from "../../shared/stock-types";

// A batch is "active" if it still has shelf life beyond the safety margin.
// The spec's "Active Batch code, Expiry − 1 day" = block a batch one day before it expires,
// i.e. it is usable only while (expiry − 1 day) is still today or later ⇒ expiry ≥ today + 1.
export const EXPIRY_MARGIN_DAYS = 1;

export function addDays(iso: string, d: number): string {
  // UTC math so the result never shifts a day under a non-UTC machine timezone (e.g. IST).
  const dt = new Date(iso + "T00:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + d);
  return dt.toISOString().slice(0, 10);
}

/** True if this lot is still sellable/issuable today given the expiry margin. */
export function isActiveBatch(batch: Pick<BatchCode, "expiry">, todayIso: string, margin = EXPIRY_MARGIN_DAYS): boolean {
  if (!batch.expiry) return true;              // no expiry tracked ⇒ never expires
  return batch.expiry >= addDays(todayIso, margin);
}

/** Active batch codes for a material, soonest-expiry first (FEFO). */
export function activeBatches(batches: BatchCode[], materialCode: string, todayIso: string, margin = EXPIRY_MARGIN_DAYS): BatchCode[] {
  return batches
    .filter((b) => b.materialCode === materialCode && b.availableQty > 0 && isActiveBatch(b, todayIso, margin))
    .sort((a, b) => (a.expiry || "9999").localeCompare(b.expiry || "9999"));
}

/** Total qty scanned this session for a material (across all its batch codes). */
export function scannedFor(scans: ScanEntry[], materialCode: string): number {
  return scans.filter((s) => s.materialCode === materialCode).reduce((n, s) => n + s.qty, 0);
}

function lastScanFor(scans: ScanEntry[], materialCode: string): number {
  let t = 0;
  for (const s of scans) if (s.materialCode === materialCode && s.at > t) t = s.at;
  return t;
}

/** Combine a PMR's items with the current scans into the table rows. */
export function issueLineViews(items: StockPmrItem[], scans: ScanEntry[]): IssueLineView[] {
  return items.map((it) => {
    const scannedQty = +(it.issuedQty + scannedFor(scans, it.materialCode)).toFixed(3);
    return {
      materialCode: it.materialCode,
      materialName: it.materialName,
      uom: it.uom,
      pmrQty: it.pmrQty,
      scannedQty,
      pendingQty: +(it.pmrQty - scannedQty).toFixed(3),
      lastScanAt: lastScanFor(scans, it.materialCode),
    };
  });
}

// "Reordering of line entries": keep the work in progress at the top — rows that still
// have a pending qty come first, most-recently-scanned bubbling up within that group;
// fully-issued rows drop to the bottom.
export function reorderIssueLines(views: IssueLineView[]): IssueLineView[] {
  return [...views].sort((a, b) => {
    const aDone = a.pendingQty <= 0 ? 1 : 0;
    const bDone = b.pendingQty <= 0 ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;                 // pending rows first
    if (a.lastScanAt !== b.lastScanAt) return b.lastScanAt - a.lastScanAt; // recent first
    return a.materialName.localeCompare(b.materialName);
  });
}

/** Can this Stock Issue be posted? Every line must be fully issued (nothing pending). */
export function canPostIssue(views: IssueLineView[]): boolean {
  return views.length > 0 && views.every((v) => v.pendingQty <= 0);
}

export function issueOverScanned(views: IssueLineView[]): IssueLineView[] {
  return views.filter((v) => v.pendingQty < 0);
}

// ---- WIP ----

/** variance = punched − ideal: −ve means still pending (short), +ve means excess. */
export function wipVariance(idealWipQty: number, punchedQty: number): number {
  return +(punchedQty - idealWipQty).toFixed(3);
}

export function wipLineView(b: WipBatch): WipLineView {
  return {
    jobName: b.jobName,
    batchNo: b.batchNo,
    batchCode: b.batchCode,
    idealWipQty: b.idealWipQty,
    punchedQty: b.punchedQty,
    variance: wipVariance(b.idealWipQty, b.punchedQty),
    uom: b.uom,
  };
}

// ---- Report ----

/** Date-wise tabular report rows from posted entries (filtered to one day, newest first). */
export function reportRows(entries: StockEntry[], date: string): ReportRow[] {
  return entries
    .filter((e) => e.date === date)
    .sort((a, b) => a.jobName.localeCompare(b.jobName) || a.batchNo - b.batchNo)
    .map((e) => {
      const ideal = e.idealWipQty ?? 0;
      const punched = e.punchedQty ?? (e.kind === "ISSUE" ? e.lines.reduce((n, l) => n + l.qty, 0) : 0);
      return {
        jobName: e.jobName,
        batchNo: e.batchNo,
        idealWipQty: ideal,
        punchedQty: punched,
        pendingQty: +(ideal - punched).toFixed(3),
        challanNo: e.challanNo,
        kind: e.kind,
      };
    });
}

// ---- Validation (admin-controlled FIFO + near-expiry) ----

export const DEFAULT_CONFIG: ValidationConfig = {
  masterOn: true,
  enforceFifo: true,
  blockNearExpiry: true,
  nearExpiryDays: EXPIRY_MARGIN_DAYS,
};

/** Which rules are actually in force (a rule needs master + its own flag). */
export function effectiveRules(cfg: ValidationConfig): { fifo: boolean; nearExpiry: boolean; days: number } {
  return {
    fifo: cfg.masterOn && cfg.enforceFifo,
    nearExpiry: cfg.masterOn && cfg.blockNearExpiry,
    days: Math.max(0, cfg.nearExpiryDays),
  };
}

/** A lot is "near expiry" (too little shelf life) if it expires before today + `days`. */
export function isNearExpiry(batch: Pick<BatchCode, "expiry">, todayIso: string, days: number): boolean {
  if (!batch.expiry) return false;
  return batch.expiry < addDays(todayIso, days);
}

function remainingQty(batch: BatchCode, scans: ScanEntry[]): number {
  const used = scans.filter((s) => s.batchCode === batch.batchCode).reduce((n, s) => n + s.qty, 0);
  return +(batch.availableQty - used).toFixed(3);
}

/**
 * The lots a material can be issued from, in the order the rules want them used.
 * FIFO on → oldest `receivedAt` first; otherwise FEFO (soonest expiry). Near-expiry
 * lots are dropped when that rule is on; otherwise kept (operator may override).
 */
export function issuableBatches(all: BatchCode[], materialCode: string, todayIso: string, cfg: ValidationConfig): BatchCode[] {
  const eff = effectiveRules(cfg);
  let list = all.filter((b) => b.materialCode === materialCode && b.availableQty > 0);
  if (eff.nearExpiry) list = list.filter((b) => !isNearExpiry(b, todayIso, eff.days));
  return list.sort((a, b) =>
    eff.fifo
      ? (a.receivedAt || "").localeCompare(b.receivedAt || "") || (a.expiry || "9999").localeCompare(b.expiry || "9999")
      : (a.expiry || "9999").localeCompare(b.expiry || "9999") || (a.receivedAt || "").localeCompare(b.receivedAt || ""));
}

/** Under FIFO, the ONE batch code allowed to be issued next (earliest lot with stock left). null if FIFO off. */
export function nextAllowedBatch(all: BatchCode[], materialCode: string, todayIso: string, cfg: ValidationConfig, scans: ScanEntry[]): string | null {
  if (!effectiveRules(cfg).fifo) return null;
  for (const b of issuableBatches(all, materialCode, todayIso, cfg)) {
    if (remainingQty(b, scans) > 0) return b.batchCode;
  }
  return null;
}

/** Validate issuing from a specific lot. Returns the first rule it breaks, or ok. */
export function validateIssueScan(
  batch: BatchCode,
  ctx: { all: BatchCode[]; materialCode: string; todayIso: string; cfg: ValidationConfig; scans: ScanEntry[] },
): { ok: boolean; reason?: string } {
  const eff = effectiveRules(ctx.cfg);
  if (eff.nearExpiry && isNearExpiry(batch, ctx.todayIso, eff.days))
    return { ok: false, reason: `${batch.batchCode} expires ${batch.expiry} — within the ${eff.days}-day limit, so it can't be issued.` };
  if (eff.fifo) {
    const allowed = nextAllowedBatch(ctx.all, ctx.materialCode, ctx.todayIso, ctx.cfg, ctx.scans);
    if (allowed && batch.batchCode !== allowed)
      return { ok: false, reason: `FIFO: issue ${allowed} first (received earlier).` };
  }
  return { ok: true };
}

/** Fiscal-year challan number like PACT's "26-27/9724". */
export function formatChallanNo(seq: number, todayIso = new Date().toISOString().slice(0, 10)): string {
  const y = Number(todayIso.slice(0, 4));
  const m = Number(todayIso.slice(5, 7));
  const startYear = m >= 4 ? y : y - 1;                        // Indian FY starts in April
  const fy = `${String(startYear % 100).padStart(2, "0")}-${String((startYear + 1) % 100).padStart(2, "0")}`;
  return `${fy}/${String(seq).padStart(4, "0")}`;
}
