# requeue_last.py -- put the most recent 'partial' / 'error' production submission back in the queue so the
# watcher runs it again. Safe: the agent's ledger (pmr_ledger.json) skips every Job / PMR already created.
#   python C:/pact/requeue_last.py          -> show the last 5 submissions, change nothing
#   python C:/pact/requeue_last.py go       -> re-queue the newest partial/error/processing one (only when no robot is running)
#   python C:/pact/requeue_last.py go 14 15 -> re-queue those submission ids (if partial/error/processing)
import os, sys, json, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
for fn in ("pmr.env", "dispatch.env"):
    p = os.path.join(HERE, fn)
    if os.path.exists(p):
        for line in open(p, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1); os.environ.setdefault(k.strip(), v.strip())
        break
URL, KEY = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SERVICE_KEY"]

def sb(method, path, body=None):
    req = urllib.request.Request(URL + "/rest/v1/" + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None)
    for k, v in (("apikey", KEY), ("Authorization", "Bearer " + KEY), ("Content-Type", "application/json"),
                 ("Prefer", "return=representation")):
        req.add_header(k, v)
    with urllib.request.urlopen(req, timeout=30) as r:
        t = r.read().decode(); return json.loads(t) if t else None

rows = sb("GET", "production_jobs?order=created_at.desc&limit=5&select=id,status,group_name,attempts,note,created_at")
for r in rows:
    print(r["id"], r["status"], r.get("group_name"), "| attempts", r.get("attempts"), "|", (r.get("note") or "")[:90])
if len(sys.argv) > 1 and sys.argv[1] == "go":
    ids = sys.argv[2:]
    if ids:
        # Only the ids named on the command line, and only if they did not finish.
        tgts = []
        for i in ids:
            got = sb("GET", "production_jobs?id=eq.%s&select=id,status,group_name" % int(i))
            if got and got[0]["status"] in ("partial", "error", "processing"): tgts.append(got[0])
            else: print("submission", i, "is", (got[0]["status"] if got else "missing"), "-> not re-queued")
    else:
        # Only ever the NEWEST submission -- never reach back and re-run an older one by accident.
        tgts = [rows[0]] if rows and rows[0]["status"] in ("partial", "error", "processing") else []
        if not tgts:
            print("newest submission is '%s' -> nothing re-queued" % (rows[0]["status"] if rows else "none"))
    for tgt in tgts:
        sb("PATCH", "production_jobs?id=eq.%s" % tgt["id"], {"status": "queued", "attempts": 0, "note": "re-queued on the box"})
        print("re-queued", tgt["id"], tgt.get("group_name"))
