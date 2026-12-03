#!/usr/bin/env python3
# stock_issue_watcher.py -- drains stock_issue_jobs and posts Stock Issue Vouchers into PACT.
# Standard-library only (urllib). Sibling of pmr_watcher.py; same shape, different table.
#
# WHY A SEPARATE TABLE: pmr_watcher.py drains production_jobs and would treat a stock
# issue there as a PMR. The app posts challans to /api/stock-issue-inbox -> stock_issue_jobs.
#
# SAFETY: dormant until C:\pact\ARM_STOCK_ISSUE exists. While that file is absent this
# never touches PACT, so it can run alongside the PMR and dispatch watchers.
# pact_lock keeps exactly one robot inside the PACT UI at a time.
#
# Flow per queued row:
#   claim (queued -> processing) -> write payload to stock_issue_request.json ->
#   run stock_issue_agent.py -> read stock_issue_result.json -> write result + status back.

import os, sys, json, time, datetime, subprocess, urllib.request, urllib.error
import pact_lock   # one robot in PACT at a time; one copy of each watcher

HERE         = os.path.dirname(os.path.abspath(__file__))
ARM_FILE     = os.path.join(HERE, "ARM_STOCK_ISSUE")
REQ_FILE     = os.path.join(HERE, "stock_issue_request.json")
RESULT_FILE  = os.path.join(HERE, "stock_issue_result.json")
PROGRESS_FILE= os.path.join(HERE, "stock_issue_progress.json")
AGENT        = os.path.join(HERE, "stock_issue_agent.py")
TABLE        = "stock_issue_jobs"
POLL_SEC     = int(os.environ.get("SI_POLL_SEC", "6"))
MAX_ATTEMPTS = 3

def load_env():
    # own env file if present, else reuse the PMR / dispatch one (same Supabase project)
    for name in ("stock_issue.env", "pmr.env", "dispatch.env"):
        path = os.path.join(HERE, name)
        if os.path.exists(path):
            for line in open(path, encoding="utf-8"):
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip())
            break
    return os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SERVICE_KEY"]

def now(): return datetime.datetime.now().isoformat(timespec="seconds")
def log(*a): print(now(), *a, flush=True)
def armed(): return os.path.exists(ARM_FILE)

SB_URL, SB_KEY = load_env()

def sb(method, path, body=None, prefer=None):
    url = f"{SB_URL}/rest/v1/{path}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("apikey", SB_KEY)
    req.add_header("Authorization", "Bearer " + SB_KEY)
    req.add_header("Content-Type", "application/json")
    if prefer: req.add_header("Prefer", prefer)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            txt = r.read().decode()
            return json.loads(txt) if txt else None
    except urllib.error.HTTPError as e:
        log("supabase error", e.code, e.read().decode()[:300]); return None

def claim_next():
    rows = sb("GET", f"{TABLE}?status=eq.queued&order=created_at.asc&limit=1&select=*")
    if not rows:
        return None
    row = rows[0]
    # optimistic claim: only succeeds if the row is still queued (another copy may have taken it)
    claimed = sb("PATCH", f"{TABLE}?id=eq.{row['id']}&status=eq.queued",
                 {"status": "processing", "attempts": (row.get("attempts") or 0) + 1,
                  "updated_at": now()},
                 prefer="return=representation")
    return claimed[0] if claimed else None

def set_job(job_id, status, result=None, note=""):
    body = {"status": status, "note": (note or "")[:1000], "updated_at": now()}
    if result is not None:
        body["result"] = result
    sb("PATCH", f"{TABLE}?id=eq.{job_id}", body)

def read_result():
    try:
        return json.load(open(RESULT_FILE, encoding="utf-8"))
    except Exception:
        return None

def run_agent(job_id=None):
    for f in (RESULT_FILE, PROGRESS_FILE):
        if os.path.exists(f):
            os.remove(f)
    # The agent drives PACT from stock_issue_request.json and writes stock_issue_result.json.
    # While it runs, copy its progress file into the row's note as "progress:<pct>|<step>".
    proc = subprocess.Popen([sys.executable, AGENT, REQ_FILE], cwd=HERE)
    # Same rule as the PMR watcher: never kill a run that is still making progress (a kill during
    # a Save can leave a half-made voucher). Only stop a run that has been stuck for STALL_MIN.
    STALL_MIN = int(os.environ.get("SI_STALL_MIN", "20"))
    start, last, last_change = time.time(), None, time.time()
    while proc.poll() is None:
        if time.time() - last_change > STALL_MIN * 60 or time.time() - start > 4 * 60 * 60:
            log("agent made no progress for %d min - stopping it (saved vouchers stay in the ledger)" % STALL_MIN)
            proc.kill(); break
        try:
            pr = json.load(open(PROGRESS_FILE, encoding="utf-8"))
            note = "progress:%d|%s" % (int(pr.get("pct", 0)), str(pr.get("label", ""))[:120])
            if note != last:
                last_change = time.time()
                if job_id is not None: sb("PATCH", f"{TABLE}?id=eq.{job_id}", {"note": note})
                last = note
        except Exception:
            pass
        time.sleep(5)

def process_one():
    row = claim_next()
    if not row:
        return False
    jid = row["id"]
    log(f"claimed {TABLE} #{jid} (PMR {row.get('pmr_no')}, {row.get('item_group')})")
    try:
        payload = dict(row.get("payload") or {})
        # the agent needs the header fields too; they live in columns, not in payload
        payload["issueDate"] = row.get("issue_date")
        payload["pmrNo"]     = row.get("pmr_no")
        payload["jobName"]   = row.get("job_name")
        payload["bomName"]   = row.get("bom_name")
        payload["itemGroup"] = row.get("item_group")
        payload["dedupeKey"] = row.get("dedupe_key") or f"{row.get('pmr_no')}#{row.get('issue_date')}"
        json.dump(payload, open(REQ_FILE, "w", encoding="utf-8"))
        set_job(jid, "processing", note="progress:0|starting")

        def lock_log(msg):
            log(msg)
            if "waiting its turn" in msg:
                sb("PATCH", f"{TABLE}?id=eq.{jid}", {"note": "progress:0|waiting - PACT busy with another robot"})
        with pact_lock.pact_ui(lock_log, "StockIssue #%s" % jid):
            run_agent(jid)

        res = read_result()
        if not res:
            raise RuntimeError("agent produced no result")
        status = res.get("status", "error")
        if status == "retry":
            # PACT desktop locked / disconnected: not a real failure. Re-queue without burning an
            # attempt (the agent's ledger keeps an already-saved voucher from being made twice).
            sb("PATCH", f"{TABLE}?id=eq.{jid}",
               {"status": "queued", "attempts": max(0, (row.get("attempts") or 1) - 1),
                "note": res.get("note", "waiting for PACT desktop"), "updated_at": now()})
            log(f"#{jid} -> retry later (desktop locked)"); time.sleep(60)
            return True
        final = "posted" if status == "ok" else "error"
        set_job(jid, final, result=res, note=res.get("note", ""))
        log(f"#{jid} -> {final} ({res.get('voucherNo')})")
    except Exception as e:
        attempts = (row.get("attempts") or 0)
        final = "error" if attempts >= MAX_ATTEMPTS else "queued"   # re-queue until MAX
        set_job(jid, final, note=f"{type(e).__name__}: {e}")
        log(f"#{jid} failed ({attempts}) -> {final}: {e}")
    return True

def main():
    try:                                               # connecting to the box sends Ctrl+C to these
        import signal; signal.signal(signal.SIGINT, signal.SIG_IGN)   # windows and would kill a run mid-way
    except Exception: pass
    if not pact_lock.single_instance("stockissue"):
        log("another stock_issue_watcher is already running -> this copy exits"); return
    log("stock_issue_watcher up. armed:", armed())
    while True:
        try:
            if armed():
                if process_one():
                    continue
        except Exception as e:
            log("loop error:", e)
        time.sleep(POLL_SEC)

if __name__ == "__main__":
    main()
