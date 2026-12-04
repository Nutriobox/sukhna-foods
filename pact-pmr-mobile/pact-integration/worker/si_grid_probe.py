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
    log("  row cells:", [(c.rectangle().left, c.rectangle().right) for c in cs][:24])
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

        # ---- Warehouse: list the dropdown, then (if given) pick one before the product ----
        front(h); w = Desktop(backend="uia").window(handle=h)
        c = cell(w, 0, "Warehouse"); r = c.rectangle(); gr = grid(w).rectangle()
        pt = ((r.left + r.right) // 2, (r.top + r.bottom) // 2)
        if gr.left < pt[0] < gr.right and gr.top < pt[1] < gr.bottom:
            mouse.click(coords=pt); time.sleep(0.8)
            send_keys("%{DOWN}"); time.sleep(1.5)
            popups("warehouse-list"); shot("warehouse")
            try:
                names = [d.element_info.name for d in Desktop(backend="uia").window(handle=h).descendants(control_type="ListItem")][:40]
                log("  warehouse ListItems in window:", names)
            except Exception as e: log("  listitems:", e)
            send_keys("{ESC}"); time.sleep(0.6)
            if WH:
                mouse.click(coords=pt); time.sleep(0.6)
                send_keys("^a{BACKSPACE}"); time.sleep(0.1)
                send_keys(WH, with_spaces=True); time.sleep(2.0)
                popups("warehouse-typed")
                send_keys("{ENTER}"); time.sleep(1.2)
                read_row(Desktop(backend="uia").window(handle=h), 0, "after warehouse")
        else:
            log("  warehouse cell not visible - skipped")

        attempts = [
            ("single", lambda r: mouse.click(coords=r)),
            ("double", lambda r: mouse.double_click(coords=r)),
            ("f2",     lambda r: (mouse.click(coords=r), time.sleep(0.4), send_keys("{F2}"))),
        ]
        for tag, enter in attempts:
            front(h); w = Desktop(backend="uia").window(handle=h)
            c = cell(w, 0, "Product Code"); r = c.rectangle(); gr = grid(w).rectangle()
            pt = ((r.left + r.right) // 2, (r.top + r.bottom) // 2)
            log("attempt", tag, "cell at", r, "grid", gr)
            if not (gr.left < pt[0] < gr.right and gr.top < pt[1] < gr.bottom):
                log("  cell is not inside the visible grid - NOT clicking"); break
            enter(pt); time.sleep(0.6)
            send_keys("^a{BACKSPACE}"); time.sleep(0.1)
            send_keys(CODE); time.sleep(2.5)
            popups(tag); shot(tag)
            read_row(Desktop(backend="uia").window(handle=h), 0, "  typed(" + tag + ")")
            send_keys("{ENTER}"); time.sleep(1.5)
            got = read_row(Desktop(backend="uia").window(handle=h), 0, "  after Enter(" + tag + ")")
            if got.get("Product Name"):
                log("BOUND with", tag); break
        else:
            log("never bound")
        shot("final")

main()
