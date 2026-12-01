# Local test server for the dashboard's public/pmr tool: serves public/ and answers the three API paths.
# /api/costing/bom is proxied (read-only) to the live dashboard; submit/status are FAKE so nothing reaches PACT.
import http.server, json, os, urllib.request
ROOT = r"C:\Users\Admin\Documents\GitHub\Sukhna-Foods-Operations-Dashboard\public"
SUBMITTED = []
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def _json(self, obj, code=200):
        b = json.dumps(obj).encode(); self.send_response(code); self.send_header("content-type", "application/json"); self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path.startswith("/api/costing/bom"):
            with urllib.request.urlopen("https://opsdashboard.sukhnafoods.com/api/costing/bom", timeout=60) as r: data = r.read()
            self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(data); return
        if self.path.startswith("/api/pmr-status"): return self._json({"ok": True, "items": SUBMITTED[::-1]})
        if self.path.startswith("/api/sync-config"): return self._json({"authEnforced": False})
        if self.path.startswith("/pmr/index.html"):          # local test only: point the page at the gate stub
            b = open(os.path.join(ROOT, "pmr", "index.html"), "rb").read().replace(b"/js/password-gate.js", b"/js/no-gate.js")
            self.send_response(200); self.send_header("content-type", "text/html; charset=utf-8"); self.send_header("cache-control", "no-store"); self.end_headers(); self.wfile.write(b); return
        if self.path.startswith("/js/no-gate.js"):   # local test only: skip the dashboard gate
            b = b"/* gate skipped on the local test server */"; self.send_response(200); self.send_header("content-type", "application/javascript"); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
    def do_POST(self):
        if self.path.startswith("/api/sync-costing"):     # real read-only BOM pull on the PACT worker (same as the hourly cron)
            rq = urllib.request.Request("https://opsdashboard.sukhnafoods.com" + self.path, data=b"", method="POST")
            with urllib.request.urlopen(rq, timeout=60) as r: data = r.read()
            self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(data); return
        if self.path.startswith("/api/pmr-inbox"):
            body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
            row = {"id": 9000 + len(SUBMITTED), "production_date": body["productionDate"], "group_name": "Production " + body["productionDate"], "status": "queued", "note": "", "created_at": "2026-11-23T16:00:00", "payload": {"jobs": body["jobs"], "pmrs": body["pmrs"]}, "result": None}
            SUBMITTED.append(row); return self._json({"ok": True, "id": row["id"], "status": "queued", "jobs": len(body["jobs"]), "pmrs": len(body["pmrs"])})
        self.send_response(404); self.end_headers()
http.server.ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("PORT", "3056"))), H).serve_forever()
