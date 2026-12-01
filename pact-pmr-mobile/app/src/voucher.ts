// Build the Job + batch-PMR plan in the app (so the server route stays a thin insert).
// Mirrors backend/src/voucher.js. The produced shapes match what the Submitted tab and
// the PACT worker read from production_jobs.payload.
import type { Bom, JobRow } from "./types";
import { expandSecondaryRows, batchCount, batchSizes, fmtQty } from "./preview";

export interface BuiltJob { bomCode: string; bomName: string; docName: string; batches: number; isPack: boolean; parentBomCode?: string }
export interface BuiltLine { materialCode: string; materialName: string; qty: number; uom: string; stage: 1 | 2 }
// batchQty: how much of a batch this PMR covers -- 1, or the remainder on the last PMR of a decimal job (1.5 -> 1, 0.5).
export interface BuiltPmr { jobBomCode: string; batchNo: number; batchQty: number; bomCode: string; bomName: string; lines: BuiltLine[] }

const pad2 = (n: number) => String(n).padStart(2, "0");
export function ddmmyyyy(iso: string) { const d = new Date(iso + "T00:00:00"); return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`; }

export function buildVouchers(productionDate: string, rows: JobRow[], byCode: Record<string, Bom>): { jobs: BuiltJob[]; pmrs: BuiltPmr[] } {
  const expanded = expandSecondaryRows(rows, byCode);
  const jobs: BuiltJob[] = [];
  const pmrs: BuiltPmr[] = [];
  for (const row of expanded) {
    const bom = byCode[row.bomCode];
    const batches = batchCount(row.batches);
    jobs.push({ bomCode: row.bomCode, bomName: row.bomName, docName: `${row.bomName} ${ddmmyyyy(productionDate)} ${fmtQty(batches)}BATCH`, batches, isPack: !!row.autoFromSecondaryOf, parentBomCode: row.autoFromSecondaryOf });
    const lines: BuiltLine[] = [];
    if (bom) {
      for (const l of bom.stage1) lines.push({ materialCode: l.materialCode, materialName: l.materialName, qty: l.qtyPerBatch, uom: l.uom, stage: 1 });
      if (row.autoFromSecondaryOf) {
        const inQty = row.packInputQty ?? 0;   // primary output consumed (S1 is now the carton count)
        lines.unshift({ materialCode: row.autoFromSecondaryOf, materialName: `${row.bomName} output`, qty: +(inQty / batches).toFixed(3), uom: row.packInputUom || row.stage1Uom, stage: 1 });
      }
      for (const l of bom.stage2) lines.push({ materialCode: l.materialCode, materialName: l.materialName, qty: l.qtyPerBatch, uom: l.uom, stage: 2 });
    }
    batchSizes(batches).forEach((q, i) => pmrs.push({ jobBomCode: row.bomCode, batchNo: i + 1, batchQty: q, bomCode: row.bomCode, bomName: row.bomName,
      lines: q === 1 ? lines : lines.map((l) => ({ ...l, qty: +(l.qty * q).toFixed(3) })) }));
  }
  return { jobs, pmrs };
}

export function dedupeKey(productionDate: string, rows: JobRow[]) {
  return `${productionDate}#${rows.map((r) => `${r.bomCode}:${r.batches}${r.secondaryPackaging ? ":S" : ""}`).sort().join("|")}`;
}
