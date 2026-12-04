# si_prompt_probe.py -- why does PACT keep asking "Do you want Load Document?" on the open Stock
# Issue Voucher draft? Answers the prompt with No (mouse) or Esc, NEVER Yes / Enter, logs where
# the keyboard focus sits after each step, and clicks only the Narration box. Never saves.
import sys, time, ctypes, subprocess
from ctypes import wintypes
sys.path.insert(0, r"C:\pact")
import pact_lock
from pywinauto import Desktop, mouse
from pywinauto.keyboard import send_keys
from pywinauto.uia_defines import IUIA
from pywinauto.uia_element_info import UIAElementInfo

u = ctypes.windll.user32
f = open(r"C:\pact\logs\si_prompt_probe.txt", "w", encoding="utf-8")
def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); f.write(s + "\n"); f.flush()

def find():
    hits = []
    P = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, _):
        n = u.GetWindowTextLengthW(h)
        b = ctypes.create_unicode_buffer(n + 1); u.GetWindowTextW(h, b, n + 1)
        if "RevenU" in b.value and "GDI+" not in b.value and u.IsWindowVisible(h):
            hits.append((int(h), b.value))
        return True
    u.EnumWindows(P(cb), 0)
    hits.sort(key=lambda x: (0 if "Allsure" in x[1] else 1, -len(x[1])))
    return hits[0][0]

def shot(tag):
    p = r"C:\pact\logs\si_prompt_%s.png" % tag
    ps = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; "
          "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "
          "$m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($m); "
          "$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('%s')" % p)
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], creationflags=0x08000000, timeout=30)

def focus():
    try:
        e = UIAElementInfo(IUIA().iuia.GetFocusedElement())
        return "%s aid=%r name=%r rect=%s" % (e.control_type, e.automation_id, (e.name or "")[:40], e.rectangle)
    except Exception as ex:
        return "?%s" % ex

def prompt(w):
    yes = [d for d in w.descendants(control_type="Text") if (d.element_info.name or "") == "Yes" and d.rectangle().width() > 0]
    no = [d for d in w.descendants(control_type="Text") if (d.element_info.name or "") == "No" and d.rectangle().width() > 0]
    for n in no:
        rn = n.rectangle()
        for y in yes:
            ry = y.rectangle()
            if abs(ry.top - rn.top) <= 6 and 0 < rn.left - ry.left < 140:
                return rn
    return None

def main():
    with pact_lock.pact_ui(log, "si_prompt_probe"):
        h = find()
        con = ctypes.windll.kernel32.GetConsoleWindow()
        if con: u.ShowWindow(con, 6)
        u.SetForegroundWindow(h); time.sleep(0.6)
        W = lambda: Desktop(backend="uia").window(handle=h)
        r = W().rectangle()
        narr = (r.left + int(r.width() * 0.1347), r.top + int(r.height() * 0.3880))
        log("start: prompt", prompt(W()), "| focus", focus())
        dn = [d for d in W().descendants(control_type="Edit") if (d.element_info.automation_id or "") == "txtVoucherNo"]
        if not dn: log("no txtVoucherNo"); return
        q = dn[0].rectangle(); docno = ((q.left + q.right) // 2, (q.top + q.bottom) // 2)
        log("Doc No at", q, "value", repr(dn[0].iface_value.CurrentValue))
        def no_click(tag):
            p = prompt(W())
            if p:
                mouse.click(coords=((p.left + p.right) // 2, p.top - 12)); time.sleep(1.5)
                log("  answered No (%s): prompt now" % tag, prompt(W()), "| focus", focus())
            return bool(p)
        # A: enter Doc No, leave by clicking Narration
        mouse.click(coords=docno); time.sleep(0.8); log("A in Doc No | focus", focus())
        mouse.click(coords=narr); time.sleep(1.5); log("A left by click: prompt", prompt(W()), "| focus", focus())
        shot("A")
        no_click("A")
        mouse.click(coords=narr); time.sleep(1.5); log("A again click Narration: prompt", prompt(W()), "| focus", focus())
        no_click("A2")
        # B: enter Doc No, leave by TAB
        mouse.click(coords=docno); time.sleep(0.8)
        send_keys("{TAB}"); time.sleep(1.5); log("B left by TAB: prompt", prompt(W()), "| focus", focus())
        no_click("B")
        mouse.click(coords=narr); time.sleep(1.5); log("B then click Narration: prompt", prompt(W()), "| focus", focus())
        no_click("B2")
        # C: answer with Esc instead of No
        mouse.click(coords=docno); time.sleep(0.8)
        mouse.click(coords=narr); time.sleep(1.5)
        if prompt(W()):
            send_keys("{ESC}"); time.sleep(1.5); log("C after Esc: prompt", prompt(W()), "| focus", focus())
            mouse.click(coords=narr); time.sleep(1.5); log("C then click Narration: prompt", prompt(W()), "| focus", focus())
            no_click("C2")
        else:
            log("C: no prompt this time")
        dn = [d for d in W().descendants(control_type="Edit") if (d.element_info.automation_id or "") == "txtVoucherNo"]
        if dn: log("Doc No value at end", repr(dn[0].iface_value.CurrentValue))
        log("done")

main()
