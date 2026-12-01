#!/usr/bin/env python3
# pmr_watcher.py  -- drains production_jobs and posts Job + batch PMR vouchers into PACT.
# Standard-library only (urllib), same pattern as dispatch_watcher.py.
#
# SAFETY: dormant until C:\pact\ARM_PMR exists. While absent it never touches PACT,
# so it can run alongside everything else. Exactly one poster at a time.
#
# Flow per queued row:
#   claim (queued -> processing) -> write payload to pmr_request.json ->
#   run pmr_agent.py -> read pmr_result.json -> write result + status back.

import os, sys, json, time, datetime, subprocess, urllib.request, urllib.error
import pact_lock   # one robot in PACT at a time; one copy of each watcher

HERE        = os.path.dirname(os.path.abspath(__file__))
ENV_FILE    = os.path.join(HERE, "pmr.env")          # falls back to dispatch.env
ARM_FILE    = os.path.join(HERE, "ARM_PMR")
REQ_FILE    = os.path.join(HERE, "pmr_request.json")
RESULT_FILE = os.path.join(HERE, "pmr_result.json")
AGENT       = os.path.join(HERE, "pmr_agent.py")
POLL_SEC    = int(os.environ.get("PMR_POLL_SEC", "6"))
MAX_ATTEMPTS = 3

def load_env():
    path = ENV_FILE if os.path.exists(ENV_FILE) else os.path.join(HERE, "dispatch.env")
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())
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
    rows = sb("GET", "production_jobs?status=eq.queued&order=created_at.asc&limit=1&select=*")
    if not rows:
        return None
    row = rows[0]
    # optimistic claim: only succeeds if still queued
    claimed = sb("PATCH", f"production_jobs?id=eq.{row['id']}&status=eq.queued",
                 {"status": "processing", "attempts": (row.get("attempts") or 0) + 1},
                 prefer="return=representation")
    return claimed[0] if claimed else None

def set_job(job_id, status, result=None, note=""):
    body = {"status": status, "note": note[:1000]}
    if result is not None:
        body["result"] = result
    sb("PATCH", f"production_jobs?id=eq.{job_id}", body)

def read_result():
    try:
        return json.load(open(RESULT_FILE, encoding="utf-8"))
    except Exception:
        return None

PROGRESS_FILE = os.path.join(HERE, "pmr_progress.json")

def run_agent(job_id=None):
    for f in (RESULT_FILE, PROGRESS_FILE):
        if os.path.exists(f):
            os.remove(f)
    # The agent drives PACT from pmr_request.json and writes pmr_result.json. While it runs, copy its
    # pmr_progress.json into production_jobs.note as "progress:<pct>|<step>" so the app can show a %.
    proc = subprocess.Popen([sys.executable, AGENT, REQ_FILE], cwd=HERE)
    # CONFIRMED 2026-11-23 (a 10-product submission): a flat 60-minute limit killed a run that was still working, so it
    # was re-queued and started again "from 0%" (and a kill during a Save can leave a job half-made). Big submissions
    # legitimately take longer. Only stop a run that has made NO progress for STALL_MIN minutes (or after 8 hours).
    STALL_MIN = int(os.environ.get("PMR_STALL_MIN", "25"))
    start, last, last_change = time.time(), None, time.time()
    while proc.poll() is None:
        if time.time() - last_change > STALL_MIN * 60 or time.time() - start > 8 * 60 * 60:
            log("agent made no progress for %d min - stopping it (finished items are kept in the ledger)" % STALL_MIN)
            proc.kill(); break
        try:
            pr = json.load(open(PROGRESS_FILE, encoding="utf-8"))
            note = "progress:%d|%s" % (int(pr.get("pct", 0)), str(pr.get("label", ""))[:120])
            if note != last:
                last_change = time.time()
                if job_id is not None: sb("PATCH", f"production_jobs?id=eq.{job_id}", {"note": note})
                last = note
        except Exception:
            pass
        time.sleep(5)

def process_one():
    row = claim_next()
    if not row:
        return False
    jid = row["id"]
    log(f"claimed production_jobs #{jid} ({row.get('group_name')})")
    try:
        json.dump(row["payload"], open(REQ_FILE, "w", encoding="utf-8"))
        set_job(jid, "processing", note="progress:0|starting")
        def lock_log(msg):
            log(msg)
            if "waiting its turn" in msg:
                sb("PATCH", f"production_jobs?id=eq.{jid}", {"note": "progress:0|waiting - PACT busy with an outlet dispatch"})
        with pact_lock.pact_ui(lock_log, "PMR #%s" % jid):
            run_agent(jid)
        res = read_result()
        if not res:
            raise RuntimeError("agent produced no result")
        status = res.get("status", "error")
        if status == "retry":
            # PACT desktop locked/disconnected: not a real failure. Put it back without using up an attempt
            # and wait a minute before trying again (the agent's ledger keeps finished items from repeating).
            sb("PATCH", f"production_jobs?id=eq.{jid}", {"status": "queued", "attempts": max(0, (row.get("attempts") or 1) - 1),
                                                         "note": res.get("note", "waiting for PACT desktop")})
            log(f"#{jid} -> retry later (desktop locked)"); time.sleep(60)
            return True
        # posted (all), partial (some), or error
        final = "posted" if status == "ok" else ("partial" if status == "partial" else "error")
        set_job(jid, final, result=res, note=res.get("note", ""))
        log(f"#{jid} -> {final}")
    except Exception as e:
        attempts = (row.get("attempts") or 0)
        final = "error" if attempts >= MAX_ATTEMPTS else "queued"   # requeue until MAX
        set_job(jid, final, note=f"{type(e).__name__}: {e}")
        log(f"#{jid} failed ({attempts}) -> {final}: {e}")
    return True

def main():
    try:                                              # CONFIRMED 2026-11-23: Ctrl+C reached this window whenever someone
        import signal; signal.signal(signal.SIGINT, signal.SIG_IGN)   # connected to the box and stopped the robot
    except Exception: pass
    if not pact_lock.single_instance("pmr"):
        log("another pmr_watcher is already running -> this copy exits"); return
    log("pmr_watcher up. armed:", armed())
    while True:
        try:
            if armed():
                worked = process_one()
                if worked:
                    continue
            else:
                pass  # dormant
        except Exception as e:
            log("loop error:", e)
        time.sleep(POLL_SEC)

if __name__ == "__main__":
    main()
