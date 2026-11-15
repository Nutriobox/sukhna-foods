// Local dev server — runs the SAME Lambda router (src/index.js) over an in-memory
// store, so you can run the whole app end-to-end WITHOUT deploying to AWS.
//   node local-server.js      ->  http://localhost:4000
const http = require("http");

process.env.GROUPS_TABLE = "G";
process.env.JOBS_TABLE = "J";
process.env.PMRS_TABLE = "P";
process.env.EXPORT_BUCKET = "local";
process.env.PACT_SKIP_EXPORT = "1"; // no S3 locally

// Inject an in-memory DB before the router uses it.
const db = require("./src/db");
const store = { G: {}, J: {}, P: {} };
db.put = async (t, item) => { store[t][item.id] = { ...item }; return item; };
db.get = async (t, id) => (store[t][id] ? { ...store[t][id] } : null);
db.byGroup = async (t, gid) => Object.values(store[t]).filter((x) => x.groupId === gid).map((x) => ({ ...x }));
db.scanAll = async (t) => Object.values(store[t]).map((x) => ({ ...x }));
db.findGroupByDate = async (d) => Object.values(store.G).find((g) => g.productionDate === d) || null;
db.setPactNumber = async (t, id, f, v) => { store[t][id][f] = v; store[t][id].pactStatus = "posted"; };

const { handler } = require("./src/index");
const PORT = process.env.PORT || 4000;

http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    const url = new URL(req.url, "http://localhost");
    const event = { httpMethod: req.method, path: url.pathname, queryStringParameters: Object.fromEntries(url.searchParams), body: body || undefined };
    const out = await handler(event);
    res.writeHead(out.statusCode, { ...out.headers, "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" });
    res.end(out.body);
  });
}).listen(PORT, () => console.log(`Local API on http://localhost:${PORT}  (in-memory, no AWS)`));
