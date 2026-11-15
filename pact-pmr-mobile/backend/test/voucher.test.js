// Multi-scenario tests for the voucher-generation core.
// Run: node --test   (from the backend/ folder)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildVouchers, expandSecondaryRows, ddmmyyyy } = require("../src/voucher");
const seed = require("../src/seed-boms.json");

const bomsByCode = Object.fromEntries(seed.map((b) => [b.bomCode, b]));

// deterministic deps
function deps() {
  let n = 0;
  return { id: () => `id-${++n}`, now: () => "2026-11-14T10:00:00.000Z" };
}

function rowFor(bomCode, batches, over = {}) {
  const b = bomsByCode[bomCode];
  return {
    bomCode,
    bomName: b.name,
    category: b.category,
    stage1Qty: b.batchSize * batches,
    stage1Uom: b.batchUom,
    stage2Qty: 0,
    stage2Uom: b.batchUom,
    bomSizeType: b.sizeType,
    batches,
    secondaryPackaging: b.hasSecondaryPackaging,
    secondaryBomCode: b.secondaryBomCode,
    ...over,
  };
}

test("date formatting is dd-mm-yyyy", () => {
  assert.equal(ddmmyyyy("2026-11-15"), "15-11-2026");
});

test("scenario: single product, 4 batches -> 1 job + 4 PMRs (Aloo Sabji example)", () => {
  // Note: Aloo Sabji has secondary packaging, so expect an auto-added packaging job too.
  const req = { groupId: "g1", productionDate: "2026-11-15", createdBy: "tester", rows: [rowFor("B000342", 4)] };
  const { jobs, pmrs } = buildVouchers(req, bomsByCode, deps());

  const primary = jobs.find((j) => j.bomCode === "B000342");
  assert.ok(primary, "primary job exists");
  assert.equal(primary.docName, "ALOO SABJI (1 KG) 15-11-2026 4BATCH");
  assert.equal(primary.batches, 4);

  const primaryPmrs = pmrs.filter((p) => p.bomCode === "B000342");
  assert.equal(primaryPmrs.length, 4, "4 batch PMRs for the primary job");
  assert.deepEqual(primaryPmrs.map((p) => p.batchNo), [1, 2, 3, 4]);
});

test("scenario: secondary packaging is auto-added, batch-for-batch with primary", () => {
  // primary output = 4 batches * 40 KG = 160; packaging runs the same 4 batches.
  const req = { groupId: "g1", productionDate: "2026-11-15", createdBy: "tester", rows: [rowFor("B000342", 4)] };
  const rows = expandSecondaryRows(req.rows, bomsByCode);
  assert.equal(rows.length, 2, "packaging row auto-added");

  const pack = rows[1];
  assert.equal(pack.bomCode, "B000359");
  assert.equal(pack.autoFromSecondaryOf, "B000342");
  assert.equal(pack.stage1Qty, 160, "packaging consumes primary output total");
  assert.equal(pack.batches, 4, "same batch count as primary");

  const { jobs, pmrs } = buildVouchers(req, bomsByCode, deps());
  const packJob = jobs.find((j) => j.bomCode === "B000359");
  assert.ok(packJob && packJob.parentJobId, "packaging job links to primary job");
  assert.equal(pmrs.filter((p) => p.bomCode === "B000359").length, 4);

  // packaging PMR gets the primary finished good as a Stage-1 input line
  const packPmr = pmrs.find((p) => p.bomCode === "B000359");
  assert.equal(packPmr.lines[0].materialCode, "B000342");
  assert.equal(packPmr.lines[0].stage, 1);
});

test("scenario: user already added the packaging BOM -> not auto-duplicated", () => {
  const rows = [rowFor("B000342", 2), rowFor("B000359", 5, { secondaryPackaging: false })];
  const expanded = expandSecondaryRows(rows, bomsByCode);
  assert.equal(expanded.filter((r) => r.bomCode === "B000359").length, 1);
});

test("scenario: product without secondary packaging -> no auto rows", () => {
  const req = { groupId: "g1", productionDate: "2026-11-15", createdBy: "tester", rows: [rowFor("BOM000158", 3)] };
  const { jobs, pmrs } = buildVouchers(req, bomsByCode, deps());
  assert.equal(jobs.length, 1);
  assert.equal(pmrs.length, 3);
  // each PMR pulls stage 1 (2 lines) + stage 2 (1 line) = 3 lines
  assert.equal(pmrs[0].lines.length, 3);
  assert.equal(pmrs[0].lines.filter((l) => l.stage === 1).length, 2);
  assert.equal(pmrs[0].lines.filter((l) => l.stage === 2).length, 1);
});

test("scenario: multiple products in one submit", () => {
  const req = {
    groupId: "g1",
    productionDate: "2026-11-15",
    createdBy: "tester",
    rows: [rowFor("BOM000158", 2), rowFor("BOM000157", 1), rowFor("BOM000159", 3)],
  };
  const { jobs, pmrs } = buildVouchers(req, bomsByCode, deps());
  assert.equal(jobs.length, 3, "3 jobs, none have secondary packaging");
  assert.equal(pmrs.length, 2 + 1 + 3, "batch PMRs sum across jobs");
});

test("scenario: batches defaults to >=1 even if 0 passed", () => {
  const req = { groupId: "g1", productionDate: "2026-11-15", createdBy: "tester", rows: [rowFor("BOM000158", 0)] };
  const { jobs, pmrs } = buildVouchers(req, bomsByCode, deps());
  assert.equal(jobs[0].batches, 1);
  assert.equal(pmrs.length, 1);
});

test("every generated id is unique", () => {
  const req = {
    groupId: "g1",
    productionDate: "2026-11-15",
    createdBy: "tester",
    rows: [rowFor("B000342", 4), rowFor("BOM000157", 2)],
  };
  const { jobs, pmrs } = buildVouchers(req, bomsByCode, deps());
  const ids = [...jobs.map((j) => j.id), ...pmrs.map((p) => p.id)];
  assert.equal(new Set(ids).size, ids.length);
});
