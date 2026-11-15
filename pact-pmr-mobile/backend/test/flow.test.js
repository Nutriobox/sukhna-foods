// End-to-end routing test with an in-memory DynamoDB stand-in.
// Exercises the real index.handler: create group -> submit -> post to PACT -> submitted.
const { test } = require("node:test");
const assert = require("node:assert/strict");

process.env.GROUPS_TABLE = "G";
process.env.JOBS_TABLE = "J";
process.env.PMRS_TABLE = "P";
process.env.EXPORT_BUCKET = "test-bucket";
process.env.PACT_SKIP_EXPORT = "1"; // don't touch S3 in tests

// In-memory store, injected into the db module before index/pact require it at call time.
const db = require("../src/db");
const store = { G: {}, J: {}, P: {} };
db.put = async (t, item) => { store[t][item.id] = { ...item }; return item; };
db.get = async (t, id) => (store[t][id] ? { ...store[t][id] } : null);
db.byGroup = async (t, gid) => Object.values(store[t]).filter((x) => x.groupId === gid).map((x) => ({ ...x }));
db.scanAll = async (t) => Object.values(store[t]).map((x) => ({ ...x }));
db.findGroupByDate = async (d) => Object.values(store.G).find((g) => g.productionDate === d) || null;
db.setPactNumber = async (t, id, field, value) => { store[t][id][field] = value; store[t][id].pactStatus = "posted"; };

// Pin BOMs to the seed fixture so the test is deterministic (not the imported real data).
const bomsMod = require("../src/boms");
const seedBoms = require("../src/seed-boms.json");
const seedByCode = Object.fromEntries(seedBoms.map((b) => [b.bomCode, b]));
bomsMod.getBoms = async () => seedBoms;
bomsMod.getBomsByCode = async () => seedByCode;

const { handler } = require("../src/index");

function ev(method, path, body) {
  return { httpMethod: method, path, body: body ? JSON.stringify(body) : undefined };
}
async function call(method, path, body) {
  const r = await handler(ev(method, path, body));
  return { status: r.statusCode, body: JSON.parse(r.body) };
}

test("full flow: group -> submit (Aloo Sabji x4 + 65 Masala x2) -> post -> submitted", async (t) => {
  // 1. find-or-create group for the date
  const g1 = await call("POST", "/groups", { productionDate: "2026-11-15", createdBy: "tester" });
  assert.equal(g1.status, 200);
  assert.equal(g1.body.created, true);
  const groupId = g1.body.group.id;

  // idempotent: second call returns same group, created=false
  const g2 = await call("POST", "/groups", { productionDate: "2026-11-15" });
  assert.equal(g2.body.created, false);
  assert.equal(g2.body.group.id, groupId);

  // 2. boms autofetch works
  const boms = await call("GET", "/boms");
  assert.ok(boms.body.items.length >= 5);

  // 3. submit two products (Aloo Sabji has secondary packaging -> auto-adds packaging job)
  const rows = [
    { bomCode: "B000342", bomName: "ALOO SABJI (1 KG)", category: "Gravy", stage1Qty: 160, stage1Uom: "KG", stage2Qty: 0, stage2Uom: "KG", bomSizeType: "1 KG", batches: 4, secondaryPackaging: true, secondaryBomCode: "B000359" },
    { bomCode: "BOM000158", bomName: "65 Masala (1 Kg)", category: "Gravy", stage1Qty: 100, stage1Uom: "KG", stage2Qty: 0, stage2Uom: "KG", bomSizeType: "1 KG", batches: 2, secondaryPackaging: false },
  ];
  const sub = await call("POST", "/submit", { groupId, productionDate: "2026-11-15", createdBy: "tester", rows });
  assert.equal(sub.status, 201);
  // jobs: Aloo primary + auto packaging + 65 Masala = 3
  assert.equal(sub.body.jobs.length, 3);
  // pmrs: 4 (aloo) + 4 (packaging, batch-for-batch) + 2 (masala) = 10
  assert.equal(sub.body.pmrs.length, 10);

  // 4. post to PACT (simulated) -> numbers assigned
  const posted = await call("POST", "/pact/post", { groupId });
  assert.equal(posted.status, 200);
  assert.ok(posted.body.jobs.every((j) => j.jobNo && j.pactStatus === "posted"), "all jobs got a Job No");
  assert.ok(posted.body.pmrs.every((p) => p.pmrNo && p.pactStatus === "posted"), "all PMRs got a PMR No");
  assert.match(posted.body.jobs[0].jobNo, /^JOB\/20261115\/\d{3}$/);
  assert.match(posted.body.pmrs[0].pmrNo, /^PMR\/20261115\/\d{4}$/);

  // 5. submitted dashboard shows the group with numbers
  const dash = await call("GET", "/submitted");
  const entry = dash.body.items.find((x) => x.group.id === groupId);
  assert.ok(entry, "group appears in submitted dashboard");
  assert.equal(entry.group.status, "posted");
  assert.equal(entry.jobs.length, 3);
  assert.equal(entry.pmrs.length, 10);
  assert.ok(entry.jobs.every((j) => j.jobNo));

  // 6. real-bridge write-back overrides a number
  const wb = await call("POST", "/pact/writeback", { jobId: entry.jobs[0].id, jobNo: "JOB/REAL/001" });
  assert.equal(wb.body.ok, true);
  assert.equal(store.J[entry.jobs[0].id].jobNo, "JOB/REAL/001");
});

test("submit with no rows is rejected", async () => {
  const g = await call("POST", "/groups", { productionDate: "2026-12-01" });
  const r = await call("POST", "/submit", { groupId: g.body.group.id, productionDate: "2026-12-01", rows: [] });
  assert.equal(r.status, 400);
});

test("unknown route -> 404", async () => {
  const r = await call("GET", "/nope");
  assert.equal(r.status, 404);
});
