// Client-side mirror of the backend's secondary-packaging expansion, so the planning
// table can show the auto-added packaging rows live before submit. The backend remains
// the source of truth — see backend/src/voucher.js (keep the two in sync).
import type { Bom, JobRow } from "./types";

export function expandSecondaryRows(rows: JobRow[], bomsByCode: Record<string, Bom>): JobRow[] {
  const present = new Set(rows.map((r) => r.bomCode));
  const out: JobRow[] = [];
  for (const row of rows) {
    out.push(row);
    const bom = bomsByCode[row.bomCode];
    if (!bom || !bom.hasSecondaryPackaging || !bom.secondaryBomCode) continue;
    if (present.has(bom.secondaryBomCode)) continue;
    const sec = bomsByCode[bom.secondaryBomCode];
    if (!sec) continue;

    const primaryOutputTotal = (row.batches || 1) * (bom.batchSize || 0);
    // Packaging runs batch-for-batch with the primary (mirror of backend voucher.js).
    const secBatches = Math.max(1, Math.floor(row.batches || 1));
    out.push({
      bomCode: sec.bomCode,
      bomName: sec.name,
      category: sec.category,
      stage1Qty: primaryOutputTotal,
      stage1Uom: bom.batchUom,
      stage2Qty: 0,
      stage2Uom: sec.batchUom,
      bomSizeType: sec.sizeType,
      batches: secBatches,
      secondaryPackaging: false,
      autoFromSecondaryOf: bom.bomCode,
    });
    present.add(sec.bomCode);
  }
  return out;
}

export function rowFromBom(bom: Bom): JobRow {
  return {
    bomCode: bom.bomCode,
    bomName: bom.name,
    category: bom.category,
    stage1Qty: bom.batchSize,
    stage1Uom: bom.batchUom,
    stage2Qty: 0,
    stage2Uom: bom.batchUom,
    bomSizeType: bom.sizeType,
    batches: 1,
    secondaryPackaging: bom.hasSecondaryPackaging,
    secondaryBomCode: bom.secondaryBomCode,
  };
}
