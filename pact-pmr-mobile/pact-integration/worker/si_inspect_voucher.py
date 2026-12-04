# si_voucher.py -- read-only dump of the REAL Stock Issue Voucher screen.
# Route from the operator's recording: HOME -> Flows -> Production Process -> "Stock Issue Voucher".
# No args  : stop at the "Voucher Prefix" dialog and dump it.
# One arg  : that Item Group (e.g. "Dry Store") is typed in, Ok is pressed, and the form is dumped.
# Never saves, never posts. Takes PACT_UI_BUSY so the PMR / dispatch robots wait.
import sys, time, ctypes
from ctypes import wintypes
sys.path.insert(0, r"C:\pact")
import pact_lock
from pywinauto import Desktop, mouse
from pywinauto.keyboard import send_keys

OUT = r"C:\pact\logs\si_voucher.txt"
u = ctypes.windll.user32
GROUP = sys.argv[1] if len(sys.argv) > 1 else ""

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
    if not hits: raise RuntimeError("no PACT window")
    hits.sort(key=lambda x: (0 if "Allsure" in x[1] else 1, -len(x[1])))
    h = hits[0][0]
    u.ShowWindow(h, 9); time.sleep(0.5)
    u.SetWindowPos(h, 0, 0, 0, 1366, 728, 0x0004 | 0x0040); time.sleep(0.8)
    print("window:", hits[0][1])
    return h

def dump(w, f, tag):
    r = w.rectangle()
    f.write("---- %s (win %dx%d) ----\n" % (tag, r.width(), r.height()))
    n = 0
    for d in w.descendants():
        try:
            e = d.element_info; q = d.rectangle()
            if q.width() <= 0 or q.height() <= 0: continue
            f.write("%-13s aid=%-24s fx=%.4f fy=%.4f rect=%d,%d,%d,%d name=%s\n" % (
                e.control_type, (e.automation_id or "")[:24],
                ((q.left + q.right) / 2.0 - r.left) / max(1, r.width()),
                ((q.top + q.bottom) / 2.0 - r.top) / max(1, r.height()),
                q.left, q.top, q.right, q.bottom, (e.name or "")[:70]))
            n += 1
        except Exception: pass
    f.write("---- %s: %d ----\n" % (tag, n)); f.flush()
    print("dumped", tag, n)

def named(w, nm):
    r = w.rectangle(); out = []; c = []
    for key in ("title", "name"):
        try: c = w.descendants(**{key: nm}); break
        except TypeError: continue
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
            if box is not None and not (box.left <= q.left <= box.right and box.top <= q.top <= box.bottom): continue
            out.append(d)
        except Exception: pass
    return out

def click_above(el, gap=10, wait=3.0):
    q = el.rectangle()
    mouse.click(coords=((q.left + q.right) // 2, max(0, q.top - gap))); time.sleep(wait)

def pick_tab(w, nm):
    """Select a ribbon tab through UIA (clicking its label does not switch the ribbon)."""
    for el in named(w, nm):
        e = el
        for _ in range(5):
            try:
                if e.element_info.control_type == "TabItem":
                    try: e.iface_selection_item.Select(); return True
                    except Exception: pass
                    break
                e = e.parent()
            except Exception: break
    return False

def main():
    with pact_lock.pact_ui(print, "si_voucher"):
        try: pact_lock._ensure_screen_size(print)
        except Exception as e: print("screen size:", e)
        h = find()
        D = lambda: Desktop(backend="uia").window(handle=h)
        w = D()
        with open(OUT, "w", encoding="utf-8") as f:
            if not aid(w, "DailogWindow") and not named(w, "Stock Issue Voucher"):
                print("HOME selected:", pick_tab(w, "HOME")); time.sleep(1.5)
                w = D()
                if not named(w, "Stock Issue Voucher"):
                    fl = named(w, "Flows")
                    if not fl: raise RuntimeError("Flows button not found on HOME")
                    click_above(fl[0], wait=3.5); w = D()
                tile = named(w, "Stock Issue Voucher")
                if not tile:
                    dump(w, f, "no-tile"); print("Stock Issue Voucher tile not found"); return
                print("tile at", tile[0].rectangle())
                click_above(tile[0], wait=4.5); w = D()
            dlg = aid(w, "DailogWindow")
            if dlg:
                print("Voucher Prefix dialog at", dlg[0].rectangle())
                dump(w, f, "voucher-prefix-dialog")
            else:
                dump(w, f, "no-dialog")
            if not GROUP:
                print("no item group given -> stopping at the dialog"); return
            if not dlg: raise RuntimeError("no dialog to fill")
            box = dlg[0].rectangle()
            combos = [d for d in w.descendants(control_type="ComboBox")
                      if d.rectangle().width() > 0 and box.left <= d.rectangle().left <= box.right
                      and box.top <= d.rectangle().top <= box.bottom]
            combos.sort(key=lambda d: (d.rectangle().top, d.rectangle().left))
            print("dialog combos:", [(d.element_info.automation_id, d.rectangle()) for d in combos])
            if not combos: raise RuntimeError("no combo in the dialog")
            combos[0].click_input(); time.sleep(0.6)          # Item Group is the first/left one
            send_keys("^a{BACKSPACE}"); time.sleep(0.2)
            send_keys(GROUP, with_spaces=True); time.sleep(2.0)
            w = D(); dump(w, f, "item-group-typed")
            send_keys("{ENTER}"); time.sleep(1.2)
            w = D()
            oks = [d for d in named(w, "Ok") if box.left <= d.rectangle().left <= box.right]
            if not oks: raise RuntimeError("Ok not found in the dialog")
            click_above(oks[0], wait=5.0)
            w = D()
            if aid(w, "DailogWindow"):
                dump(w, f, "dialog-still-open"); print("dialog did not close"); return
            dump(w, f, "voucher-form")
    print("done ->", OUT)

main()
