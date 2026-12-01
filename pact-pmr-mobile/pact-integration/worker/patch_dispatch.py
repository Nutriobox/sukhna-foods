# patch_dispatch.py -- one-time patch of C:/pact/dispatch_watcher.py on the box so it
# (1) refuses to run twice and (2) waits for the PMR robot before driving PACT.
# Backs the file up first; safe to run again (skips if already patched).
import os, shutil, sys, time

P = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dispatch_watcher.py")
s = open(P, encoding="utf-8").read()
if "pact_lock" in s:
    print("already patched"); sys.exit(0)

A1 = '    status, voucher, note = run_agent(local_txt, nlines, job["id"])'
B1 = ('    import pact_lock\n'
      '    with pact_lock.pact_ui(log, "dispatch " + order):\n'
      '        status, voucher, note = run_agent(local_txt, nlines, job["id"])')
A2 = '    args = ap.parse_args()'
B2 = ('    args = ap.parse_args()\n'
      '    import pact_lock\n'
      '    if not pact_lock.single_instance("dispatch"):\n'
      '        log("another dispatch_watcher is already running -> this copy exits"); return')
miss = [n for n, a in (("run_agent call", A1), ("parse_args", A2)) if s.count(a) != 1]
if miss:
    print("NOT patched - anchor not found exactly once:", miss); sys.exit(1)
bak = P + ".bak-" + time.strftime("%Y%m%d-%H%M%S")
shutil.copy2(P, bak)
s = s.replace(A1, B1).replace(A2, B2)
compile(s, P, "exec")
open(P, "w", encoding="utf-8").write(s)
print("patched OK; backup:", bak)
