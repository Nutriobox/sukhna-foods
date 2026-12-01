// Tests for the Stock Issue / WIP core logic.
// Run: node --test   (from the backend/ folder)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../src/stock-core");
const { buildSeed } = require("../src/stock-seed");

const TODAY = "2026-12-07";

test("isActiveBatch honours the Expiry − 1 day margin", () => {
  assert.equal(core.isActiveBatch({ expiry: "2026-12-08" }, TODAY), true);  // expires tomorrow → active
  assert.equal(core.isActiveBatch({ expiry: "2026-12-07" }, TODAY), false); // expires today → blocked
  assert.equal(core.isActiveBatch({ expiry: "2026-12-01" }, TODAY), false); // expired
  assert.equal(core.isActiveBatch({ expiry: "" }, TODAY), true);             // no expiry → never expires
});

test("activeBatches drops expired/empty lots and sorts FEFO", () => {
  const batches = [
    { materialCode: "M", batchCode: "late", expiry: "2027-06-01", availableQty: 5, uom: "KG" },
    { materialCode: "M", batchCode: "soon", expiry: "2026-12-20", availableQty: 5, uom: "KG" },
    { materialCode: "M", batchCode: "gone", expiry: "2026-12-07", availableQty: 5, uom: "KG" }, // today → blocked
    { materialCode: "M", batchCode: "empty", expiry: "2027-01-01", availableQty: 0, uom: "KG" },
    { materialCode: "X", batchCode: "other", expiry: "2027-01-01", availableQty: 5, uom: "KG" },
  ];
  const out = core.activeBatches(batches, "M", TODAY);
  assert.deepEqual(out.map((b) => b.batchCode), ["soon", "late"]);
});

test("issueLineViews compute scanned + pending and track last scan", () => {
  const items = [
    { materialCode: "A", materialName: "Dal", uom: "KG", pmrQty: 8, issuedQty: 0 },
    { materialCode: "B", materialName: "Butter", uom: "KG", pmrQty: 2, issuedQty: 0.5 },
  ];
  const scans = [
    { materialCode: "A", batchCode: "a1", qty: 5, at: 100 },
    { materialCode: "A", batchCode: "a2", qty: 3, at: 200 },
    { materialCode: "B", batchCode: "b1", qty: 1, at: 150 },
  ];
  const v = core.issueLineViews(items, scans);
  const a = v.find((x) => x.materialCode === "A");
  const b = v.find((x) => x.materialCode === "B");
  assert.equal(a.scannedQty, 8);
  assert.equal(a.pendingQty, 0);
  assert.equal(a.lastScanAt, 200);
  assert.equal(b.scannedQty, 1.5);   // 0.5 already issued + 1 scanned
  assert.equal(b.pendingQty, 0.5);
});

test("reorderIssueLines: pending first, recently scanned on top, done at bottom", () => {
  const views = [
    { materialCode: "A", materialName: "Aaa", pmrQty: 8, scannedQty: 8, pendingQty: 0, lastScanAt: 50, uom: "KG" },
    { materialCode: "B", materialName: "Bbb", pmrQty: 2, scannedQty: 1, pendingQty: 1, lastScanAt: 300, uom: "KG" },
    { materialCode: "C", materialName: "Ccc", pmrQty: 5, scannedQty: 0, pendingQty: 5, lastScanAt: 0, uom: "KG" },
  ];
  const order = core.reorderIssueLines(views).map((v) => v.materialCode);
  assert.deepEqual(order, ["B", "C", "A"]); // B (pending+recent), C (pending), A (done)
});

test("canPostIssue only when nothing pending", () => {
  assert.equal(core.canPostIssue([{ pendingQty: 0 }, { pendingQty: 0 }]), true);
  assert.equal(core.canPostIssue([{ pendingQty: 0 }, { pendingQty: 2 }]), false);
  assert.equal(core.canPostIssue([{ pendingQty: -1 }]), true); // over-issued still posts
  assert.equal(core.canPostIssue([]), false);
});

test("wipVariance: −ve pending, +ve excess", () => {
  assert.equal(core.wipVariance(96, 90), -6); // short → pending
  assert.equal(core.wipVariance(96, 100), 4); // over → excess
  assert.equal(core.wipVariance(96, 96), 0);
});

test("formatChallanNo uses the Indian fiscal year", () => {
  assert.equal(core.formatChallanNo(9724, "2026-12-07"), "26-27/9724"); // Dec → FY 26-27
  assert.equal(core.formatChallanNo(1, "2026-03-31"), "25-26/0001");    // Mar → FY 25-26
});

test("reportRows build Ideal/Punched/Pending per job+batch for a date", () => {
  const entries = [
    { kind: "WIP", challanNo: "26-27/5001", date: TODAY, jobName: "DAL MAKHNI", bomCode: "B", batchNo: 2, lines: [], idealWipQty: 96, punchedQty: 90 },
    { kind: "WIP", challanNo: "26-27/5002", date: TODAY, jobName: "DAL MAKHNI", bomCode: "B", batchNo: 1, lines: [], idealWipQty: 96, punchedQty: 96 },
    { kind: "WIP", challanNo: "26-27/5003", date: "2026-12-06", jobName: "OLD", bomCode: "B", batchNo: 1, lines: [], idealWipQty: 10, punchedQty: 10 },
  ];
  const rows = core.reportRows(entries, TODAY);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.batchNo), [1, 2]); // sorted by job then batch
  assert.equal(rows[1].pendingQty, 6);
});

test("seed has the Dal Makhni 4-batch PMRs and a mix of active/expired lots", () => {
  const s = buildSeed(TODAY);
  const dm = s.pmrs.filter((p) => p.bomCode === "BOM000210");
  assert.equal(dm.length, 4);
  assert.deepEqual(dm.map((p) => p.batchNo), [1, 2, 3, 4]);
  const uradActive = core.activeBatches(s.batchCodes, "RM0012", TODAY).map((b) => b.batchCode);
  assert.ok(uradActive.includes("URAD-2411"));
  assert.ok(!uradActive.includes("URAD-2210")); // expired lot filtered out
});
