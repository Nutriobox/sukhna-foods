// Pure logic for the Stock Issue / WIP module — no React, no I/O, so it is unit-testable
// and shared in spirit with backend/src/stock-core.js (kept in sync, like voucher.ts/js).
import type {
  StockPmrItem, BatchCode, ScanEntry, IssueLineView, WipBatch, WipLineView, StockEntry, ReportRow,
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

/** Fiscal-year challan number like PACT's "26-27/9724". */
export function formatChallanNo(seq: number, todayIso = new Date().toISOString().slice(0, 10)): string {
  const y = Number(todayIso.slice(0, 4));
  const m = Number(todayIso.slice(5, 7));
  const startYear = m >= 4 ? y : y - 1;                        // Indian FY starts in April
  const fy = `${String(startYear % 100).padStart(2, "0")}-${String((startYear + 1) % 100).padStart(2, "0")}`;
  return `${fy}/${String(seq).padStart(4, "0")}`;
}
