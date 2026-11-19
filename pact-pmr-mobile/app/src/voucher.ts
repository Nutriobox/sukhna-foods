// Build the Job + batch-PMR plan in the app (so the server route stays a thin insert).
// Mirrors backend/src/voucher.js. The produced shapes match what the Submitted tab and
// the PACT worker read from production_jobs.payload.
import type { Bom, JobRow } from "./types";
import { expandSecondaryRows } from "./preview";

export interface BuiltJob { bomCode: string; bomName: string; docName: string; batches: number; isPack: boolean; parentBomCode?: string }
export interface BuiltLine { materialCode: string; materialName: string; qty: number; uom: string; stage: 1 | 2 }
export interface BuiltPmr { jobBomCode: string; batchNo: number; bomCode: string; bomName: string; lines: BuiltLine[] }

const pad2 = (n: number) => String(n).padStart(2, "0");
export function ddmmyyyy(iso: string) { const d = new Date(iso + "T00:00:00"); return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`; }

export function buildVouchers(productionDate: string, rows: JobRow[], byCode: Record<string, Bom>): { jobs: BuiltJob[]; pmrs: BuiltPmr[] } {
  const expanded = expandSecondaryRows(rows, byCode);
  const jobs: BuiltJob[] = [];
  const pmrs: BuiltPmr[] = [];
  for (const row of expanded) {
    const bom = byCode[row.bomCode];
    const batches = Math.max(1, Math.floor(row.batches || 1));
    jobs.push({ bomCode: row.bomCode, bomName: row.bomName, docName: `${row.bomName} ${ddmmyyyy(productionDate)} ${batches}BATCH`, batches, isPack: !!row.autoFromSecondaryOf, parentBomCode: row.autoFromSecondaryOf });
    const lines: BuiltLine[] = [];
    if (bom) {
      for (const l of bom.stage1) lines.push({ materialCode: l.materialCode, materialName: l.materialName, qty: l.qtyPerBatch, uom: l.uom, stage: 1 });
      if (row.autoFromSecondaryOf) {
        const inQty = row.packInputQty ?? 0;   // primary output consumed (S1 is now the carton count)
        lines.unshift({ materialCode: row.autoFromSecondaryOf, materialName: `${row.bomName} output`, qty: +(inQty / batches).toFixed(3), uom: row.packInputUom || row.stage1Uom, stage: 1 });
      }
      for (const l of bom.stage2) lines.push({ materialCode: l.materialCode, materialName: l.materialName, qty: l.qtyPerBatch, uom: l.uom, stage: 2 });
    }
    for (let b = 1; b <= batches; b++) pmrs.push({ jobBomCode: row.bomCode, batchNo: b, bomCode: row.bomCode, bomName: row.bomName, lines });
  }
  return { jobs, pmrs };
}

export function dedupeKey(productionDate: string, rows: JobRow[]) {
  return `${productionDate}#${rows.map((r) => `${r.bomCode}:${r.batches}${r.secondaryPackaging ? ":S" : ""}`).sort().join("|")}`;
}
