// Local mock backend for the Inventory → Stock Issue module.
//   node stock-server.js        ->  http://localhost:4100
//
// In-memory, no AWS / no PACT. Serves pending PMRs, active batch codes, WIP batches,
// accepts Stock Issue / WIP posts (assigns a challan no), and returns the date report.
// This is the clearly-marked seam: swap these handlers for the real PACT pending-PMR /
// batch feeds + the pmr-style box worker when wiring to live PACT.
const http = require("http");
const { buildSeed } = require("./src/stock-seed");
const { formatChallanNo } = require("./src/stock-core");

const PORT = process.env.STOCK_PORT || 4100;
const today = () => new Date().toISOString().slice(0, 10);

const store = buildSeed(today());
let challanSeq = 5000;

function send(res, code, obj) {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  });
  res.end(JSON.stringify(obj));
}

function postedKey(e) { return `${e.kind}:${e.bomCode}:${e.batchNo}`; }

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const q = Object.fromEntries(url.searchParams);
    try {
      if (req.method === "OPTIONS") return send(res, 204, {});

      // Pending PMRs — hide any whose ISSUE entry is already posted.
      if (path === "/stock/pmrs" && req.method === "GET") {
        const done = new Set(store.entries.filter((e) => e.kind === "ISSUE").map((e) => `${e.bomCode}:${e.batchNo}`));
        return send(res, 200, { items: store.pmrs.filter((p) => !done.has(`${p.bomCode}:${p.batchNo}`)) });
      }

      // Batch lots for a material (availableQty > 0) with receivedAt + expiry. The app
      // applies the FIFO / near-expiry rules from config, so this returns the raw lots.
      if (path === "/stock/batch-codes" && req.method === "GET") {
        const all = store.batchCodes.filter((b) => b.availableQty > 0);
        const items = q.material ? all.filter((b) => b.materialCode === q.material) : all;
        return send(res, 200, { items });
      }

      // Validation config. GET tells the operator their access + the live config.
      if (path === "/stock/config" && req.method === "GET") {
        const op = (q.operator || "").trim().toLowerCase();
        const isAdmin = store.admins.map((a) => a.toLowerCase()).includes(op);
        return send(res, 200, { config: store.config, isAdmin, admins: isAdmin ? store.admins : undefined });
      }
      // POST updates config — ONLY for a named admin (server-enforced, not just UI-hidden).
      if (path === "/stock/config" && req.method === "POST") {
        const b = body ? JSON.parse(body) : {};
        const op = (b.operator || "").trim().toLowerCase();
        if (!store.admins.map((a) => a.toLowerCase()).includes(op)) return send(res, 403, { error: "Not authorised to change validations." });
        const c = b.config || {};
        store.config = {
          masterOn: !!c.masterOn,
          enforceFifo: !!c.enforceFifo,
          blockNearExpiry: !!c.blockNearExpiry,
          nearExpiryDays: Math.max(0, Number(c.nearExpiryDays) || 0),
        };
        return send(res, 200, { ok: true, config: store.config });
      }

      // WIP batches — hide any already punched/posted.
      if (path === "/stock/wip-batches" && req.method === "GET") {
        const done = new Set(store.entries.filter((e) => e.kind === "WIP").map((e) => `${e.bomCode}:${e.batchNo}`));
        return send(res, 200, { items: store.wipBatches.filter((w) => !done.has(`${w.bomCode}:${w.batchNo}`)) });
      }

      // Post a Stock Issue (ISSUE) or WIP punch (WIP). Assigns a challan no.
      if (path === "/stock/post" && req.method === "POST") {
        const b = body ? JSON.parse(body) : {};
        if (!b.kind || !b.bomCode || !b.batchNo) return send(res, 400, { error: "kind, bomCode, batchNo required" });
        const challanNo = formatChallanNo(++challanSeq, b.date || today());
        const entry = {
          id: `${Date.now()}-${challanSeq}`,
          kind: b.kind,
          challanNo,
          date: b.date || today(),
          jobName: b.jobName || "",
          bomCode: b.bomCode,
          batchNo: b.batchNo,
          pmrNo: b.pmrNo,
          lines: b.lines || [],
          idealWipQty: b.idealWipQty,
          punchedQty: b.punchedQty,
          createdBy: b.createdBy || "unknown",
          createdAt: new Date().toISOString(),
        };
        // Idempotent-ish: one posted entry per kind+job+batch.
        store.entries = store.entries.filter((e) => postedKey(e) !== postedKey(entry));
        store.entries.push(entry);
        // Decrement available lot qty for issued batch codes.
        for (const l of entry.lines) {
          const lot = store.batchCodes.find((x) => x.batchCode === l.batchCode);
          if (lot) lot.availableQty = Math.max(0, +(lot.availableQty - l.qty).toFixed(3));
        }
        return send(res, 201, { ok: true, challanNo, entry });
      }

      // Date-wise report (raw entries; the app builds the table rows with stock-core).
      if (path === "/stock/report" && req.method === "GET") {
        const date = q.date || today();
        return send(res, 200, { date, items: store.entries.filter((e) => e.date === date) });
      }

      // Dates that have any posted entries (for the report's date picker).
      if (path === "/stock/report-dates" && req.method === "GET") {
        return send(res, 200, { items: [...new Set(store.entries.map((e) => e.date))].sort().reverse() });
      }

      return send(res, 404, { error: `No route for ${req.method} ${path}` });
    } catch (e) {
      send(res, 500, { error: String(e && e.message) });
    }
  });
});

server.listen(PORT, () => console.log(`Stock mock API on http://localhost:${PORT}  (in-memory, no PACT)`));
