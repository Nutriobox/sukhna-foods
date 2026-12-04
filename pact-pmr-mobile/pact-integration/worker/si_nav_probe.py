# si_nav_probe.py -- what does the PACT ribbon look like to UI Automation? Clicks the HOME ribbon
# header once, then lists every element in the top 160 px (before and after) and screenshots.
# Clicks nothing else, types nothing, saves nothing.
import sys, time, ctypes, subprocess
from ctypes import wintypes
sys.path.insert(0, r"C:\pact")
import pact_lock
from pywinauto import Desktop, mouse

u = ctypes.windll.user32
f = open(r"C:\pact\logs\si_nav_probe.txt", "w", encoding="utf-8")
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

def top_dump(w, tag):
    log("---- %s ----" % tag)
    for d in w.descendants():
        try:
            e = d.element_info; q = d.rectangle()
            if q.width() <= 0 or q.height() <= 0 or q.top > 160: continue
            log("%-11s aid=%-18s rect=%d,%d,%d,%d name=%s" % (e.control_type, (e.automation_id or "")[:18],
                q.left, q.top, q.right, q.bottom, (e.name or "")[:50]))
        except Exception: pass

def main():
    with pact_lock.pact_ui(log, "si_nav_probe"):
        h = find()
        con = ctypes.windll.kernel32.GetConsoleWindow()
        if con: u.ShowWindow(con, 6)
        u.ShowWindow(h, 9); u.SetForegroundWindow(h); time.sleep(0.8)
        w = Desktop(backend="uia").window(handle=h)
        top_dump(w, "before")
        home = [d for d in w.descendants(control_type="Text") if (d.element_info.name or "") == "HOME"
                and d.rectangle().top < 40]
        log("HOME texts:", [str(d.rectangle()) for d in home])
        if home:
            q = home[-1].rectangle()
            mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); time.sleep(2.0)
        w = Desktop(backend="uia").window(handle=h)
        top_dump(w, "after HOME click")
        p = r"C:\pact\logs\si_nav_probe.png"
        ps = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; "
              "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "
              "$m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($m); "
              "$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('%s')" % p)
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], creationflags=0x08000000, timeout=30)
        log("done")

main()
