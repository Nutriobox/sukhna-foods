# si_grid_look.py -- bring PACT forward, select the LAST "Stock Issue Voucher" document tab,
# screenshot the screen and dump the form. One tab click; types nothing, saves nothing.
import sys, time, ctypes, subprocess
from ctypes import wintypes
sys.path.insert(0, r"C:\pact")
import pact_lock
from pywinauto import Desktop, mouse

u = ctypes.windll.user32
OUT = r"C:\pact\logs\si_grid_look.txt"
PNG = r"C:\pact\logs\si_grid_look.png"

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

def shot():
    ps = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; "
          "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "
          "$m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($m); "
          "$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('%s')" % PNG)
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], creationflags=0x08000000, timeout=30)

def main():
    with pact_lock.pact_ui(print, "si_grid_look"):
        try: pact_lock.ensure_desktop(print)
        except Exception as e: print("desktop:", e)
        h = find()
        con = ctypes.windll.kernel32.GetConsoleWindow()
        if con: u.ShowWindow(con, 6)
        u.ShowWindow(h, 9); time.sleep(0.4)
        u.SetWindowPos(h, -1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
        u.SetWindowPos(h, -2, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
        u.SetForegroundWindow(h); time.sleep(0.6)
        w = Desktop(backend="uia").window(handle=h)
        r = w.rectangle()
        print("window", r)
        tabs = []
        for d in w.descendants(control_type="Text"):
            try:
                if (d.element_info.name or "") == "Stock Issue Voucher":
                    q = d.rectangle()
                    if 110 <= q.top <= 150: tabs.append(q)
            except Exception: pass
        tabs.sort(key=lambda q: q.left)
        print("voucher tabs:", tabs)
        if tabs:
            q = tabs[-1]
            mouse.click(coords=((q.left + q.right) // 2 - 20, (q.top + q.bottom) // 2)); time.sleep(2.5)
        w = Desktop(backend="uia").window(handle=h)
        shot()
        n = 0
        with open(OUT, "w", encoding="utf-8") as f:
            for d in w.descendants():
                try:
                    e = d.element_info; q = d.rectangle()
                    if q.width() <= 0 or q.height() <= 0: continue
                    f.write("%-13s aid=%-22s rect=%d,%d,%d,%d name=%s\n" % (
                        e.control_type, (e.automation_id or "")[:22], q.left, q.top, q.right, q.bottom, (e.name or "")[:70]))
                    n += 1
                except Exception: pass
        print("elements:", n)

main()
