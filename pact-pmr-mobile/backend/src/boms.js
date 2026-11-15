// BOM master source.
//
// REAL FEED: the PACT report "Stage wise BOM with wastage summary" — per product,
// Stage 1 / Stage 2 INPUT material lines + the finished-good OUTPUT (qty + unit).
// Export it from PACT and run `node scripts/import-bom.js <file.csv|xlsx>` to produce
// src/boms-real.json. (transformBomIdeal below encodes the same mapping.)
//
// How getBoms() resolves, in order:
//   1. boms-real.json  — real data imported from the PACT report.
//   2. seed-boms.json  — the demo seed (fallback / used by tests).
const fs = require("fs");
const path = require("path");

let cache = null;

function loadReal() {
  const p = path.join(__dirname, "boms-real.json");
  try {
    if (fs.existsSync(p)) {
      const data = JSON.parse(fs.readFileSync(p, "utf8"));
      if (Array.isArray(data) && data.length) return data;
    }
  } catch (e) {
    console.error("boms-real.json unreadable, falling back to seed:", e.message);
  }
  return null;
}

async function getBoms() {
  if (cache) return cache;
  cache = loadReal() || require("./seed-boms.json");
  return cache;
}

async function getBomsByCode() {
  const list = await getBoms();
  return Object.fromEntries(list.map((b) => [b.bomCode, b]));
}

/**
 * Transform rows of the dashboard's "BOM Ideal" table into Bom[].
 * `rows` is an array of cell-arrays (as rendered/exported), where a product starts
 * at a group row (few cells) and is followed by INPUT/OUTPUT lines:
 *   [Section, Stage, Product Code, Product Name, Category, Unit, Usage Qty,
 *    Wastage %, Issue Qty, Issue Qty (Yield), Rate, Value, OPQty]
 * This is the exact mapping validated against the live dashboard.
 */
function transformBomIdeal(rows, secPackMap = {}) {
  const num = (s) => { const n = parseFloat(String(s ?? "").replace(/[,₹\s]/g, "")); return isFinite(n) ? n : 0; };
  const clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ").replace(/(WIP|Pack)\1+/g, "$1").replace(/\s*(WIP|Pack)\s*$/, "").trim();

  const boms = [];
  let cur = null;
  for (const r of rows) {
    if (!Array.isArray(r)) continue;
    if (r.length <= 2) { // product group header
      const head = String(r[0] ?? "").replace(/\s+/g, " ");
      const name = head.split(/\s*✓|\s*·?\s*Approve|\s*Mark Inactive/)[0].trim();
      if (!name) continue;
      const m = head.match(/Qty:\s*([\d,]+).*?Units?:\s*([A-Za-z]+)/i);
      cur = { bomCode: "", name, category: "", uom: "", sizeType: "", batchSize: m ? num(m[1]) : 0, batchUom: m ? m[2] : "",
              stage1: [], stage2: [], hasSecondaryPackaging: false, secondaryBomCode: undefined, secPack: 0, _out: [] };
      boms.push(cur);
      continue;
    }
    if (!cur || r.length < 13) continue;
    const [section, stage, code, pname, cat, unit, usage, , issue, , , , op] = r.map(clean);
    if (section === "INPUT") {
      if (!cur.category) cur.category = cat;
      (/2/.test(stage) ? cur.stage2 : cur.stage1).push({ materialCode: code, materialName: pname, qtyPerBatch: num(issue) || num(usage), uom: unit });
    } else if (section === "OUTPUT") {
      cur._out.push(code);
      if (num(op)) { cur.batchSize = num(op); cur.batchUom = unit; cur.uom = unit; }
    }
  }

  for (const b of boms) {
    b.bomCode = b._out[b._out.length - 1] || b._out[0] || b.name;
    b.uom = b.uom || b.batchUom;
    b.sizeType = b.sizeType || b.batchUom;
    b.secPack = secPackMap[b.bomCode] || 0;
    delete b._out;
  }
  // Secondary-packaging linkage: a BOM whose Stage-1 input is another BOM's finished output.
  const byInput = {};
  boms.forEach((b) => b.stage1.forEach((l) => { (byInput[l.materialCode] = byInput[l.materialCode] || []).push(b.bomCode); }));
  for (const b of boms) {
    const sec = byInput[b.bomCode];
    if (sec && sec.length) { b.hasSecondaryPackaging = true; b.secondaryBomCode = sec[0]; }
  }
  return boms;
}

module.exports = { getBoms, getBomsByCode, transformBomIdeal, _clearCache: () => { cache = null; } };
