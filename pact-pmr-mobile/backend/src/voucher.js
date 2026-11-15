// Pure voucher-generation logic — no AWS, no I/O — so it can be unit-tested and
// reused by the Lambda and (conceptually) the app preview.
//
// Rules distilled from the recording + brief:
//  - Each selected product row -> 1 Job voucher, named "<BOM> <dd-mm-yyyy> <N>BATCH".
//  - Each Job expands into `batches` PMRs (Batch 1..N). Each PMR pulls that BOM's
//    Stage 1 + Stage 2 material lines (qty = per-batch qty from the BOM).
//  - If a product has secondaryPackaging=yes, its finished output feeds a secondary
//    (packaging) BOM that has Stage 1 only. That packaging BOM is auto-added as its
//    own Job, its batch count auto-calculated from the primary output, and its PMRs
//    get a synthetic input line = the primary's finished good.

function pad2(n) {
  return String(n).padStart(2, "0");
}

/** yyyy-mm-dd (or Date) -> dd-mm-yyyy */
function ddmmyyyy(iso) {
  const d = typeof iso === "string" ? new Date(iso + "T00:00:00") : iso;
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
}

/**
 * Given the user's selected rows, auto-insert the packaging rows for any row whose
 * BOM has secondaryPackaging and whose packaging BOM isn't already selected.
 * Returns a new array; original rows are preserved in order, each followed by its
 * auto-added packaging row.
 */
function expandSecondaryRows(rows, bomsByCode) {
  const present = new Set(rows.map((r) => r.bomCode));
  const out = [];
  for (const row of rows) {
    out.push(row);
    const bom = bomsByCode[row.bomCode];
    if (!bom || !bom.hasSecondaryPackaging || !bom.secondaryBomCode) continue;
    if (present.has(bom.secondaryBomCode)) continue; // user already added it manually

    const sec = bomsByCode[bom.secondaryBomCode];
    if (!sec) continue;

    const primaryOutputTotal = (row.batches || 1) * (bom.batchSize || 0);
    // Packaging runs batch-for-batch with the primary (pack what you produced).
    // NOTE: if PACT uses a different pack-batch sizing rule, change this one line.
    const secBatches = Math.max(1, Math.floor(row.batches || 1));

    out.push({
      bomCode: sec.bomCode,
      bomName: sec.name,
      category: sec.category,
      stage1Qty: primaryOutputTotal, // packaging consumes the primary's output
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

function batchLinesFor(bom, row) {
  const lines = [];
  for (const l of bom.stage1 || []) {
    lines.push({ materialCode: l.materialCode, materialName: l.materialName, qty: l.qtyPerBatch, uom: l.uom, stage: 1 });
  }
  // A packaging job (auto-added) takes the primary finished good as a Stage-1 input.
  if (row.autoFromSecondaryOf) {
    const parent = row.autoFromSecondaryOf;
    const perBatch = row.batches ? +(row.stage1Qty / row.batches).toFixed(3) : row.stage1Qty;
    lines.unshift({
      materialCode: parent,
      materialName: `${row.bomName.replace(/ \(PACK.*/i, "")} output`,
      qty: perBatch,
      uom: row.stage1Uom,
      stage: 1,
    });
  }
  for (const l of bom.stage2 || []) {
    lines.push({ materialCode: l.materialCode, materialName: l.materialName, qty: l.qtyPerBatch, uom: l.uom, stage: 2 });
  }
  return lines;
}

/**
 * buildVouchers(req, bomsByCode, deps) -> { jobs, pmrs }
 * deps.id() -> unique id, deps.now() -> ISO datetime.
 */
function buildVouchers(req, bomsByCode, deps) {
  const id = deps.id;
  const now = deps.now;
  const { groupId, productionDate, createdBy } = req;

  const rows = expandSecondaryRows(req.rows, bomsByCode);
  const jobs = [];
  const pmrs = [];
  const jobIdByBom = {};

  for (const row of rows) {
    const bom = bomsByCode[row.bomCode];
    const batches = Math.max(1, Math.floor(row.batches || 1));
    const jobId = id();
    jobIdByBom[row.bomCode] = jobId;

    jobs.push({
      id: jobId,
      groupId,
      productionDate,
      bomCode: row.bomCode,
      bomName: row.bomName,
      category: row.category,
      docName: `${row.bomName} ${ddmmyyyy(productionDate)} ${batches}BATCH`,
      stage1Qty: row.stage1Qty,
      stage1Uom: row.stage1Uom,
      stage2Qty: row.stage2Qty,
      stage2Uom: row.stage2Uom,
      bomSizeType: row.bomSizeType,
      batches,
      secondaryPackaging: !!row.secondaryPackaging,
      parentJobId: row.autoFromSecondaryOf ? jobIdByBom[row.autoFromSecondaryOf] : undefined,
      pactStatus: "not_posted",
      createdBy,
      createdAt: now(),
    });

    const lines = bom ? batchLinesFor(bom, row) : [];
    for (let b = 1; b <= batches; b++) {
      pmrs.push({
        id: id(),
        jobId,
        groupId,
        batchNo: b,
        bomCode: row.bomCode,
        bomName: row.bomName,
        lines,
        pactStatus: "not_posted",
        createdAt: now(),
      });
    }
  }

  return { jobs, pmrs };
}

module.exports = { buildVouchers, expandSecondaryRows, batchLinesFor, ddmmyyyy };
