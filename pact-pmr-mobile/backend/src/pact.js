// PACT posting seam.
//
// PACT RevenU is a Windows desktop ERP (per the recording) with no public API, so
// posting is modeled as a queue + write-back:
//   1. simulatePost(): assigns PACT-style Job No / PMR No and marks records "posted".
//      This makes the whole flow testable end-to-end today.
//   2. A real bridge (desktop RPA, PACT import file, or a PACT API if one exists)
//      replaces simulatePost(): it drops/returns the real numbers via writeback().
//
// The CSV drop below gives a PACT import job something concrete to consume now.
const { PutObjectCommand, S3Client } = require("@aws-sdk/client-s3");
const db = require("./db");

const BUCKET = process.env.EXPORT_BUCKET;
const s3 = new S3Client({});

function jobNoFor(date, seq) {
  return `JOB/${date.replace(/-/g, "")}/${String(seq).padStart(3, "0")}`;
}
function pmrNoFor(date, seq) {
  return `PMR/${date.replace(/-/g, "")}/${String(seq).padStart(4, "0")}`;
}

function toCsv(group, jobs, pmrs) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = "jobNo,pmrNo,docName,bomCode,bomName,batchNo,materialCode,materialName,qty,uom,stage,productionDate";
  const jobById = Object.fromEntries(jobs.map((j) => [j.id, j]));
  const rows = [];
  for (const p of pmrs) {
    const j = jobById[p.jobId] || {};
    for (const l of p.lines) {
      rows.push([j.jobNo, p.pmrNo, j.docName, p.bomCode, p.bomName, p.batchNo, l.materialCode, l.materialName, l.qty, l.uom, l.stage, group.productionDate].map(esc).join(","));
    }
  }
  return [header, ...rows].join("\n");
}

/** Simulate posting a whole group to PACT: assign numbers, mark posted, drop a CSV. */
async function simulatePost(group, jobs, pmrs) {
  const date = group.productionDate;
  let jSeq = 0, pSeq = 0;

  for (const j of jobs) {
    if (j.pactStatus === "posted" && j.jobNo) continue;
    j.jobNo = jobNoFor(date, ++jSeq);
    j.pactStatus = "posted";
    await db.setPactNumber(db.JOBS, j.id, "jobNo", j.jobNo);
  }
  for (const p of pmrs) {
    if (p.pactStatus === "posted" && p.pmrNo) continue;
    p.pmrNo = pmrNoFor(date, ++pSeq);
    p.pactStatus = "posted";
    await db.setPactNumber(db.PMRS, p.id, "pmrNo", p.pmrNo);
  }

  // Give PACT's import job a file to pick up. (Skipped in tests.)
  if (process.env.PACT_SKIP_EXPORT) return { jobs, pmrs };
  try {
    const key = `pact/${date}/${group.id}.csv`;
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: toCsv(group, jobs, pmrs), ContentType: "text/csv" }));
  } catch (e) {
    console.error("export drop failed:", e.message);
  }

  return { jobs, pmrs };
}

/** Real bridge write-back of a single number. */
async function writeback({ jobId, jobNo, pmrId, pmrNo }) {
  if (jobId && jobNo) await db.setPactNumber(db.JOBS, jobId, "jobNo", jobNo);
  if (pmrId && pmrNo) await db.setPactNumber(db.PMRS, pmrId, "pmrNo", pmrNo);
  return { ok: true };
}

module.exports = { simulatePost, writeback };
