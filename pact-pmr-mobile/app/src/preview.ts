// Client-side mirror of the backend's secondary-packaging expansion, so the planning
// table can show the auto-added packaging rows live before submit. The backend remains
// the source of truth — see backend/src/voucher.js (keep the two in sync).
//
// Columns: S1 Qty/UOM = Stage 1 OUTPUT, S2 Qty/UOM = Stage 2 OUTPUT (per batch, from the BOM),
// in the item's L1 unit (exactly as the PACT feed reports them); the default unit is shown beside.
// Auto secondary pack row: S1 = cartons = (primary S2 total) / (primary qty one carton uses),
// S2 = 0 (a pack BOM is stage-1 only).
import type { Bom, JobRow, UOM } from "./types";

// Mass / volume factors to a base unit (g / ml).
const FACTOR: Record<string, [string, number]> = {
  kg: ["g", 1000], kgs: ["g", 1000], g: ["g", 1], gm: ["g", 1], gms: ["g", 1], grm: ["g", 1], gram: ["g", 1], grams: ["g", 1],
  l: ["ml", 1000], ltr: ["ml", 1000], litre: ["ml", 1000], liter: ["ml", 1000], ml: ["ml", 1],
};
const dim = (u: string) => FACTOR[String(u).toLowerCase()]?.[0];          // "g" | "ml" | undefined (count unit)
export function convertQty(qty: number, from: string, to: string): number {
  const f = FACTOR[String(from).toLowerCase()], t = FACTOR[String(to).toLowerCase()];
  if (!f || !t || f[0] !== t[0]) return qty;
  return (qty * f[1]) / t[1];
}

// Pack size from the product name, in g or ml: the LAST weight/volume token inside the name —
// "(1 KG)" -> 1000 g, "(1000 GMS)" -> 1000 g, "(120 GMS/360 GMS)" -> 360 g, "(8 KG/CARTON)" -> 8000 g.
export function packSize(name: string): { qty: number; base: "g" | "ml" } | null {
  const s = String(name);
  const toks = [...s.matchAll(/([\d.]+)\s*(KGS|KG|GMS|GM|GRM|GRAMS?|G|ML|LTR|L)\b/gi)];
  const t = toks[toks.length - 1];
  if (!t) return null;
  const f = FACTOR[t[2].toLowerCase().replace(/^grams?$/, "g")];
  if (!f) return null;
  // "(60 GMS/8 PCS)" = one container of 8 x 60 g.
  const pcs = s.slice((t.index ?? 0) + t[0].length).match(/^\s*\/\s*([\d.]+)\s*(PCS|PC|PIECES?)\b/i);
  return { qty: parseFloat(t[1]) * f[1] * (pcs ? parseFloat(pcs[1]) : 1), base: f[0] as "g" | "ml" };
}

// Express `qty uom` of the pack named `name` in g/ml (count units via the pack size). null if unknown.
function toBase(qty: number, uom: string, name: string): number | null {
  const ps = packSize(name);
  const d = dim(uom);
  if (d) return ps && d !== ps.base ? null : convertQty(qty, uom, d === "g" ? "g" : "ml");
  return ps ? qty * ps.qty : null;
}

// The default-unit view of an L1 qty (display only). null when it is the same unit / not convertible.
// `perUnit` (g/ml in one count unit) overrides the name's pack size — used for a carton row,
// where one carton holds what it consumes (8 x 1 KG = 8000 g), not what its name's last token says.
export function toDefault(qty: number, uom: string, defUom: string | undefined, name: string, perUnit?: number): { qty: number; uom: string } | null {
  if (!defUom || String(defUom).toLowerCase() === String(uom).toLowerCase()) return null;
  const du = dim(uom), dd = dim(defUom);
  if (du && dd) return du === dd ? { qty: convertQty(qty, uom, defUom), uom: defUom } : null;
  const ps = perUnit && dd ? { qty: perUnit, base: dd } : packSize(name);
  if (!ps) return null;
  if (du && !dd) return { qty: convertQty(qty, uom, ps.base) / ps.qty, uom: defUom };     // 163000 Gms -> 163 Pkt
  if (!du && dd) return { qty: convertQty(qty * ps.qty, ps.base, defUom), uom: defUom };  // 20 Carton -> 160 Kg
  return null;
}
export const fmtQty = (n: number) => String(+n.toFixed(3));

// Batches can be a decimal (1.5 = one full batch + a half batch). Anything not > 0 counts as 1.
export const batchCount = (b: number) => (b > 0 && isFinite(b) ? +(+b).toFixed(3) : 1);
// One PMR per started batch: 1.5 batches -> 2 PMRs (the last one for the 0.5).
export const pmrCount = (b: number) => Math.ceil(batchCount(b) - 1e-9);
// Size of each batch PMR: 1, 1, ..., then the remainder (1.5 -> [1, 0.5]).
export function batchSizes(b: number): number[] {
  const n = batchCount(b), k = pmrCount(n), out: number[] = [];
  for (let i = 1; i <= k; i++) out.push(i < k ? 1 : +(n - (k - 1)).toFixed(3));
  return out;
}

export function expandSecondaryRows(rows: JobRow[], bomsByCode: Record<string, Bom>): JobRow[] {
  const present = new Set(rows.map((r) => r.bomCode));
  const out: JobRow[] = [];
  for (const row of rows) {
    out.push(row);
    const bom = bomsByCode[row.bomCode];
    // Only when the operator switched Sec Pack to Yes on this row (default No).
    if (!row.secondaryPackaging || !bom || !bom.hasSecondaryPackaging || !bom.secondaryBomCode) continue;
    if (present.has(bom.secondaryBomCode)) continue;
    const sec = bomsByCode[bom.secondaryBomCode];
    if (!sec) continue;

    // Primary finished output = its S2 (or S1 for a single-stage primary), for all batches, in L1.
    const batches = batchCount(row.batches);                         // decimal batches allowed (e.g. 1.5)
    const fin = row.stage2Qty > 0 ? { qty: row.stage2Qty, uom: row.stage2Uom } : { qty: row.stage1Qty, uom: row.stage1Uom };
    const primaryTotal = fin.qty * batches;

    // Primary consumed by ONE carton (secondary batch). The feed gives it in L1 (grams/ml for a
    // weighed pack: 8000 = 8 x 1 KG, 6000 = 48 x 125 g) even when its unit column says Kg/Pkt.
    // A value below one pack's size is a plain count/weight in its stated unit (e.g. "8 Kg", "24 Bottle").
    const ps = packSize(bom.name);
    const q = bom.secondaryInputQty || 0, qu = bom.secondaryInputUom || fin.uom;
    let ratio = 0;                                                    // cartons per unit of primary output
    let inBase: number | null = null;                                 // primary g/ml one carton holds
    if (q > 0) {
      const primBase = toBase(primaryTotal, fin.uom, bom.name);
      inBase = ps && q >= ps.qty ? q : toBase(q, qu, bom.name);
      if (primBase != null && inBase) ratio = primBase / inBase / primaryTotal;
      else if (String(qu).toLowerCase() === String(fin.uom).toLowerCase() || (dim(qu) && dim(qu) === dim(fin.uom)))
        ratio = 1 / convertQty(q, qu, fin.uom);                       // no pack size: same-kind units only
    }
    const secOutPerBatch = sec.stage1Out?.qty || 1;                   // cartons one secondary batch makes
    // Only whole cartons can be packed; the leftover stays as primary pack.
    const cartons = Math.floor(primaryTotal * ratio * secOutPerBatch + 1e-9);
    const secUom = (sec.stage1Out?.uom || sec.batchUom) as UOM;
    const perCarton = inBase && ps ? inBase / secOutPerBatch : undefined;   // g/ml in one carton

    out.push({
      bomCode: sec.bomCode,
      bomName: sec.name,
      category: sec.category,
      stage1Qty: cartons,
      stage1Uom: secUom,
      stage1DefUom: (perCarton && ps ? (ps.base === "g" ? "KG" : "L") : undefined) as UOM | undefined,   // 20 Carton (= 160 Kg)
      stage1DefPer: perCarton,
      stage2Qty: 0,
      stage2Uom: secUom,
      bomSizeType: sec.sizeType,
      batches,                                                         // packaging runs batch-for-batch with the primary
      secondaryPackaging: false,
      autoFromSecondaryOf: bom.bomCode,
      packInputQty: primaryTotal,
      packInputUom: fin.uom,
    });
    present.add(sec.bomCode);
  }
  return out;
}

export function rowFromBom(bom: Bom): JobRow {
  const s1 = bom.stage1Out || { qty: bom.batchSize, uom: bom.batchUom, defUom: bom.uom };
  return {
    bomCode: bom.bomCode,
    bomName: bom.name,
    category: bom.category,
    stage1Qty: s1.qty,
    stage1Uom: s1.uom,
    stage1DefUom: s1.defUom,
    stage2Qty: bom.stage2Out?.qty ?? 0,                               // 0 for a stage-1-only BOM
    stage2Uom: bom.stage2Out?.uom ?? s1.uom,
    stage2DefUom: bom.stage2Out?.defUom,
    bomSizeType: bom.sizeType,
    batches: 1,
    secondaryPackaging: false,                                      // Sec Pack defaults to No; tap to switch to Yes
    secondaryBomCode: bom.secondaryBomCode,
  };
}
