#!/usr/bin/env node
// Import the PACT report "Stage wise BOM with wastage summary" into the app's BOM feed.
//
//   node scripts/import-bom.js <path-to-report.csv|.xlsx>
//
// Produces src/boms-real.json, which getBoms() serves to the app.
//
// Real report layout (one row per material line; a product = one BOMCode):
//   Section(INPUT/OUTPUT) · Stage · BOMCode · BOM(name + "(FP: .. Qty: N Units: X)") ·
//   BOMStatus · Product Code · Product Name · Unit · Usage Qty · Wastage · Raw Qty ·
//   Rate · Value · EffectiveWastage · OPQty
// Columns are matched by header, so minor renames are fine.

const fs = require("fs");
const path = require("path");

const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/import-bom.js <report.csv|report.xlsx>"); process.exit(1); }

// ---------- read as array-of-rows ----------
async function readRows(fp) {
  // Live endpoint or a saved JSON response: {data:[header,...rows]} or a bare array.
  if (/^https?:\/\//i.test(fp)) {
    const j = await fetch(fp).then((r) => r.json());
    const data = Array.isArray(j) ? j : j.data;
    if (!Array.isArray(data)) { console.error("No array-of-arrays in response (expected a `data` field)."); process.exit(1); }
    return data;
  }
  const ext = path.extname(fp).toLowerCase();
  if (ext === ".json") {
    const j = JSON.parse(fs.readFileSync(fp, "utf8"));
    return Array.isArray(j) ? j : j.data;
  }
  if ([".csv", ".tsv", ".txt"].includes(ext)) return parseDelimited(fs.readFileSync(fp, "utf8"), ext === ".tsv" ? "\t" : ",");
  if ([".xlsx", ".xls"].includes(ext)) {
    let XLSX; try { XLSX = require("xlsx"); } catch { console.error("Excel needs 'xlsx': npm install xlsx (or export CSV)."); process.exit(1); }
    const wb = XLSX.readFile(fp);
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" });
  }
  console.error("Unsupported file type: " + ext + " (use a URL, .json, .csv or .xlsx)"); process.exit(1);
}
function parseDelimited(text, delim) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c === "\r") { /* skip */ }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

// ---------- helpers ----------
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const num = (s) => { const n = parseFloat(String(s ?? "").replace(/[,₹%\s]/g, "")); return isFinite(n) ? n : 0; };
const clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ").replace(/(WIP|Pack)\1+/g, "$1").replace(/\s*(WIP|Pack)\s*$/, "").trim();
function findCol(header, ...pats) { for (let i = 0; i < header.length; i++) { const h = norm(header[i]); if (pats.some((p) => p.test(h))) return i; } return -1; }

function build(rows) {
  // find the header row (first row that has Section + Stage)
  let hi = rows.findIndex((r) => Array.isArray(r) && r.some((c) => norm(c) === "section") && r.some((c) => norm(c) === "stage"));
  if (hi < 0) { console.error("No header row with Section/Stage found."); process.exit(1); }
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
  if (col.section < 0 || col.stage < 0 || col.name < 0) {
    console.error("Missing expected columns. Header:\n  " + header.join(" | ")); process.exit(1);
  }
  const get = (r, i) => (i >= 0 ? r[i] : "");
  const groupKey = (r) => clean(get(r, col.bomcode)) || clean(get(r, col.bomlabel));

  const boms = [];
  const byKey = {};
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r) || r.every((c) => String(c).trim() === "")) continue;
    const section = clean(get(r, col.section)).toUpperCase();
    if (section !== "INPUT" && section !== "OUTPUT") continue; // skip repeated headers / notes

    const key = groupKey(r);
    if (!key) continue;
    let cur = byKey[key];
    if (!cur) {
      const label = clean(get(r, col.bomlabel)) || key;
      const name = label.split(/\(FP:/i)[0].trim() || label;
      const m = String(get(r, col.bomlabel)).match(/Qty:\s*([\d.,]+)\s*Units?:\s*([A-Za-z]+)/i);
      cur = {
        bomCode: clean(get(r, col.bomcode)) || key,
        name, category: "",
        uom: m ? m[2] : "", sizeType: m ? m[2] : "",
        batchSize: m ? num(m[1]) : 0, batchUom: m ? m[2] : "",
        active: clean(get(r, col.status)).toLowerCase() !== "inactive",
        stage1: [], stage2: [], hasSecondaryPackaging: false, secondaryBomCode: undefined,
        _out: [],
      };
      byKey[key] = cur; boms.push(cur);
    }
    const stage = clean(get(r, col.stage));
    const unit = clean(get(r, col.unit));
    if (section === "INPUT") {
      const qty = num(get(r, col.issue)) || num(get(r, col.usage));
      (/2/.test(stage) ? cur.stage2 : cur.stage1).push({ materialCode: clean(get(r, col.code)), materialName: clean(get(r, col.name)), qtyPerBatch: qty, uom: unit });
    } else { // OUTPUT
      cur._out.push(clean(get(r, col.code)));
      const op = num(get(r, col.op));
      if (op && !cur.batchSize) { cur.batchSize = op; cur.batchUom = unit; cur.uom = unit; cur.sizeType = unit; }
    }
  }

  // Secondary-packaging linkage (user's rule): a BOM S is the secondary pack of P when
  //  - S has ONLY Stage 1 (no Stage 2), and
  //  - one of S's Stage-1 inputs is P's finished OUTPUT.
  // (A consumer that itself has Stage 2 is a derived recipe, not packaging — skip it.)
  const outputOwner = {};
  boms.forEach((b) => b._out.forEach((code) => { if (code) outputOwner[code] = b.bomCode; }));
  // base product name = name without the (size/pack) qualifier, so a pack variant
  // like "... (1 KG)" and "... (1 KG/8 PACK)" share a base.
  const base = (n) => String(n).toLowerCase().split("(")[0].trim();
  const sameProduct = (a, b) => { const x = base(a), y = base(b); return x.length >= 5 && y.length >= 5 && (x === y || x.startsWith(y) || y.startsWith(x)); };
  for (const s of boms) {
    if (s.stage2.length) continue;            // secondary pack = stage 1 only
    for (const line of s.stage1) {
      const owner = outputOwner[line.materialCode];
      if (owner && owner !== s.bomCode) {
        const parent = boms.find((x) => x.bomCode === owner);
        if (parent && sameProduct(parent.name, s.name)) { parent.hasSecondaryPackaging = true; parent.secondaryBomCode = s.bomCode; }
      }
    }
  }
  boms.forEach((b) => delete b._out);
  return boms;
}

// ---------- run ----------
(async () => {
  const all = build(await readRows(file));
  const active = all.filter((b) => b.active);
  active.forEach((b) => delete b.active);
  const out = path.join(__dirname, "..", "src", "boms-real.json");
  fs.writeFileSync(out, JSON.stringify(active, null, 2));
  console.log(`Imported ${active.length} active BOMs (of ${all.length}) -> ${path.relative(process.cwd(), out)}`);
  console.log(`  with Stage 2: ${active.filter((b) => b.stage2.length).length}, secondary-linked: ${active.filter((b) => b.hasSecondaryPackaging).length}`);
  console.log("Restart the local server / redeploy so getBoms() serves the new data.");
})();
