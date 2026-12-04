# si_grid_probe.py -- learn how the Stock Issue Voucher line grid (DataGrid "GrdBody") accepts a
# Product Code. Works ONLY on an already-open, unsaved Stock Issue Voucher draft (the last one in
# the document tab strip). Types into row 1, reads the row back through UI Automation after each
# attempt, and NEVER presses Save. Usage: si_grid_probe.py SF0050
import sys, time, ctypes, subprocess
from ctypes import wintypes
sys.path.insert(0, r"C:\pact")
import pact_lock
from pywinauto import Desktop, mouse
from pywinauto.keyboard import send_keys

u = ctypes.windll.user32
CODE = sys.argv[1] if len(sys.argv) > 1 else "SF0050"
WH = sys.argv[2] if len(sys.argv) > 2 else ""      # optional: fill Warehouse first
LOG = r"C:\pact\logs\si_grid_probe.txt"
PNG = r"C:\pact\logs\si_grid_probe_%s.png"
f = open(LOG, "w", encoding="utf-8")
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
    p = PNG % tag
    ps = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; "
          "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "
          "$m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($m); "
          "$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('%s')" % p)
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], creationflags=0x08000000, timeout=30)

def front(h):
    con = ctypes.windll.kernel32.GetConsoleWindow()
    if con: u.ShowWindow(con, 6)
    u.ShowWindow(h, 9); time.sleep(0.3)
    u.SetWindowPos(h, -1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
    u.SetWindowPos(h, -2, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
    u.SetForegroundWindow(h); time.sleep(0.4)

HDRS = []
def grid(w):
    g = [d for d in w.descendants(control_type="DataGrid") if (d.element_info.automation_id or "") == "GrdBody"]
    if not g: raise RuntimeError("GrdBody not found - is a Stock Issue Voucher open?")
    return g[0]

def headers(g):
    out = []
    for d in g.descendants(control_type="HeaderItem"):
        nm = d.element_info.name or ""
        q = d.rectangle()
        if nm and q.right - q.left < 400: out.append((q.left, nm))
    out.sort()
    return [n for _, n in out]

def rows(g):
    # DataItems sit under PART_RowsPresenter, not directly under the grid. Rows are VIRTUALIZED:
    # an off-screen row reports a 0x0 rectangle, so order by the row number in the '#' cell.
    out = []
    for d in g.descendants(control_type="DataItem"):
        cs = cells(d)
        try: n = int((cell_text(cs[0]) or "").strip())
        except Exception: continue
        out.append((n, d))
    out.sort(key=lambda x: x[0])
    log("  rows:", [(n, str(d.rectangle())) for n, d in out][:6])
    return [d for _, d in out]

def cells(row):
    return [c for c in row.children() if c.element_info.control_type == "Custom"]

def cell_text(c):
    try:
        t = [x.element_info.name or "" for x in c.descendants() if x.element_info.control_type in ("Text", "Edit")]
        vals = []
        for x in c.descendants():
            try:
                if x.element_info.control_type == "Edit":
                    vals.append(x.iface_value.CurrentValue)
            except Exception: pass
        return " / ".join([s for s in t + vals if s]) or ""
    except Exception as e:
        return "?%s" % e

def read_row(w, i, tag):
    g = grid(w); rs = rows(g)
    if i >= len(rs): log(tag, "row", i + 1, "missing; rows =", len(rs)); return {}
    hdr = []
    for d in g.descendants(control_type="HeaderItem"):
        q = d.rectangle(); nm = d.element_info.name or ""
        if nm and q.right - q.left < 400: hdr.append((q.left, q.right, nm))
    out = {}
    for c in rs[i].descendants(control_type="Custom"):
        q = c.rectangle()
        for l, r, nm in hdr:
            if abs(q.left - l) <= 3 and abs(q.right - r) <= 3:
                out[nm] = cell_text(c); break
    log(tag, "row", i + 1, {k: v for k, v in out.items() if v})
    return out

def header_rect(g, col):
    for d in g.descendants(control_type="HeaderItem"):
        if (d.element_info.name or "") == col: return d.rectangle()
    raise RuntimeError("no column %r" % col)

def cell(w, i, col):
    """The row-i cell under column `col`, matched by x-position against the header (cell index
    does not line up with header index)."""
    g = grid(w); hr = header_rect(g, col); row = rows(g)[i]
    cs = [c for c in row.descendants(control_type="Custom")]
    for c in cs:
        r = c.rectangle()
        if abs(r.left - hr.left) <= 3 and abs(r.right - hr.right) <= 3: return c
    raise RuntimeError("no cell under %r (header %s)" % (col, hr))

def popups(tag):
    # WPF autocomplete lists live in their own Popup windows.
    try:
        for top in Desktop(backend="uia").windows():
            try:
                nm = top.element_info.name or ""; cls = top.element_info.class_name or ""
                if "Popup" in cls or not nm:
                    items = [d.element_info.name for d in top.descendants() if d.element_info.control_type in ("ListItem", "DataItem", "Text")][:12]
                    if items: log("  popup", tag, cls, items)
            except Exception: pass
    except Exception as e: log("  popups:", e)

def main():
    with pact_lock.pact_ui(log, "si_grid_probe"):
        try: pact_lock.ensure_desktop(log)
        except Exception as e: log("desktop:", e)
        h = find(); front(h)
        w = Desktop(backend="uia").window(handle=h)
        tabs = sorted([d.rectangle() for d in w.descendants(control_type="Text")
                       if (d.element_info.name or "") == "Stock Issue Voucher" and 110 <= d.rectangle().top <= 150],
                      key=lambda q: q.left)
        if not tabs: log("no Stock Issue Voucher tab open - nothing to probe"); return
        q = tabs[-1]; mouse.click(coords=((q.left + q.right) // 2 - 20, (q.top + q.bottom) // 2)); time.sleep(2.0)
        w = Desktop(backend="uia").window(handle=h)
        g = grid(w); log("grid", g.rectangle(), "headers", headers(g)); log("rows", len(rows(g)))
        read_row(w, 0, "before")

        # ---- How does the Product Code list navigate? (row 2) ----
        i = 1; col = "Product Code"
        front(h); w2 = Desktop(backend="uia").window(handle=h)
        c = cell(w2, i, col); r = c.rectangle(); gr = grid(w2).rectangle()
        mid = ((r.left + r.right) // 2, (r.top + r.bottom) // 2)
        if not (gr.left < mid[0] < gr.right and gr.top < mid[1] < gr.bottom):
            log("cell not visible"); return
        mouse.click(coords=mid); time.sleep(1.0)
        eds = c.descendants(control_type="Edit")
        log("edits in cell:", len(eds))
        if not eds: shot("noedit"); return
        ed = eds[0]
        def val():
            try: return ed.iface_value.CurrentValue
            except Exception:
                try: return ed.window_text()
                except Exception as e: return "?%s" % e
        log("start value:", repr(val()))
        send_keys("{F4}"); time.sleep(3.0); log("after F4:", repr(val())); shot("nav_open")
        for k in range(5):
            send_keys("{DOWN}"); time.sleep(0.25); log("DOWN", k + 1, repr(val()))
        for k in range(3):
            t0 = time.time(); send_keys("{PGDN}"); time.sleep(0.5); log("PGDN", k + 1, repr(val()), "%.1fs" % (time.time() - t0))
        send_keys("{END}"); time.sleep(0.8); log("END", repr(val()))
        for k in range(3):
            send_keys("{UP}"); time.sleep(0.25); log("UP", k + 1, repr(val()))
        send_keys("^{END}"); time.sleep(0.8); log("CTRL+END", repr(val()))
        send_keys("^{HOME}"); time.sleep(0.8); log("CTRL+HOME", repr(val()))

        # ---- sorted-list seek ----
        t = CODE.strip().lower()
        def k(): return (val() or "").strip().lower()
        t0 = time.time(); steps = 0
        def press(key, n):
            nonlocal steps
            last = None; same = 0
            for _ in range(n):
                v = k()
                if key in ("{PGDN}", "{DOWN}") and v >= t: return v
                if key in ("{PGUP}", "{UP}") and v <= t: return v
                if v == last:
                    same += 1
                    if same >= 3: return v
                else: same = 0; last = v
                send_keys(key); time.sleep(0.25 if key in ("{DOWN}", "{UP}") else 0.45); steps += 1
            return k()
        press("{PGDN}", 200); log("  after PGDN walk:", repr(val()))
        press("{PGUP}", 200); log("  after PGUP walk:", repr(val()))
        press("{DOWN}", 80);  log("  after DOWN walk:", repr(val()))
        press("{UP}", 80);    log("  after UP walk:", repr(val()))
        press("{DOWN}", 80)
        log("SEEK result %r for %r in %d keys, %.1fs" % (val(), CODE, steps, time.time() - t0))
        shot("nav_found")
        if k() == t:
            send_keys("{ENTER}"); time.sleep(2.0)
            got = read_row(Desktop(backend="uia").window(handle=h), i, "after ENTER")
            log("RESULT code=%r name=%r" % (got.get(col), got.get("Product Name")))
        else:
            send_keys("{ESC}"); time.sleep(0.8); log("RESULT not found")
        shot("final")

main()
