# si_inspect_stock_issue.py -- the UI-dump tool used to map PACT's "Issued to Production"
# screen (PRODUCTION ribbon -> Issued to Production). Copy to C:\pact\ and run it from a
# scheduled task in the INTERACTIVE session (SSM/Session Manager runs as SYSTEM in session 0,
# where pywinauto cannot see the desktop):
#
#   $p = New-ScheduledTaskPrincipal -UserId Administrator -LogonType Interactive -RunLevel Highest
#   $a = New-ScheduledTaskAction -Execute cmd.exe -WorkingDirectory C:\pact `
#        -Argument '/c ""C:\Program Files\Python312\python.exe" C:\pact\si_inspect_stock_issue.py "Dry Store" > C:\pact\logs\si_form.log 2>&1"'
#   Register-ScheduledTask -TaskName PACT-SI-Form -Action $a -Principal $p -Force
#   Start-ScheduledTask PACT-SI-Form     # then read C:\pact\logs\si_form.txt
#
# With no argument it stops at the location dialog and dumps it. It takes the PACT_UI_BUSY
# mutex, so the dispatch/PMR robots wait rather than collide, and it NEVER saves or posts.
import sys, os, time, ctypes
from ctypes import wintypes
sys.path.insert(0, r"C:\pact")
import pact_lock
from pywinauto import Desktop
from pywinauto.keyboard import send_keys

OUT = r"C:\pact\logs\si_form.txt"
u = ctypes.windll.user32
LOC = sys.argv[1] if len(sys.argv) > 1 else ""

def find():
    hits = []
    P = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, _):
        n = u.GetWindowTextLengthW(h)
        b = ctypes.create_unicode_buffer(n + 1); u.GetWindowTextW(h, b, n + 1)
        if "RevenU" in b.value and "GDI+" not in b.value: hits.append(int(h))
        return True
    u.EnumWindows(P(cb), 0)
    if not hits: raise RuntimeError("no PACT window")
    h = hits[0]
    u.ShowWindow(h, 9); time.sleep(0.5)
    u.SetWindowPos(h, 0, 0, 0, 1366, 728, 0x0004 | 0x0040); time.sleep(0.8)
    r = wintypes.RECT(); u.GetWindowRect(h, ctypes.byref(r))
    print("window %dx%d" % (r.right - r.left, r.bottom - r.top))
    return h

def dump(w, f, tag):
    r = w.rectangle()
    f.write("---- %s (win %dx%d) ----\n" % (tag, r.width(), r.height()))
    n = 0
    for d in w.descendants():
        try:
            e = d.element_info; q = d.rectangle()
            if q.width() <= 0 or q.height() <= 0: continue
            f.write("%-14s aid=%-22s fx=%.4f fy=%.4f rect=%d,%d,%d,%d name=%s\n" % (
                e.control_type, (e.automation_id or "")[:22],
                ((q.left + q.right) / 2.0 - r.left) / max(1, r.width()),
                ((q.top + q.bottom) / 2.0 - r.top) / max(1, r.height()),
                q.left, q.top, q.right, q.bottom, (e.name or "")[:70]))
            n += 1
        except Exception: pass
    f.write("---- %s: %d ----\n" % (tag, n)); f.flush()

def named(w, nm):
    r = w.rectangle(); out = []
    for key in ("title", "name"):
        try: c = w.descendants(**{key: nm}); break
        except TypeError: c = []
    for d in c:
        try:
            q = d.rectangle()
            if q.width() > 0 and r.left <= q.left <= r.right and r.top <= q.top <= r.bottom: out.append(d)
        except Exception: pass
    return out

def aid(w, a, box=None):
    out = []
    for d in w.descendants():
        try:
            if (d.element_info.automation_id or "") != a: continue
            q = d.rectangle()
            if q.width() <= 0: continue
            if box is not None and not (box.left <= q.left <= box.right and box.top <= q.top <= box.bottom):
                continue
            out.append(d)
        except Exception: pass
    return out

def main():
    with pact_lock.pact_ui(print, "si_form"):
        try: pact_lock._ensure_screen_size(print)
        except Exception as e: print("screen size:", e)
        h = find()
        D = lambda: Desktop(backend="uia").window(handle=h)
        w = D()
        with open(OUT, "w", encoding="utf-8") as f:
            if not aid(w, "DailogWindow"):
                t = named(w, "PRODUCTION")
                if not t: raise RuntimeError("PRODUCTION tab not found")
                max(t, key=lambda x: x.rectangle().top).click_input(); time.sleep(1.5)
                w = D()
                b = named(w, "Issued to Production")
                if not b: raise RuntimeError("Issued to Production not found")
                b[0].click_input(); time.sleep(3.0)
                w = D()
            dlg = aid(w, "DailogWindow")
            if not dlg: raise RuntimeError("location dialog did not appear")
            box = dlg[0].rectangle()
            print("dialog at", box)
            dump(w, f, "dialog")
            if not LOC:
                print("no location given -> dialog dumped only"); return
            c = aid(w, "0", box)
            if not c: raise RuntimeError("location combo (aid 0) not in dialog")
            c[0].click_input(); time.sleep(0.6)
            send_keys("^a{BACKSPACE}"); time.sleep(0.2)
            send_keys(LOC, with_spaces=True); time.sleep(2.0)
            w = D(); dump(w, f, "location-typed")
            send_keys("{ENTER}"); time.sleep(1.0)
            w = D()
            ok = aid(w, "MaximiseBtn5", box)
            if not ok: raise RuntimeError("Ok button not in dialog")
            ok[0].click_input(); time.sleep(4.0)
            w = D()
            if aid(w, "DailogWindow"):
                dump(w, f, "dialog-still-open"); print("dialog did not close"); return
            dump(w, f, "voucher-form")
            print("voucher form dumped")
    print("done ->", OUT)

main()
