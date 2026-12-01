// Pure logic for the Stock Issue / WIP module (CommonJS mirror of app/src/stock-core.ts).
// Keep the two in sync — same as the existing voucher.ts / voucher.js pair.

const EXPIRY_MARGIN_DAYS = 1;

function addDays(iso, d) {
  // UTC math so the result never shifts a day under a non-UTC machine timezone (e.g. IST).
  const dt = new Date(iso + "T00:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + d);
  return dt.toISOString().slice(0, 10);
}

// "Active Batch code, Expiry − 1 day": usable only while (expiry − margin) is today or later.
function isActiveBatch(batch, todayIso, margin = EXPIRY_MARGIN_DAYS) {
  if (!batch.expiry) return true;
  return batch.expiry >= addDays(todayIso, margin);
}

function activeBatches(batches, materialCode, todayIso, margin = EXPIRY_MARGIN_DAYS) {
  return batches
    .filter((b) => b.materialCode === materialCode && b.availableQty > 0 && isActiveBatch(b, todayIso, margin))
    .sort((a, b) => (a.expiry || "9999").localeCompare(b.expiry || "9999"));
}

function scannedFor(scans, materialCode) {
  return scans.filter((s) => s.materialCode === materialCode).reduce((n, s) => n + s.qty, 0);
}

function lastScanFor(scans, materialCode) {
  let t = 0;
  for (const s of scans) if (s.materialCode === materialCode && s.at > t) t = s.at;
  return t;
}

function issueLineViews(items, scans) {
  return items.map((it) => {
    const scannedQty = +(it.issuedQty + scannedFor(scans, it.materialCode)).toFixed(3);
    return {
      materialCode: it.materialCode,
      materialName: it.materialName,
      uom: it.uom,
      pmrQty: it.pmrQty,
      scannedQty,
      pendingQty: +(it.pmrQty - scannedQty).toFixed(3),
      lastScanAt: lastScanFor(scans, it.materialCode),
    };
  });
}

function reorderIssueLines(views) {
  return [...views].sort((a, b) => {
    const aDone = a.pendingQty <= 0 ? 1 : 0;
    const bDone = b.pendingQty <= 0 ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    if (a.lastScanAt !== b.lastScanAt) return b.lastScanAt - a.lastScanAt;
    return a.materialName.localeCompare(b.materialName);
  });
}

function canPostIssue(views) {
  return views.length > 0 && views.every((v) => v.pendingQty <= 0);
}

function wipVariance(idealWipQty, punchedQty) {
  return +(punchedQty - idealWipQty).toFixed(3);
}

function wipLineView(b) {
  return {
    jobName: b.jobName,
    batchNo: b.batchNo,
    batchCode: b.batchCode,
    idealWipQty: b.idealWipQty,
    punchedQty: b.punchedQty,
    variance: wipVariance(b.idealWipQty, b.punchedQty),
    uom: b.uom,
  };
}

function reportRows(entries, date) {
  return entries
    .filter((e) => e.date === date)
    .sort((a, b) => a.jobName.localeCompare(b.jobName) || a.batchNo - b.batchNo)
    .map((e) => {
      const ideal = e.idealWipQty != null ? e.idealWipQty : 0;
      const punched = e.punchedQty != null ? e.punchedQty : (e.kind === "ISSUE" ? e.lines.reduce((n, l) => n + l.qty, 0) : 0);
      return {
        jobName: e.jobName,
        batchNo: e.batchNo,
        idealWipQty: ideal,
        punchedQty: punched,
        pendingQty: +(ideal - punched).toFixed(3),
        challanNo: e.challanNo,
        kind: e.kind,
      };
    });
}

// ---- Validation (admin-controlled FIFO + near-expiry) ----

const DEFAULT_CONFIG = {
  masterOn: true,
  enforceFifo: true,
  blockNearExpiry: true,
  nearExpiryDays: EXPIRY_MARGIN_DAYS,
};

function effectiveRules(cfg) {
  return {
    fifo: cfg.masterOn && cfg.enforceFifo,
    nearExpiry: cfg.masterOn && cfg.blockNearExpiry,
    days: Math.max(0, cfg.nearExpiryDays),
  };
}

function isNearExpiry(batch, todayIso, days) {
  if (!batch.expiry) return false;
  return batch.expiry < addDays(todayIso, days);
}

function remainingQty(batch, scans) {
  const used = scans.filter((s) => s.batchCode === batch.batchCode).reduce((n, s) => n + s.qty, 0);
  return +(batch.availableQty - used).toFixed(3);
}

function issuableBatches(all, materialCode, todayIso, cfg) {
  const eff = effectiveRules(cfg);
  let list = all.filter((b) => b.materialCode === materialCode && b.availableQty > 0);
  if (eff.nearExpiry) list = list.filter((b) => !isNearExpiry(b, todayIso, eff.days));
  return list.sort((a, b) =>
    eff.fifo
      ? (a.receivedAt || "").localeCompare(b.receivedAt || "") || (a.expiry || "9999").localeCompare(b.expiry || "9999")
      : (a.expiry || "9999").localeCompare(b.expiry || "9999") || (a.receivedAt || "").localeCompare(b.receivedAt || ""));
}

function nextAllowedBatch(all, materialCode, todayIso, cfg, scans) {
  if (!effectiveRules(cfg).fifo) return null;
  for (const b of issuableBatches(all, materialCode, todayIso, cfg)) {
    if (remainingQty(b, scans) > 0) return b.batchCode;
  }
  return null;
}

function validateIssueScan(batch, ctx) {
  const eff = effectiveRules(ctx.cfg);
  if (eff.nearExpiry && isNearExpiry(batch, ctx.todayIso, eff.days))
    return { ok: false, reason: `${batch.batchCode} expires ${batch.expiry} — within the ${eff.days}-day limit, so it can't be issued.` };
  if (eff.fifo) {
    const allowed = nextAllowedBatch(ctx.all, ctx.materialCode, ctx.todayIso, ctx.cfg, ctx.scans);
    if (allowed && batch.batchCode !== allowed)
      return { ok: false, reason: `FIFO: issue ${allowed} first (received earlier).` };
  }
  return { ok: true };
}

function formatChallanNo(seq, todayIso = new Date().toISOString().slice(0, 10)) {
  const y = Number(todayIso.slice(0, 4));
  const m = Number(todayIso.slice(5, 7));
  const startYear = m >= 4 ? y : y - 1;
  const fy = `${String(startYear % 100).padStart(2, "0")}-${String((startYear + 1) % 100).padStart(2, "0")}`;
  return `${fy}/${String(seq).padStart(4, "0")}`;
}

module.exports = {
  EXPIRY_MARGIN_DAYS, addDays, isActiveBatch, activeBatches, scannedFor,
  issueLineViews, reorderIssueLines, canPostIssue, wipVariance, wipLineView, reportRows, formatChallanNo,
  DEFAULT_CONFIG, effectiveRules, isNearExpiry, issuableBatches, nextAllowedBatch, validateIssueScan,
};
