// Transform the live PACT "Stage wise BOM with wastage summary" feed
// (Supabase costing_snapshots, served by /api/costing/bom as array-of-arrays with a
// header row) into our Bom[]. Mirrors backend/scripts/import-bom.js — keep in sync.
import type { Bom, BomLine, UOM } from "./types";

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const num = (s: unknown) => { const n = parseFloat(String(s ?? "").replace(/[,₹%\s]/g, "")); return isFinite(n) ? n : 0; };
const clean = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ").replace(/(WIP|Pack)\1+/g, "$1").replace(/\s*(WIP|Pack)\s*$/, "").trim();
function findCol(header: unknown[], ...pats: RegExp[]) {
  for (let i = 0; i < header.length; i++) { const h = norm(header[i]); if (pats.some((p) => p.test(h))) return i; }
  return -1;
}

interface Raw extends Bom { active: boolean; _out: string[] }

export function transformBomIdeal(rows: unknown[][]): Bom[] {
  const hi = rows.findIndex((r) => Array.isArray(r) && r.some((c) => norm(c) === "section") && r.some((c) => norm(c) === "stage"));
  if (hi < 0) return [];
  const header = rows[hi];
  const col = {
    section: findCol(header, /^section$/),
    stage: findCol(header, /^stage$/),
    bomcode: findCol(header, /^bomcode$/, /^bomid$/),
    bomlabel: findCol(header, /^bom$/, /^bomname$/),
    status: findCol(header, /^bomstatus$/, /^status$/),
    code: findCol(header, /^productcode$/, /^itemcode$/, /^materialcode$/),
    name: findCol(header, /^productname$/, /^itemname$/, /^materialname$/),
    unit: findCol(header, /^unit$/, /^uom$/),
    usage: findCol(header, /usageqty/),
    issue: findCol(header, /^rawqty$/, /^issueqty$/, /issueqty(?!.*yield)/),
    op: findCol(header, /^opqty$/, /outputqty/),
  };
  const get = (r: unknown[], i: number) => (i >= 0 ? r[i] : "");
  const key = (r: unknown[]) => clean(get(r, col.bomcode)) || clean(get(r, col.bomlabel));

  const boms: Raw[] = [];
  const byKey: Record<string, Raw> = {};
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r) || r.every((c) => String(c).trim() === "")) continue;
    const section = clean(get(r, col.section)).toUpperCase();
    if (section !== "INPUT" && section !== "OUTPUT") continue;
    const k = key(r);
    if (!k) continue;
    let cur = byKey[k];
    if (!cur) {
      const label = clean(get(r, col.bomlabel)) || k;
      const name = label.split(/\(FP:/i)[0].trim() || label;
      const m = String(get(r, col.bomlabel)).match(/Qty:\s*([\d.,]+)\s*Units?:\s*([A-Za-z]+)/i);
      const uom = (m ? m[2] : "") as UOM;
      cur = { bomCode: clean(get(r, col.bomcode)) || k, name, category: "", uom, sizeType: m ? m[2] : "",
              batchSize: m ? num(m[1]) : 0, batchUom: uom, stage1: [], stage2: [],
              hasSecondaryPackaging: false, secondaryBomCode: undefined,
              active: clean(get(r, col.status)).toLowerCase() !== "inactive", _out: [] };
      byKey[k] = cur; boms.push(cur);
    }
    const stage = clean(get(r, col.stage));
    const unit = clean(get(r, col.unit)) as UOM;
    if (section === "INPUT") {
      const line: BomLine = { materialCode: clean(get(r, col.code)), materialName: clean(get(r, col.name)), qtyPerBatch: num(get(r, col.issue)) || num(get(r, col.usage)), uom: unit };
      (/2/.test(stage) ? cur.stage2 : cur.stage1).push(line);
    } else {
      cur._out.push(clean(get(r, col.code)));
      const op = num(get(r, col.op));
      if (op && !cur.batchSize) { cur.batchSize = op; cur.batchUom = unit; cur.uom = unit; cur.sizeType = unit; }
    }
  }

  // secondary-packaging linkage: a pack-only BOM (Stage 1 only) consuming a same-named primary's output
  const outputOwner: Record<string, string> = {};
  boms.forEach((b) => b._out.forEach((c) => { if (c) outputOwner[c] = b.bomCode; }));
  const base = (n: string) => n.toLowerCase().split("(")[0].trim();
  const same = (a: string, b: string) => { const x = base(a), y = base(b); return x.length >= 5 && y.length >= 5 && (x === y || x.startsWith(y) || y.startsWith(x)); };
  for (const s of boms) {
    if (s.stage2.length) continue;
    for (const line of s.stage1) {
      const owner = outputOwner[line.materialCode];
      if (owner && owner !== s.bomCode) {
        const parent = boms.find((x) => x.bomCode === owner);
        if (parent && same(parent.name, s.name)) { parent.hasSecondaryPackaging = true; parent.secondaryBomCode = s.bomCode; }
      }
    }
  }

  return boms.filter((b) => b.active).map(({ active, _out, ...b }) => b);
}
