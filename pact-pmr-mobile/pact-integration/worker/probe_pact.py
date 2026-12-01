# probe_pact.py -- one line about PACT's state, written to C:\pact\logs\pact_probe.txt.
# Run inside the Administrator desktop session by the task PACT-Probe (restart_pact.ps1 uses it after a restart).
# "SIGNED IN" = PACT's main window shows its PRODUCTION ribbon tab; otherwise the window titles it found.
import os
from pywinauto import Desktop

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs", "pact_probe.txt")
try:
    import psutil
    pids = {p.pid for p in psutil.process_iter(["name"]) if (p.info["name"] or "").lower() == "pact.view.exe"}
except Exception:
    pids = None
titles, signed = [], False
for w in Desktop(backend="uia").windows():
    try:
        if pids is not None and w.element_info.process_id not in pids: continue
        t = w.window_text()
        if pids is None and "pact" not in (t or "").lower(): continue
        titles.append(t)
        for d in w.descendants():                         # a freshly started PACT is small: a full look is quick
            if (d.element_info.name or "").strip() == "PRODUCTION":
                signed = True; break
    except Exception:
        pass
line = ("SIGNED IN" if signed else "NOT SIGNED IN - someone must sign in to PACT") + " | windows: " + " ; ".join(titles)[:300]
open(out, "w", encoding="utf-8").write(line + "\n")
print(line)
