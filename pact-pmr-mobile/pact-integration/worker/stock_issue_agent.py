#!/usr/bin/env python3
# stock_issue_agent.py -- posts ONE Stock Issue Voucher into PACT.
#
#   python stock_issue_agent.py stock_issue_request.json   ->  writes stock_issue_result.json
#
# Request (written by stock_issue_watcher.py from a stock_issue_jobs row):
#   { "issueDate":"2026-12-03", "pmrNo":"PMR-26-27/9727", "jobName":"...", "bomName":"...",
#     "itemGroup":"Dry Store|Cold Store", "dedupeKey":"PMR-26-27/9727#2026-12-03",
#     "lines":[{"materialCode","materialName","batchCode","qty","uom","category","itemGroup"}] }
#
# Result:
#   { "status":"ok|retry|error", "voucherNo":"SI-26-27/0123"|None,
#     "lines":[{"materialCode","batchCode","qty","filled":true|false}], "note":"..." }
#
# MODES (nothing reaches PACT unless BOTH gates are set):
#   - default / SI_LIVE unset -> DRY RUN: placeholder voucher number, no PACT at all. Use this
#     to prove app -> Supabase -> watcher -> write-back before any real click.
#   - SI_LIVE=1               -> drives PACT.VIEW.exe via pywinauto.
# Extra brakes for tuning on the box:
#   - SI_NOSAVE=1             -> drive the real screen end to end but STOP before Save (no voucher).
#   - C:\pact\ARM_SI_POST     -> required for the final Save. Absent = fill the form, then stop.
# And the watcher itself is dormant unless C:\pact\ARM_STOCK_ISSUE exists.
#
# TUNING STATUS: the UI steps below are a skeleton. Every control marked TUNE still has to be
# captured on the box with PACT on the Stock Issue Voucher screen (inspect_pact.py / inspect2.py),
# exactly as pmr_agent.py was tuned -- see AGENT-TUNING.md. Because each step runs through step(),
# the agent raises on the FIRST control it cannot find, which is long before Save: it cannot
# create a voucher until the whole navigation is mapped.

import os, sys, json, time, datetime, re

HERE        = os.path.dirname(os.path.abspath(__file__))
RESULT_FILE = os.path.join(HERE, "stock_issue_result.json")
PROG_FILE   = os.path.join(HERE, "stock_issue_progress.json")
LEDGER_FILE = os.path.join(HERE, "stock_issue_ledger.json")

LIVE     = os.environ.get("SI_LIVE") == "1"
NOSAVE   = os.environ.get("SI_NOSAVE") == "1"
ARM_POST = os.path.exists(os.path.join(HERE, "ARM_SI_POST"))

def log(*a): print(datetime.datetime.now().isoformat(timespec="seconds"), "[stock_issue_agent]", *a, flush=True)

# ---------------------------------------------------------------- retry safety
# Every voucher saved in PACT is recorded here the moment its number is read, keyed by the row's
# dedupeKey. A re-run of the same request (watcher retry, re-queue, app resubmit) returns the
# recorded number instead of saving a second voucher.
def ledger_load():
    try: return json.load(open(LEDGER_FILE, encoding="utf-8"))
    except Exception: return {}
def ledger_get(key):
    return (ledger_load().get(str(key)) or {}).get("voucherNo")
def ledger_put(key, voucher_no):
    led = ledger_load()
    led[str(key)] = {"voucherNo": voucher_no, "at": datetime.datetime.now().isoformat(timespec="seconds")}
    json.dump(led, open(LEDGER_FILE, "w", encoding="utf-8"), indent=1)

class DesktopLocked(Exception):
    """The Windows session is locked / disconnected: pywinauto cannot click. Retry later, don't fail."""

def desktop_active():
    try:
        import pact_lock
        return pact_lock.desktop_active()
    except ImportError:
        import ctypes
        h = ctypes.windll.user32.OpenInputDesktop(0, False, 0x0100)   # DESKTOP_SWITCHDESKTOP
        if not h: return False
        ctypes.windll.user32.CloseDesktop(h); return True

def qty(v):
    """A quantity as PACT should get it: 1 -> '1', 1.5 -> '1.5', 0.25 -> '0.25' (max 3 decimals)."""
    try: f = float(v)
    except Exception: f = 0.0
    return ("%.3f" % f).rstrip("0").rstrip(".") or "0"

def write_result(status, voucher_no, lines, note=""):
    json.dump({"status": status, "voucherNo": voucher_no, "lines": lines, "note": note},
              open(RESULT_FILE, "w", encoding="utf-8"))
    log("result:", status, voucher_no, "%d lines" % len(lines), note)

# ---------------------------------------------------------------- DRY RUN
def dry_run(req):
    date = str(req.get("issueDate", "")).replace("-", "")
    lines = [{"materialCode": l.get("materialCode"), "batchCode": l.get("batchCode"),
              "qty": qty(l.get("qty")), "filled": True} for l in req.get("lines", [])]
    write_result("ok", f"SI/{date}/0001", lines,
                 note="DRY RUN (SI_LIVE not set) - nothing posted to PACT")

# ---------------------------------------------------------------- LIVE (PACT)
def live_run(req):
    from pywinauto import Desktop, mouse                        # noqa  (lazy: dry run needs no pywinauto)
    from pywinauto.keyboard import send_keys
    import time as _t

    date      = str(req.get("issueDate") or "")
    DMY       = f"{date[8:10]}/{date[5:7]}/{date[0:4]}" if len(date) == 10 else date  # PACT date fields
    item_group= str(req.get("itemGroup") or "").strip()         # Dry Store / Cold Store
    pmr_no    = str(req.get("pmrNo") or "")
    dedupe    = req.get("dedupeKey") or f"{pmr_no}#{date}"
    rows      = list(req.get("lines") or [])

    done_before = ledger_get(dedupe)
    if done_before:
        log("already saved in an earlier run ->", done_before)
        write_result("ok", done_before, [{"materialCode": l.get("materialCode"), "batchCode": l.get("batchCode"),
                                          "qty": qty(l.get("qty")), "filled": True} for l in rows],
                     note="already posted (ledger) - no second voucher")
        return

    # ---------------- THE ROUTE (from the operator's screen recording, 2026-12-04) ----------------
    # CORRECTION to the earlier mapping: the screen is NOT the PRODUCTION ribbon's
    # "Issued to Production - RM". It is the "Stock Issue Voucher" tile on the FLOWS dashboard:
    #
    #   HOME ribbon -> Flows (DashBoard group) -> group "Production Process" -> tile "Stock Issue Voucher"
    #     -> modal "Voucher Prefix": Item Group * (combo) + Location * (combo) -> Ok
    #     -> the "Stock Issue Voucher" document tab opens as [Draft]
    #
    # The Production Process group also holds Stock Receipt Voucher, Issued to Production - RM and
    # Receipt From Production - WIP: all different documents. Do not confuse them.
    #
    # Voucher Prefix dialog:
    #   Item Group  - the queued item_group goes HERE (list of 12: "-", Chiller CL, Cold Store CS,
    #                 Delivery, Delivery_AddOn, Dine In, DineIn_AddOn, Dry Store DS, ...)
    #   Location    - "Factory" in the recording; a separate field, NOT the item group.
    #
    # The voucher form:
    #   header   Doc No * (prefix combo "26-27/" + number), Doc Date * (dd/mm/yyyy), Narration,
    #            Link (combo) and "Pending List [Open]" on the right.
    #   Extra Fields tab: Location, Item Group, Production Date.
    #   grid     # | Warehouse | Stages | Product Code | Product Name | Units | PMR Qty | Qty |
    #            VAR Qty | UnitPrice | Value | Remarks
    #   toolbar  New | Post | Delete | Post &... | Print | Print P... | Email, and a Net Total.
    #
    # HOW LINES ARE ENTERED: in the recording the operator fills the grid BY HAND, starting with the
    # row's Warehouse cell, which opens a 16-entry warehouse list (Allergen Area 15, Ante cold room
    # warehouse 21, B2B Cold Room 1 11, B2B Cold Room 2 18, Chemical Room CS, Dairy Chiller 13, ...).
    # So the agent types the rows; the PMR Qty column and the Pending List / Link controls are how a
    # PMR can be attached, which is worth confirming before building the typing path row by row.
    #
    # STILL TO CAPTURE: every auto_id on THIS screen. The dump taken on 2026-12-03 was of the wrong
    # document ("Issued to Production"), so the ids below must not be trusted for this voucher.
    # ---------------- CONTROL IDS ----------------
    # ALL CONFIRMED on the box 2026-12-04 on the REAL Stock Issue Voucher (1231 elements dumped,
    # window 1366x728). Nothing was saved or posted.
    #
    # Flows tiles have NO accessible name at all -- they are unnamed Buttons drawn in a grid, which
    # is why every search by name failed. They can only be picked by position: find the group's
    # header Text ("Production Process"), take the Buttons below it, group them into rows by their
    # top, and index. Stock Issue Voucher is row 2, column 1 (rect 441,361,480,466).
    #
    # Opening it pops the modal "Voucher Prefix" (Window auto_id 'DailogWindow' -- PACT's spelling),
    # rect 462,292,978,608, holding TWO editable lookups, both with auto_id '0':
    #     Item Group  at rect 486,366,709,388  (the LEFT one -- the queued item_group goes here)
    #     Location    at rect 726,366,949,388  (the RIGHT one -- "Factory")
    # Pick them by position inside the dialog, not by id: '0' is not unique.
    TILE_GROUP     = os.environ.get("SI_TILE_GROUP", "Production Process")
    TILE_ROW       = int(os.environ.get("SI_TILE_ROW", "2"))
    TILE_COL       = int(os.environ.get("SI_TILE_COL", "1"))
    AID_LOC_DIALOG = os.environ.get("SI_AID_LOC_DIALOG", "DailogWindow")   # CONFIRMED
    AID_LOCATION   = os.environ.get("SI_AID_LOCATION", "0")                # CONFIRMED (both dialog combos)
    AID_LOC_OK     = os.environ.get("SI_AID_LOC_OK", "MaximiseBtn5")       # CONFIRMED
    AID_LOC_CLOSE  = os.environ.get("SI_AID_LOC_CLOSE", "MaximiseBtn6")    # CONFIRMED
    # Voucher form header:
    AID_PREFIX     = os.environ.get("SI_AID_PREFIX", "drpVoucherPrefix")   # CONFIRMED fx 0.0333 fy 0.3111
    AID_VOUCHER_NO = os.environ.get("SI_AID_VOUCHER_NO", "txtVoucherNo")   # CONFIRMED fx 0.0710 -- read the number back
    AID_DATE       = os.environ.get("SI_AID_DATE", "DtpVoucherDate")       # CONFIRMED fx 0.1999, shows "12/4/2026 12:00:00 AM"
    AID_LINK_DOC   = os.environ.get("SI_AID_LINK_DOC", "drpLinkDoc")       # CONFIRMED fx 0.4641 -- where a PMR attaches
    AID_NARRATION  = os.environ.get("SI_AID_NARRATION", "569800")          # CONFIRMED fx 0.1347 fy 0.3880
    # "Extra Fields" tab, three combos in a row at fy 0.5192:
    AID_FORM_LOC   = os.environ.get("SI_AID_FORM_LOC",  "569749")          # CONFIRMED Location        fx 0.0736
    AID_ITEM_GROUP = os.environ.get("SI_AID_ITEM_GROUP","569763")          # CONFIRMED Item Group      fx 0.1999
    AID_PROD_DATE  = os.environ.get("SI_AID_PROD_DATE", "569714")          # CONFIRMED Production Date fx 0.3261
    # CAUTION: those three ids (5697xx) look generated rather than designed -- unlike the PMR form's
    # stable 2269 / 2267. Treat them as a hint and fall back to the fy 0.5192 row by position if a
    # lookup fails, rather than trusting them across PACT restarts.
    #
    # Detail grid: header row fy 0.5769, first data row fy 0.6106, rows 25px apart (dy 0.0343).
    # Column centres (fx), from the header row:
    #   # 0.0275 | Warehouse 0.0805 | Stages 0.1453 | Product Code 0.2108 | Product Name 0.3397 |
    #   Units 0.4564 | PMR Qty 0.5183 | Qty 0.5915 | VAR Qty 0.6647 | UnitPrice 0.7379 |
    #   Value 0.8111 | Remarks 0.8843 | ProductionLinkRef 0.9575 | Ref No 1.0307 | BOM 1.1040 |
    #   Batch Allocation 1.1772 | BatchNo 1.2504
    # Everything from Ref No rightwards is OFF-SCREEN (fx > 1) and needs horizontal scrolling --
    # BatchNo among them, so a row cannot be completed without scrolling the grid.
    GRID = {
        "row1_y":    0.6106,   # CONFIRMED first data row (rect y 432..457)
        "row_dy":    0.0343,   # CONFIRMED 25px rows: 0.6106, 0.6449, 0.6793, 0.7136
        "wh_x":      0.0805,   # Warehouse -- per row, and the operator fills it FIRST
        "code_x":    0.2108,   # Product Code
        "qty_x":     0.5915,   # Qty
        "batch_x":   1.2504,   # BatchNo -- OFF-SCREEN, scroll right before using
        "alloc_x":   1.1772,   # Batch Allocation -- also off-screen
    }
    RIBBON_TAB  = os.environ.get("SI_RIBBON_TAB", "HOME")                  # Flows lives on HOME
    FLOWS_BTN   = os.environ.get("SI_FLOWS_BTN", "Flows")                  # HOME -> DashBoard -> Flows
    TILE_NAME   = os.environ.get("SI_TILE", "Stock Issue Voucher")        # tile in Production Process

    _prog = {"done": 0, "total": max(1, 4 + 3 * len(rows))}
    def progress(label):
        _prog["done"] += 1
        pct = min(99, int(100 * _prog["done"] / _prog["total"]))
        try: json.dump({"pct": pct, "label": label}, open(PROG_FILE, "w", encoding="utf-8"))
        except Exception: pass

    # ---------------- window handling (same proven path as pmr_agent.py) ----------------
    _fast = {}
    def _front(hwnd):
        """Put PACT on top. Every field below is a raw coordinate click, so any window lying over
        PACT eats the clicks and keystrokes. CONFIRMED 2026-12-04: the scheduled task's own console
        sat over the grid during the 5th supervised run (the PMR agent already does this)."""
        import ctypes
        u = ctypes.windll.user32
        try:
            con = ctypes.windll.kernel32.GetConsoleWindow()
            if con: u.ShowWindow(con, 6)                                    # SW_MINIMIZE our console
        except Exception: pass
        try:
            u.ShowWindow(hwnd, 9)                                           # SW_RESTORE if minimized
            u.SetWindowPos(hwnd, -1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)  # HWND_TOPMOST, no move/size
            u.SetWindowPos(hwnd, -2, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)  # back to NOTOPMOST, stays on top
            u.SetForegroundWindow(hwnd)
        except Exception: pass

    def _pact_hwnd_sized():
        """Find the real PACT shell window (NOT the 1x1 'GDI+ Window' helper), un-minimize it and
        size it to exactly 1366x728 at (0,0). CONFIRMED for the PMR agent: coordinate clicks miss a
        minimized window, and a maximized window on a bigger screen puts grid clicks on wrong rows,
        so always this one fixed size."""
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.windll.user32
        h0 = _fast.get("hwnd")
        if h0 and user32.IsWindow(h0) and not user32.IsIconic(h0) and not user32.IsZoomed(h0):
            r0 = wintypes.RECT(); user32.GetWindowRect(h0, ctypes.byref(r0))
            if (r0.left, r0.top, r0.right - r0.left, r0.bottom - r0.top) == (0, 0, 1366, 728):
                _front(h0)
                return h0
        EnumProc = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
        hits = []
        def cb(hwnd, _):
            n = user32.GetWindowTextLengthW(hwnd)
            b = ctypes.create_unicode_buffer(n + 1); user32.GetWindowTextW(hwnd, b, n + 1)
            if "RevenU" in b.value and "GDI+" not in b.value:
                hits.append(int(hwnd))
            return True
        user32.EnumWindows(EnumProc(cb), 0)
        if not hits:
            raise RuntimeError("PACT RevenU shell window not found (is PACT.VIEW.exe running?)")
        hwnd = hits[0]
        user32.ShowWindow(hwnd, 9); _t.sleep(0.4)                       # SW_RESTORE
        if user32.IsZoomed(hwnd):
            user32.ShowWindow(hwnd, 9); _t.sleep(0.4)
        rc = wintypes.RECT(); user32.GetWindowRect(hwnd, ctypes.byref(rc))
        if (rc.left, rc.top, rc.right - rc.left, rc.bottom - rc.top) != (0, 0, 1366, 728):
            user32.SetWindowPos(hwnd, 0, 0, 0, 1366, 728, 0x0004 | 0x0040); _t.sleep(0.6)
            user32.GetWindowRect(hwnd, ctypes.byref(rc))
            if rc.right - rc.left < 1340 or rc.bottom - rc.top < 700:
                # Someone is connected through a small remote window: every click would land wrong.
                try:
                    import pact_lock; pact_lock._ensure_screen_size(log)
                    user32.SetWindowPos(hwnd, 0, 0, 0, 1366, 728, 0x0004 | 0x0040); _t.sleep(0.6)
                    user32.GetWindowRect(hwnd, ctypes.byref(rc))
                except Exception: pass
                if rc.right - rc.left < 1340 or rc.bottom - rc.top < 700:
                    raise DesktopLocked("PACT window is only %dx%d - close the remote window and retry"
                                        % (rc.right - rc.left, rc.bottom - rc.top))
        _front(hwnd)
        _fast["hwnd"] = hwnd
        return hwnd

    _wcache = {}
    def win(refresh=False):
        if refresh or "w" not in _wcache:
            _wcache["w"] = Desktop(backend="uia").window(handle=_pact_hwnd_sized())
        return _wcache["w"]

    def find_named(w, nm, ct=None):
        """Elements of w named exactly nm, filtered SERVER-SIDE by UI Automation (fast even with a
        big grid on screen). pywinauto spells the name filter `title=` in 0.6.x and `name=` later."""
        kw = {"control_type": ct} if ct else {}
        for key in ("title", "name"):
            try: return w.descendants(**dict(kw, **{key: nm}))
            except TypeError: continue
        out = []
        for d in w.descendants(**kw):
            try:
                if (d.element_info.name or "") == nm: out.append(d)
            except Exception: pass
        return out

    def onscreen(w, nm, ct=None):
        wr = w.rectangle(); out = []
        for d in find_named(w, nm, ct):
            try: rc = d.rectangle()
            except Exception: continue
            if rc.width() > 0 and rc.height() > 0 and wr.left <= rc.left <= wr.right and wr.top <= rc.top <= wr.bottom:
                out.append(d)
        return out

    def step(desc, fn):
        t0 = _t.time()
        try:
            fn(); log("  ok: %s (%.1fs)" % (desc, _t.time() - t0)); progress(desc)
        except Exception as e:
            try:
                import traceback
                tb = traceback.extract_tb(e.__traceback__)[-1]
                log("  TUNE:", desc, "->", e, "(at line %s: %s)" % (tb.lineno, (tb.line or "").strip()[:100]))
            except Exception:
                log("  TUNE:", desc, "->", e)
            if "no active desktop" in str(e).lower() or "sendinput" in str(e).lower() or not desktop_active():
                try:
                    import pact_lock; pact_lock.ensure_desktop(log)
                except Exception: pass
                raise DesktopLocked(str(e))
            raise

    # ---------------- cell / field helpers (fractions of the 1366x728 window) ----------------
    def _xy(fx, fy):
        r = win().rectangle(); return (r.left + int(r.width() * fx), r.top + int(r.height() * fy))

    def need(val, what):
        if val is None:
            raise RuntimeError("%s is not mapped yet (TUNE: capture it on the box)" % what)
        return val

    def type_text(t):
        send_keys(str(t).replace("{", "{{").replace("}", "}}").replace("(", "{(").replace(")", "{)")
                  .replace("+", "{+}").replace("^", "{^}").replace("%", "{%}"), with_spaces=True)

    def cell_type(fx, fy, text, commit="{TAB}", wait=0.4):
        """Plain grid cell: single-click, clear, type, commit."""
        x, y = _xy(need(fx, "grid column"), need(fy, "grid row"))
        mouse.click(coords=(x, y)); _t.sleep(0.35)
        send_keys("^a{BACKSPACE}"); _t.sleep(0.1)
        type_text(text); _t.sleep(0.2)
        if commit: send_keys(commit)
        _t.sleep(wait)

    def cell_lookup(fx, fy, text, wait=2.0):
        """Autocomplete lookup cell (Product Code, Batch): single-click to enter edit mode, TYPE the
        value so the dropdown filters, then Enter to bind the row. Do NOT paste -- the box's
        clipboard has come through empty before and Enter then picked the dropdown's first item."""
        x, y = _xy(need(fx, "grid column"), need(fy, "grid row"))
        mouse.click(coords=(x, y)); _t.sleep(0.4)
        send_keys("^a{BACKSPACE}"); _t.sleep(0.1)
        type_text(text); _t.sleep(wait)
        send_keys("{ENTER}"); _t.sleep(0.6)

    def set_combo_by_aid(aid, text):
        c = win(refresh=True).child_window(auto_id=need(aid, "combo auto_id"),
                                           control_type="ComboBox").wait("visible enabled", timeout=15)
        c.set_focus(); _t.sleep(0.2)
        send_keys("^a{BACKSPACE}"); _t.sleep(0.1)
        type_text(text); _t.sleep(1.2)
        send_keys("{ENTER}"); _t.sleep(0.5)

    def set_edit_by_aid(aid, text):
        c = win(refresh=True).child_window(auto_id=need(aid, "edit auto_id")).wait("visible enabled", timeout=15)
        c.set_focus()
        c.type_keys("^a{BACKSPACE}", set_foreground=True)
        c.type_keys(str(text), with_spaces=True, set_foreground=True); _t.sleep(0.3)

    def shot(name):
        """Screenshot of the box screen to C:\\pact\\logs\\<name>.png (diagnostics; never fails a run)."""
        try:
            try: _front(_pact_hwnd_sized()); _t.sleep(0.6)
            except Exception: pass
            import subprocess
            p = os.path.join(HERE, "logs", name + ".png").replace("'", "")
            ps = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; "
                  "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "
                  "$m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($m); "
                  "$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('%s')" % p)
            subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
                           creationflags=0x08000000, timeout=30)
            log("  screenshot ->", p)
        except Exception as e:
            log("  screenshot failed:", e)

    def saved_banner(timeout=15):
        """Read PACT's green 'Saved as ...' toast (Job -> "Saved as 'A003245'",
        PMR -> "Saved as PMR-26-27/9727 [Posted]"). Returns (number, full_text) or (None, '')."""
        end = _t.time() + timeout
        while _t.time() < end:
            try:
                w = win(refresh=True); texts = []
                for d in w.descendants(control_type="Text"):
                    try:
                        nm = (d.element_info.name or "").strip()
                        if nm: texts.append((d.rectangle(), nm))
                    except Exception: pass
                for rc, nm in texts:
                    if nm.lower().startswith("saved"):
                        row = sorted([(r.left, t) for r, t in texts
                                      if abs(r.top - rc.top) <= 8 and rc.left <= r.left <= rc.left + 700])
                        full = " ".join(t for _, t in row)
                        m = re.search(r"saved\s*as\s*'?([A-Za-z0-9][A-Za-z0-9/\-]*)", full, re.I)
                        if m: return m.group(1), full
            except Exception: pass
            _t.sleep(0.7)
        return None, ""

    def save_form():
        """Click the TOP-toolbar Save. CONFIRMED for the Add Jobs form: the toolbar Save is a Static
        text LABEL and the clickable floppy icon sits ~10px ABOVE it; several 'Save' labels can be
        on screen, and the lower ones only add a grid row -- so take the TOPMOST on-screen one."""
        w = win(refresh=True)
        saves = [d.rectangle() for d in onscreen(w, "Save")]
        if not saves:
            raise RuntimeError("no on-screen Save label found")
        top = min(saves, key=lambda rc: rc.top)
        mouse.click(coords=((top.left + top.right) // 2, top.top - 10)); _t.sleep(1.5)

    def post_form():
        """The voucher toolbar has NO Save: it is New | Post | Delete | Post &... | Print ... The
        label is a Text under its icon; take the exact 'Post' label (not 'Post &...')."""
        w = win(refresh=True)
        labs = [d.rectangle() for d in onscreen(w, "Post", "Text") if d.rectangle().top < 200]
        if not labs: raise RuntimeError("toolbar Post not found")
        top = min(labs, key=lambda rc: rc.top)
        mouse.click(coords=((top.left + top.right) // 2, top.top - 10)); _t.sleep(2.0)

    def dismiss_message(where):
        """PACT draws its own small message windows (an icon Button with an 'OK' Text under it).
        One left open blocks every later run, so clear it and log what it said."""
        try:
            w = win(refresh=True)
            for lab in onscreen(w, "OK", "Text") + onscreen(w, "Ok", "Text"):
                r = lab.rectangle(); msg = ""; p = lab; box = None
                for _ in range(6):
                    try: p = p.parent()
                    except Exception: break
                    try:
                        tx = [(x.element_info.name or "").strip() for x in p.descendants(control_type="Text")[:10]]
                        tx = [t for t in tx if t and t.lower() != "ok"]
                        if tx: msg = " | ".join(tx); box = p; break
                    except Exception: pass
                cx = (r.left + r.right) // 2
                btns = [b for b in (box or w).descendants(control_type="Button")
                        if b.rectangle().width() > 0 and b.rectangle().left - 4 <= cx <= b.rectangle().right + 4
                        and -6 <= r.top - b.rectangle().bottom <= 40]
                log("  PACT message (%s): %s -> OK" % (where, ascii(msg[:200])))
                if btns:
                    b = min(btns, key=lambda b: abs(r.top - b.rectangle().bottom))
                    try: b.invoke()
                    except Exception: b.click_input()
                else:
                    mouse.click(coords=(cx, r.top - 12))
                _t.sleep(1.0); return True
            return False
        except Exception as e:
            log("  message check failed:", e); return False

    def guard_prompts(where):
        """Answer any PACT Yes/No prompt with NO. CONFIRMED 2026-12-04 (runs 8-10): leaving the Doc
        No field pops "Info - Do you want Load Document?" INSIDE the main window; its question is
        not exposed to UI Automation, only the two labels are (Text 'Yes' at x656, 'No' at x699,
        same line, icon buttons just above). Yes would load an EXISTING voucher into the form, and
        the prompt opens with focus on Yes, so it is answered with the MOUSE on No. No is the safe
        answer to every PACT question the robot could trigger (don't load / save / delete)."""
        for _ in range(3):
            w = win(refresh=True)
            try:
                nob = [b for b in w.descendants(control_type="Button")
                       if (b.element_info.automation_id or "") == "PART_NoButton" and b.rectangle().width() > 0]
            except Exception: nob = []
            if nob:
                log("  PACT Yes/No prompt (%s) -> No" % where)
                q = nob[0].rectangle()
                mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); _t.sleep(1.5)
                continue
            yes = onscreen(w, "Yes", "Text"); no = onscreen(w, "No", "Text")
            pair = None
            for n_ in no:
                rn = n_.rectangle()
                for y_ in yes:
                    ry = y_.rectangle()
                    if abs(ry.top - rn.top) <= 6 and 0 < rn.left - ry.left < 140:
                        pair = rn; break
                if pair: break
            if not pair: return
            near = []
            try:
                for x in w.descendants(control_type="Text"):
                    r = x.rectangle(); nm = (x.element_info.name or "").strip()
                    if nm and nm not in ("Yes", "No") and pair.left - 450 < r.left < pair.right + 150                             and pair.top - 160 < r.top < pair.top:
                        near.append(nm)
            except Exception: pass
            log("  PACT Yes/No prompt (%s) near %r -> No" % (where, near[:4]))
            cx = (pair.left + pair.right) // 2
            mouse.click(coords=(cx, pair.top - 12)); _t.sleep(1.5)
        raise RuntimeError("a PACT Yes/No prompt would not go away (%s)" % where)

    def close_popups(where):
        """Close a Search / Link Info / Generate Batch Numbers window left open (recognised by a
        column of its grid) with its own Close button -- never Ok, never Save."""
        for header in ("BalQty", "Link Value", "Linked"):
            try:
                w = win(refresh=True); g = None
                for d in w.descendants(control_type="DataGrid"):
                    if d.rectangle().width() > 0 and any((h.element_info.name or "").strip() == header
                                                         for h in d.descendants(control_type="HeaderItem")):
                        g = d; break
                if g is None: continue
                box = g
                for _ in range(6):
                    p_ = box.parent(); r_ = p_.rectangle(); box = p_
                    if r_.width() >= 450 and r_.height() >= 250 and r_.top < g.rectangle().top - 30: break
                br = box.rectangle()
                cl = [t for t in box.descendants(control_type="Text") if (t.element_info.name or "").strip() == "Close"
                      and br.left <= t.rectangle().left <= br.right and br.top <= t.rectangle().top <= br.bottom]
                if cl:
                    q = cl[0].rectangle(); mouse.click(coords=((q.left + q.right) // 2, q.top - 12)); _t.sleep(1.5)
                    log("  closed a leftover %s window (%s)" % (header, where))
            except Exception as e:
                log("  close_popups(%s): %s" % (header, e))

    # ---------------- the flow ----------------
    def by_aid(aid):
        """Visible controls with this auto_id. PACT keeps INVISIBLE duplicates of the dialog's
        button ids (4 x 'MaximiseBtn6', only one on screen): clicking a 0x0 one does nothing,
        and the first visible one may belong to another panel -- CONFIRMED 2026-12-03, where a
        blind click on 'MaximiseBtn6' hit a control at x=1190, far outside the dialog."""
        return [d for d in win(refresh=True).descendants()
                if (d.element_info.automation_id or "") == aid and d.rectangle().width() > 0]

    def in_dialog(aid):
        """Visible controls with this auto_id that sit INSIDE the location dialog's rectangle."""
        dlg = by_aid(AID_LOC_DIALOG)
        if not dlg:
            raise RuntimeError("location dialog (%s) is not on screen" % AID_LOC_DIALOG)
        r = dlg[0].rectangle()
        out = []
        for d in by_aid(aid):
            q = d.rectangle()
            if r.left <= q.left <= r.right and r.top <= q.top <= r.bottom: out.append(d)
        if not out:
            raise RuntimeError("%r not found inside the location dialog" % aid)
        return out

    def click_above_label(el, gap=10, wait=3.0):
        """PACT ribbon buttons and Flows tiles are an ICON with the text LABEL underneath; clicking
        the label does nothing (confirmed twice: 'ok' in the log, no screen change). Click above."""
        q = el.rectangle()
        mouse.click(coords=((q.left + q.right) // 2, max(0, q.top - gap))); _t.sleep(wait)

    def find_tile(w):
        """A Flows tile has NO accessible name -- they are unnamed Buttons drawn in a grid, which is
        why searching by name never matches. Anchor on the group's header Text, take the Buttons
        below it, group them into rows by top, and index: Stock Issue Voucher is row 2, column 1."""
        # Only the dashboard PANEL header counts: the PRODUCTION ribbon (left selected by the PMR
        # robot) has its own "Production Process" group label up at y < 110.
        hdr = [d for d in onscreen(w, TILE_GROUP) if d.rectangle().top > 150]
        if not hdr:
            return None
        hr = hdr[0].rectangle()
        btns = []
        for d in w.descendants(control_type="Button"):
            try:
                q = d.rectangle()
                if q.width() <= 0 or q.height() <= 0: continue
                if not (hr.left - 10 <= q.left <= hr.left + 200): continue
                if q.top <= hr.bottom: continue
                btns.append(d)
            except Exception: pass
        if not btns:
            return None
        tops = sorted(set(b.rectangle().top for b in btns))
        if len(tops) < TILE_ROW:
            return None
        want = tops[TILE_ROW - 1]
        same = sorted([b for b in btns if b.rectangle().top == want], key=lambda b: b.rectangle().left)
        return same[TILE_COL - 1] if len(same) >= TILE_COL else None

    def open_stock_issue():
        """Open a FRESH Stock Issue Voucher, never depending on what was left on screen.
        Route from the operator's recording (2026-12-04):
            HOME ribbon -> Flows -> Production Process group -> tile 'Stock Issue Voucher'."""
        w = win(refresh=True)
        # If the Flows dashboard is already showing, go straight for the tile: clicking HOME or the
        # Flows button when we do not need to is what navigated AWAY from it in earlier runs.
        if find_tile(w) is None:
            # HOME ribbon: click its small header and CONFIRM the ribbon switched by seeing the
            # DashBoard group's "Flows" label (y < 110). CONFIRMED 2026-12-04 17:34: one click left
            # PROCUREMENT & SALES selected and the run went nowhere.
            def ribbon_flows():
                return [d for d in onscreen(win(refresh=True), FLOWS_BTN) if 40 < d.rectangle().top < 110]
            for how in range(3):
                if ribbon_flows(): break
                hdrs = [d for d in onscreen(win(refresh=True), RIBBON_TAB)
                        if d.rectangle().height() < 40 and d.rectangle().top < 40]
                if not hdrs: raise RuntimeError("ribbon tab %r not found" % RIBBON_TAB)
                h_ = hdrs[-1]
                try:
                    if how == 0: h_.click_input()
                    elif how == 1:
                        q = h_.rectangle(); mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2))
                    else:
                        e = h_
                        for _ in range(3):
                            if e.element_info.control_type == "TabItem":
                                e.iface_selection_item.Select(); break
                            e = e.parent()
                except Exception as ex:
                    log("  HOME select attempt %d: %s" % (how + 1, ex))
                _t.sleep(1.5)
            log("  HOME ribbon showing:", bool(ribbon_flows()))
            w = win(refresh=True)
            if find_tile(w) is None:
                # A Flows DOCUMENT tab in the strip under the ribbon (y < 150) is the reliable way
                # back; the ribbon's Flows button has never opened the dashboard under automation.
                strip = [d for d in onscreen(w, FLOWS_BTN) if d.rectangle().top < 150
                         and d.rectangle().top > 110]
                # A "Dash Board" side pane (items FG Approval / Flows) may be open on the left. Its
                # "Flows" item is clicked ON the text; clicking ABOVE it (the ribbon-button rule)
                # hits "FG Approval" (CONFIRMED 2026-12-04 17:29). The ribbon's Flows label sits
                # in the ribbon (top < 110) with its icon above it.
                allf = onscreen(w, FLOWS_BTN)
                pane = [d for d in allf if d.rectangle().left < 260 and d.rectangle().top > 150]
                ribbon = [d for d in allf if d.rectangle().top < 110]
                if strip:
                    q = strip[0].rectangle()
                    mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); _t.sleep(3.5)
                elif pane:
                    q = pane[0].rectangle()
                    mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); _t.sleep(3.5)
                elif ribbon:
                    # Press the ribbon button itself through UI Automation (pmr_agent's proven way):
                    # the Button whose box holds the label or sits just above it; mouse as fallback.
                    lr = ribbon[0].rectangle(); cx = (lr.left + lr.right) // 2
                    own = [b for b in win(refresh=True).descendants(control_type="Button")
                           if b.rectangle().width() > 0 and b.rectangle().left - 4 <= cx <= b.rectangle().right + 4
                           and (b.rectangle().top <= lr.top <= b.rectangle().bottom or 0 <= lr.top - b.rectangle().bottom <= 40)]
                    done_ = False
                    if own:
                        try: min(own, key=lambda b: abs(lr.top - b.rectangle().bottom)).invoke(); done_ = True; _t.sleep(4.0)
                        except Exception as ex: log("  Flows invoke failed:", ex)
                    if not done_: click_above_label(ribbon[0], wait=4.0)
                    log("  pressed ribbon Flows (%s)" % ("invoke" if done_ else "mouse"))
                else:
                    raise RuntimeError("%r not found (tab strip, Dash Board pane or ribbon)" % FLOWS_BTN)
                # The dashboard draws ~40 tiles and is slow; wait for one rather than failing early.
                for _i in range(8):
                    w = win(refresh=True)
                    if find_tile(w) is not None: break
                    _t.sleep(3.0)
        # The dashboard panels say "Loading . . ." for a while; a tile clicked before they finish
        # does nothing (CONFIRMED 2026-12-04 17:23, right after a PMR run). Wait them out.
        for _i in range(20):
            if not onscreen(win(refresh=True), "Loading . . .", "Text"): break
            _t.sleep(2.0)
        # Nothing below may type a single key until we KNOW the voucher is what is showing:
        # CONFIRMED 2026-12-04 14:47 -- after a PMR run the tile click left PACT on another
        # screen and the coordinate steps typed Item Group / date / narration into it.
        for attempt in range(2):
            tile = find_tile(win(refresh=True))
            if tile is None:
                raise RuntimeError("Flows tile not found: no Buttons under the %r header" % TILE_GROUP)
            q = tile.rectangle()
            mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); _t.sleep(5.0)
            for _i in range(6):
                if by_aid(AID_LOC_DIALOG) or on_voucher_form(): return
                _t.sleep(2.5)
            log("  tile click #%d opened nothing - %s" % (attempt + 1, "retrying" if attempt == 0 else "giving up"))
            if attempt == 0 and find_tile(win(refresh=True)) is None:
                raise RuntimeError("the tile click left the Flows dashboard - stopping (typed nothing)")
        raise RuntimeError("the Stock Issue Voucher did not open (no Voucher Prefix dialog, no voucher form)")

    def on_voucher_form():
        """True only when the Stock Issue Voucher FORM is the visible document: its big title
        'Stock Issue Voucher' (below the tab strip) and its line grid GrdBody are both on screen."""
        w = win(refresh=True)
        titles = [d for d in onscreen(w, "Stock Issue Voucher", "Text")
                  if 150 <= d.rectangle().top <= 230 and d.rectangle().left < 300]
        if not titles: return False
        try:
            return any((d.element_info.automation_id or "") == "GrdBody" and d.rectangle().width() > 0
                       for d in w.descendants(control_type="DataGrid"))
        except Exception:
            return False

    def require_voucher_form(where):
        if not on_voucher_form():
            raise RuntimeError("not on the Stock Issue Voucher form (%s) - typed nothing" % where)

    # The "Extra Fields" row: Location 0.0736 | Item Group 0.1999 | Production Date 0.3261, at
    # fy 0.5192. Addressed by position because the auto_ids there do not survive a PACT restart.
    EXTRA = {"row_y": 0.5192, "location_x": 0.0736, "item_group_x": 0.1999, "prod_date_x": 0.3261}

    def set_combo_at(fx, fy, text, wait=1.8):
        """An editable lookup addressed by position: click it, clear, TYPE (never paste -- the
        box's clipboard has come through empty before), let the list filter, Enter to commit."""
        x, y = _xy(fx, fy)
        mouse.click(coords=(x, y)); _t.sleep(0.5)
        send_keys("^a{BACKSPACE}"); _t.sleep(0.15)
        type_text(text); _t.sleep(wait)
        send_keys("{ENTER}"); _t.sleep(0.6)

    # Doc Date sits at fx 0.1999, fy 0.3084 (CONFIRMED). It is a ComboBox date picker, so an Edit
    # lookup on its auto_id times out -- click the cell and type, as the PMR agent does for dates.
    DATE_POS = (0.1999, 0.3084)

    def set_date_at(fx, fy, val):
        x, y = _xy(fx, fy)
        mouse.click(coords=(x, y)); _t.sleep(0.5)
        send_keys("^a{BACKSPACE}"); _t.sleep(0.15)
        send_keys(str(val), with_spaces=True); _t.sleep(0.3)
        send_keys("{TAB}"); _t.sleep(0.5)

    def combo_walk(c, target, limit=60):
        """Pick `target` in a PACT lookup combo `c` (a short list, e.g. Item Group's 12 entries):
        F4 opens it, then UP to the top and DOWN through it reading the combo's Edit until it
        shows the target (case-insensitive); Enter commits. Raises if the target is not there."""
        t = target.strip().upper()
        def read():
            try:
                eds = c.descendants(control_type="Edit")
                if eds:
                    v = eds[0].iface_value.CurrentValue
                    if v: return v.strip().upper()
            except Exception: pass
            try: return (c.window_text() or "").strip().upper()
            except Exception: return ""
        c.click_input(); _t.sleep(0.6)
        send_keys("{F4}"); _t.sleep(1.5)
        if read() != t:
            send_keys("{UP %d}" % limit); _t.sleep(0.8)
            seen = []; last = None; same = 0
            for _ in range(limit):
                v = read(); seen.append(v)
                if v == t: break
                if v == last:
                    same += 1
                    if same >= 3: break
                else: same = 0; last = v
                send_keys("{DOWN}"); _t.sleep(0.3)
            if read() != t:
                send_keys("{ESC}"); _t.sleep(0.5)
                raise RuntimeError("%r not in the list (saw %s)" % (target, sorted(set(seen))[:20]))
        send_keys("{ENTER}"); _t.sleep(1.0)
        log("  picked", repr(target), "->", repr(read()))

    def pick_location():
        """Fill the "Voucher Prefix" dialog and press Ok. It has TWO combos: Item Group (where the
        queued item_group goes -- Dry Store / Cold Store) and Location (Factory in the recording).
        The combos are editable lookups, so TYPE the value: the box's clipboard has come through
        empty before, and a paste that lands empty picks the list's first entry.
        TUNE: the auto_ids below were captured on the WRONG document on 2026-12-03 and must be
        re-captured on this dialog."""
        if not by_aid(AID_LOC_DIALOG):
            # PACT remembers the last Item Group / Location and opens the form straight away.
            # Set the ITEM GROUP on the Extra Fields row -- that is where Dry Store / Cold Store
            # belongs; Location is a separate field ("Factory") and must not be overwritten.
            # BY POSITION, not by auto_id: the 5697xx ids are generated per PACT session and were
            # already dead after one restart (CONFIRMED 2026-12-04: lookup timed out).
            require_voucher_form("before Item Group")
            log("  no Voucher Prefix dialog - setting Item Group on the form")
            set_combo_at(EXTRA["item_group_x"], EXTRA["row_y"], item_group)
            return
        # BOTH dialog lookups have auto_id '0': Item Group on the LEFT (rect 486,366), Location on
        # the RIGHT (726,366). Taking "the first one found" typed Dry Store into LOCATION, which
        # is not a valid location, so PACT refused Ok (CONFIRMED 2026-12-04, 4th supervised run).
        # Always take the leftmost; leave Location at its default (Factory).
        combos = sorted(in_dialog(AID_LOCATION), key=lambda d: d.rectangle().left)
        c = combos[0]
        log("  Item Group combo at", c.rectangle(), "(of %d)" % len(combos))
        # Typing into this lookup is unreliable (it worked on runs 5-6, was discarded on run 7):
        # open the list and arrow to the value, reading the combo's Edit as we go.
        combo_walk(c, item_group)
        in_dialog(AID_LOC_OK)[0].click_input(); _t.sleep(2.5)
        if by_aid(AID_LOC_DIALOG):
            raise RuntimeError("location dialog did not close after Ok (is %r a valid location?)" % item_group)

    def close_location_dialog():
        """Leave PACT as we found it if we bail out with the dialog still up. ESC does NOT dismiss
        it (CONFIRMED 2026-12-03) -- its Close button has to be clicked, from inside the dialog."""
        try:
            if by_aid(AID_LOC_DIALOG):
                in_dialog(AID_LOC_CLOSE)[0].click_input(); _t.sleep(1.5)
        except Exception as e:
            log("  could not close the location dialog:", e)

    def close_voucher_tabs(where, limit=20):
        """Close every 'Stock Issue Voucher' document tab in the strip under the ribbon. Each run
        opens a new voucher tab and none were ever closed: ~10 had piled up by 2026-12-04 evening
        and PACT had slowed (the Link list stopped dropping on the first click). Same way
        pmr_agent closes its PMR tabs: the tab's own 'X' button. A posted voucher closes at once;
        an unsaved draft asks to save -> No (this Administrator PACT is the robots' own, so a
        draft here is a failed or test run, already screenshotted). Never fails the run."""
        closed = stuck = 0
        try:
            for _ in range(limit):
                w = win(refresh=True)
                heads = sorted([d for d in onscreen(w, TILE_NAME, "Text") if 100 < d.rectangle().top < 150],
                               key=lambda d: d.rectangle().left)
                if not heads: break
                h = heads[0].rectangle()
                xs = [b for b in onscreen(w, "X", "Button")
                      if abs((b.rectangle().top + b.rectangle().bottom) // 2 - (h.top + h.bottom) // 2) <= 12
                      and h.left <= b.rectangle().left <= h.right + 80]
                if not xs:
                    log("  voucher tab at %s has no X button - leaving the rest (%s)" % (h, where)); break
                b = min(xs, key=lambda b: b.rectangle().left - h.right)
                q = b.rectangle(); mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2))
                _t.sleep(1.2)
                guard_prompts("closing a voucher tab")      # unsaved draft: "save?" -> No
                dismiss_message("closing a voucher tab")
                left = [d for d in onscreen(win(refresh=True), TILE_NAME, "Text") if 100 < d.rectangle().top < 150]
                if len(left) < len(heads):
                    closed += 1
                else:
                    stuck += 1
                    if stuck >= 2:
                        log("  a voucher tab would not close (%s)" % where); break
        except Exception as e:
            log("  close_voucher_tabs(%s): %s" % (where, e))
        log("  closed %d Stock Issue Voucher tab(s) (%s)" % (closed, where))
        return closed

    if req.get("closeTabsOnly"):
        # One-off clean-up request {"closeTabsOnly": true}: close leftover voucher tabs, nothing else.
        n_ = close_voucher_tabs("clean-up request")
        write_result("ok", None, [], note="closed %d Stock Issue Voucher tab(s)" % n_)
        return

    lines_out = []
    voucher_no = None
    try:
        log("stock issue: PMR %s, %s, %d line(s), date %s" % (pmr_no, item_group, len(rows), DMY))
        step("clear leftover prompts", lambda: (close_popups("start"), guard_prompts("start")))
        close_voucher_tabs("start")                  # earlier runs' vouchers slow PACT down
        step("open Stock Issue Voucher", open_stock_issue)
        step("Item Group = %s" % item_group, pick_location)
        # The new voucher opens with focus in Doc No, and LEAVING Doc No raises "Do you want Load
        # Document?" (CONFIRMED 2026-12-04, si_prompt_probe). Leave it now, on purpose, by clicking
        # the harmless Narration box, and answer No -- after that it does not come back.
        def _leave_docno():
            require_voucher_form("after the Voucher Prefix dialog")
            x, y = _xy(0.1347, 0.3880)
            mouse.click(coords=(x, y)); _t.sleep(1.5)
            guard_prompts("leaving Doc No")
        step("leave Doc No", _leave_docno)
        step("Doc Date = %s" % DMY,        lambda: (set_date_at(DATE_POS[0], DATE_POS[1], DMY), guard_prompts("date")))


        # ---- one grid row per queued line -------------------------------------------------
        # CONFIRMED 2026-12-04 (si_grid_probe.py on the box): the line grid is a real WPF DataGrid
        # (auto_id GrdBody). On the box screen it is only ~706 px wide, so every column right of
        # Units (Qty, BatchNo, ...) is OFF-SCREEN until the grid is scrolled sideways -- the fixed
        # GRID fractions above came from the operator's 1918-px screen and must NOT be clicked.
        # Rows are DataItems (virtualized; order them by the '#' cell). Cells are Custom elements
        # whose left/right match their column header's, and their text reads back through UIA.
        # Warehouse / Product Code are PACT lookup combos: TYPED TEXT IS DISCARDED (same as the PMR
        # form's Group and Batch Allocation combos). Open the list with F4 and move with arrow keys;
        # the cell's Edit shows the highlighted row's code, so we can read where we are. PgDn / End do
        # nothing; "{DOWN n}" works. The Product Code list (~2400 rows) is sorted ascending
        # (002, 50149, 50154, ..., FG0021, ...), so it is searched in strides of 200/40/8/1.
        def grid_el():
            g = [d for d in win(refresh=True).descendants(control_type="DataGrid")
                 if (d.element_info.automation_id or "") == "GrdBody"]
            if not g: raise RuntimeError("line grid (GrdBody) not found")
            return g[0]

        def header_rect(g, col):
            for d in g.descendants(control_type="HeaderItem"):
                if (d.element_info.name or "") == col:
                    r = d.rectangle()
                    if r.right - r.left < 400: return r
            raise RuntimeError("grid column %r not found" % col)

        def ctext(c):
            out = []
            for x in c.descendants():
                try:
                    ct = x.element_info.control_type
                    if ct == "Text" and (x.element_info.name or "").strip():
                        out.append(x.element_info.name.strip())
                    elif ct == "Edit":
                        v = x.iface_value.CurrentValue
                        if v and v.strip(): out.append(v.strip())
                except Exception: pass
            return out[0] if out else ""

        def grid_row(g, n):
            """The DataItem whose '#' cell reads n (1-based)."""
            for d in g.descendants(control_type="DataItem"):
                cs = [c for c in d.children() if c.element_info.control_type == "Custom"]
                if cs and ctext(cs[0]) == str(n): return d
            raise RuntimeError("grid row %d not found" % n)

        def grid_cell(n, col):
            g = grid_el(); hr = header_rect(g, col); row = grid_row(g, n)
            for c in row.descendants(control_type="Custom"):
                r = c.rectangle()
                if abs(r.left - hr.left) <= 3 and abs(r.right - hr.right) <= 3:
                    return g, c
            raise RuntimeError("row %d has no %r cell" % (n, col))

        def show_col(col):
            """Scroll the grid sideways until column `col` is fully inside the visible grid."""
            for _ in range(25):
                g = grid_el(); gr = g.rectangle(); hr = header_rect(g, col)
                if hr.left >= gr.left + 2 and hr.right <= gr.right - 20: return
                try:
                    sc = g.iface_scroll; hp = sc.CurrentHorizontalScrollPercent
                    step_ = 8.0 if hr.right > gr.right - 20 else -8.0
                    sc.SetScrollPercent(max(0.0, min(100.0, hp + step_)), -1); _t.sleep(0.4)
                except Exception as e:
                    raise RuntimeError("cannot scroll the grid to %r: %s" % (col, e))
            raise RuntimeError("column %r never came into view" % col)

        def scroll_home():
            try: grid_el().iface_scroll.SetScrollPercent(0.0, -1); _t.sleep(0.4)
            except Exception: pass

        def click_cell(n, col):
            guard_prompts("row %d %s" % (n, col))
            show_col(col)
            g, c = grid_cell(n, col); r = c.rectangle(); gr = g.rectangle()
            pt = ((r.left + r.right) // 2, (r.top + r.bottom) // 2)
            if not (gr.left < pt[0] < gr.right and gr.top < pt[1] < gr.bottom):
                raise RuntimeError("row %d %r cell is not visible (%s)" % (n, col, r))
            mouse.click(coords=pt); _t.sleep(0.8)
            return pt

        def cell_editor(n, col):
            """Put the cell into edit mode and return its Edit element (retrying the click / F2)."""
            pt = click_cell(n, col)
            for how in ("look", "click", "f2"):
                guard_prompts("row %d %s edit" % (n, col))
                if how == "click": mouse.click(coords=pt); _t.sleep(0.8)
                if how == "f2": send_keys("{F2}"); _t.sleep(0.8)
                _, c = grid_cell(n, col)
                eds = c.descendants(control_type="Edit")
                if eds: return eds[0]
            raise RuntimeError("row %d %r cell would not enter edit mode" % (n, col))

        def cell_value(n, col):
            show_col(col)
            _, c = grid_cell(n, col)
            return ctext(c)

        def pick_from_list(n, col, target, sorted_list):
            """Open the lookup list of row n's `col` cell and walk it to `target` (case-insensitive).
            sorted_list: stride search; otherwise a one-row-at-a-time walk (short lists)."""
            ed = cell_editor(n, col)
            def raw():
                try: return (ed.iface_value.CurrentValue or "").strip().upper()
                except Exception: return ""
            # A BLANK value shows up after running past the last row (CONFIRMED in probes and run
            # 11), so for the stride search a blank counts as "beyond everything" -> step back.
            def k():
                v = raw()
                return v if (v or not sorted_list) else "￿"
            t = target.strip().upper()
            send_keys("{F4}"); _t.sleep(2.5)
            trail = []
            if sorted_list:
                # From the unselected state UP lands on the LAST row (SF / RM codes live near the
                # end of the ~2400-row list); fall back to the first row if it does not.
                send_keys("{UP}"); _t.sleep(0.8)
                trail.append("start-up:%s" % (raw() or "''"))
                if not raw():
                    send_keys("{DOWN}"); _t.sleep(0.8); trail.append("start-down:%s" % (raw() or "''"))
            else:
                # Short lists (Warehouse, 16 rows): go to the TOP first -- a line that already shows
                # "Dry Store" would otherwise start below "De-Canting Area" and never reach it.
                send_keys("{UP 40}"); _t.sleep(0.8)
            def move(key, n_):
                before = k(); send_keys("{%s %d}" % (key, n_)); _t.sleep(0.8 + n_ * 0.01)
                for _w in range(5):                 # a blank can be the list still scrolling
                    if raw(): break                 # (19:30: two blank reads ended the walk)
                    _t.sleep(1.0)
                after = k(); trail.append("%s%d:%s" % (key[0], n_, raw() or "''"))
                return after != before
            if sorted_list:
                for n_ in (100, 20, 4, 1):
                    while k() < t:
                        if not move("DOWN", n_): break
                    while k() > t and n_ > 1:
                        if not move("UP", n_): break
                    if k() == t: break
                while k() > t:
                    if not move("UP", 1): break
            else:
                for _ in range(300):
                    if k() == t: break
                    if move("DOWN", 1): continue
                    if raw(): break                  # same non-blank value: end of the list
                    # Still blank after the waits: give the list more time WITHOUT pressing again
                    # (another DOWN could skip past the target).
                    for _w in range(6):
                        _t.sleep(1.5)
                        if raw(): break
                    if not raw() or k() == t: break
            got = raw()
            if trail: log("    %s seek: %s" % (col, " ".join(trail[-40:])))
            if got != t:
                send_keys("{ESC}"); _t.sleep(0.6)
                raise RuntimeError("%r not found in the %s list (stopped at %r)" % (target, col, got))
            send_keys("{ENTER}"); _t.sleep(1.5)
            shown = cell_value(n, col).upper()
            if shown != t:
                raise RuntimeError("%s shows %r after picking %r" % (col, shown, target))

        def type_cell(n, col, text):
            click_cell(n, col)
            send_keys("{F2}"); _t.sleep(0.3)
            send_keys("^a{BACKSPACE}"); _t.sleep(0.1)
            type_text(text); _t.sleep(0.3)
            send_keys("{TAB}"); _t.sleep(0.8)

        def same_number(a, b):
            try: return abs(float(str(a).replace(",", "")) - float(str(b).replace(",", ""))) < 1e-6
            except Exception: return False

        def fill_row(i, code, batch, q, warehouse):
            n = i + 1
            scroll_home()
            if warehouse:
                try:
                    pick_from_list(n, "Warehouse", warehouse, sorted_list=False)
                    log("    warehouse =", warehouse)
                except RuntimeError as e:
                    log("    warehouse not set (%s) - PACT default stands" % e)
            pick_from_list(n, "Product Code", code, sorted_list=True)
            log("    product =", code, "/", cell_value(n, "Product Name"))
            type_cell(n, "Qty", q)
            got_q = cell_value(n, "Qty")
            if not same_number(got_q, q):
                raise RuntimeError("Qty shows %r, wanted %s" % (got_q, q))
            if batch:
                try:
                    pick_from_list(n, "BatchNo", batch, sorted_list=False)
                except RuntimeError as e:
                    # Not a lookup after all? Then it is a text cell: type it and read it back.
                    log("    BatchNo list pick failed (%s) - typing it" % e)
                    type_cell(n, "BatchNo", batch)
                got_b = cell_value(n, "BatchNo")
                if got_b.upper() != batch.upper():
                    raise RuntimeError("BatchNo shows %r, wanted %s" % (got_b, batch))
            if NOSAVE:
                shot("stock_issue_row%d" % n)
            scroll_home()

        # ================== THE OPERATOR'S WAY (recording 2026-12-04 16:16) ==================
        # Lines are NOT typed product by product. The voucher is LINKED to the PMR and PACT fills
        # the lines itself:  Link = "Production Material Request" -> Pending List [Open] -> Search
        # window: tick the PMR -> Ok -> "Link Info": tick the lines -> Ok -> the grid fills
        # (Warehouse, Stage, Product, PMR Qty, Qty = PMR Qty). Then per line: click Qty, type the
        # quantity, ENTER -> "Generate Batch Numbers" popup: quantity on the batch's row, footer
        # "Added: Batch Numbers X of Y", Save. Finally toolbar Post -> "Saved as SIP-26-27/nnnn".
        # Only the SCANNED materials are ticked in Link Info (partial posting).
        def dump(tag):
            """Every visible element with its rect -> logs/si_dump_<tag>.txt (for tuning)."""
            try:
                w = win(refresh=True); n_ = 0
                with open(os.path.join(HERE, "logs", "si_dump_%s.txt" % tag), "w", encoding="utf-8") as f:
                    for d in w.descendants():
                        try:
                            e = d.element_info; q = d.rectangle()
                            if q.width() <= 0 or q.height() <= 0: continue
                            f.write("%-13s aid=%-24s rect=%d,%d,%d,%d name=%s\n" % (
                                e.control_type, (e.automation_id or "")[:24], q.left, q.top, q.right, q.bottom,
                                (e.name or "")[:80]))
                            n_ += 1
                        except Exception: pass
                log("  dump %s: %d elements" % (tag, n_))
            except Exception as e:
                log("  dump %s failed: %s" % (tag, e))

        def popup(title, timeout=15):
            """The container of a PACT popup titled `title` (its title is a Text): the smallest
            ancestor of the title that is a real panel (>= 300x150)."""
            end_ = _t.time() + timeout
            while _t.time() < end_:
                w = win(refresh=True)
                for tt in onscreen(w, title, "Text"):
                    p_ = tt
                    for _ in range(8):
                        try: p_ = p_.parent()
                        except Exception: break
                        try:
                            r = p_.rectangle()
                            if r.width() >= 300 and r.height() >= 150: return p_
                        except Exception: pass
                _t.sleep(0.8)
            return None

        def grid_with(header, timeout=20):
            """The visible DataGrid that has a column named `header` (identifies a popup reliably)."""
            end_ = _t.time() + timeout
            while _t.time() < end_:
                for d in win(refresh=True).descendants(control_type="DataGrid"):
                    try:
                        if d.rectangle().width() > 0 and any((h.element_info.name or "").strip() == header
                                                             for h in d.descendants(control_type="HeaderItem")):
                            return d
                    except Exception: pass
                _t.sleep(1.0)
            return None

        def popup_of(grid):
            box = grid
            for _ in range(6):
                try:
                    p_ = box.parent(); r_ = p_.rectangle(); box = p_
                    if r_.width() >= 450 and r_.height() >= 250 and r_.top < grid.rectangle().top - 30: break
                except Exception: break
            return box

        def inside(r, box):
            return box.left <= r.left and r.right <= box.right + 2 and box.top <= r.top and r.bottom <= box.bottom + 2

        def click_icon_label(box, label):
            """PACT toolbar/popup buttons are an icon with a Text label under it: click just above."""
            br = box.rectangle()
            labs = [d for d in box.descendants(control_type="Text")
                    if (d.element_info.name or "").strip() == label and d.rectangle().width() > 0
                    and inside(d.rectangle(), br)]
            if not labs: raise RuntimeError("no %r button in this window" % label)
            q = min(labs, key=lambda d: d.rectangle().top).rectangle()
            mouse.click(coords=((q.left + q.right) // 2, q.top - 12)); _t.sleep(1.5)

        def row_texts(item):
            return [x for x in (ctext(c) for c in item.children()) if x]

        def tick_row(item, what):
            cbs = item.descendants(control_type="CheckBox")
            if cbs:
                cb = cbs[0]
                try:
                    if cb.iface_toggle.CurrentToggleState == 1: return
                except Exception: pass
                q = cb.rectangle(); mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); _t.sleep(0.6)
                try:
                    if cb.iface_toggle.CurrentToggleState != 1:
                        raise RuntimeError("could not tick %s" % what)
                except RuntimeError: raise
                except Exception: pass
                return
            raise RuntimeError("no checkbox on the %s row" % what)

        pmr_doc = pmr_no if pmr_no.upper().startswith("PMR") else "PMR-" + pmr_no

        def link_pmr():
            combos = [d for d in win(refresh=True).descendants(control_type="ComboBox")
                      if (d.element_info.automation_id or "") == AID_LINK_DOC and d.rectangle().width() > 0]
            if not combos: raise RuntimeError("Link combo (%s) not found" % AID_LINK_DOC)
            # The Link drop-down is NOT editable (no Edit to read, CONFIRMED 17:39): open it and
            # click the entry's own text, then confirm the combo now shows it.
            want_ = "Production Material Request"
            c = combos[0]; cr = c.rectangle()
            def shows():
                try:
                    if any((x.element_info.name or "").strip() == want_ for x in c.descendants(control_type="Text")): return True
                except Exception: pass
                try:
                    if (c.window_text() or "").strip() == want_: return True
                except Exception: pass
                try:
                    return (c.iface_value.CurrentValue or "").strip() == want_
                except Exception: return False
            if not shows():
                # 2026-12-04 19:15 (job 4, ~10 voucher tabs open) the list did not drop on the first
                # click: retry -- wait longer, then close it and click the arrow again.
                opts = []
                for attempt in range(3):
                    if attempt: guard_prompts("Link retry"); c = [d for d in win(refresh=True).descendants(control_type="ComboBox")
                                  if (d.element_info.automation_id or "") == AID_LINK_DOC and d.rectangle().width() > 0][0]; cr = c.rectangle()
                    x_ = cr.right - 10 if attempt == 2 else (cr.left + cr.right) // 2
                    mouse.click(coords=(x_, (cr.top + cr.bottom) // 2))
                    t_end = _t.time() + 1.2 + 2.0 * attempt
                    while True:
                        _t.sleep(0.6)
                        opts = [d for d in onscreen(win(refresh=True), want_, "Text") if d.rectangle().top >= cr.bottom - 2]
                        if opts or _t.time() > t_end: break
                    if opts: break
                    log("    Link list did not open (try %d)" % (attempt + 1))
                    send_keys("{ESC}"); _t.sleep(1.0)
                if not opts:
                    dump("link_list")
                    raise RuntimeError("%r is not offered in the Link list" % want_)
                q = opts[0].rectangle(); mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); _t.sleep(1.5)
            if not shows():
                dump("link_after")
                raise RuntimeError("Link does not show %r after picking it" % want_)
            log("    Link =", want_)
            guard_prompts("after Link")
            # The operator clicks the blue "Pending List" LINK (it opens the Search window);
            # "[Open]" only expands the small list (CONFIRMED 2026-12-04 18:01).
            pls = [d for d in onscreen(win(refresh=True), "Pending List", "Text") if d.rectangle().top < 320]
            if not pls: raise RuntimeError("Pending List link not found")
            q = pls[0].rectangle(); mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2))
            # The real Search window is recognised by its grid's "Linked" column; a plain "Search"
            # label already sits on the form (CONFIRMED 17:46 -- matching the title found that).
            sgrid = None
            for _ in range(25):
                w = win(refresh=True)
                for d in w.descendants(control_type="DataGrid"):
                    try:
                        if d.rectangle().width() > 0 and any((h.element_info.name or "").strip() == "Linked"
                                                             for h in d.descendants(control_type="HeaderItem")):
                            sgrid = d; break
                    except Exception: pass
                if sgrid is not None: break
                _t.sleep(1.0)
            if sgrid is None: dump("no_search"); raise RuntimeError("the PMR Search window did not open")
            box = sgrid
            for _ in range(6):
                try:
                    p_ = box.parent(); r_ = p_.rectangle()
                    box = p_
                    if r_.width() >= 450 and r_.height() >= 300 and r_.top < sgrid.rectangle().top - 40: break
                except Exception: break
            if NOSAVE: dump("search")
            br = box.rectangle(); gtop = sgrid.rectangle().top
            eds = sorted([e for e in box.descendants(control_type="Edit")
                          if e.rectangle().width() > 80 and inside(e.rectangle(), br) and e.rectangle().bottom <= gtop],
                         key=lambda e: -e.rectangle().left)
            if eds:                                  # the free-text search box, right of "Contains"
                q = eds[0].rectangle()
                mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); _t.sleep(0.4)
                send_keys("^a{BACKSPACE}"); type_text(pmr_no); send_keys("{ENTER}"); _t.sleep(3.0)
                log("    searched %r in the PMR list" % pmr_no)
                # With one match, Enter PICKS the PMR and Link Info opens straight away
                # (CONFIRMED 2026-12-04 18:06) -- then there is nothing to tick here.
                if grid_with("Link Value", timeout=6) is not None:
                    log("    linked", pmr_doc, "(Enter picked it)")
                    return
            hit = None
            for _ in range(3):
                for it in sgrid.descendants(control_type="DataItem"):
                    if any(t.upper() == pmr_doc.upper() for t in row_texts(it)): hit = it; break
                if hit: break
                _t.sleep(2.0)
            if hit is None: dump("search_nohit"); raise RuntimeError("%s is not in the Pending List" % pmr_doc)
            tick_row(hit, pmr_doc)
            click_icon_label(box, "Ok")
            log("    linked", pmr_doc)

        # The scanned lines, grouped by material: total qty and its batches.
        want = {}
        for l in rows:
            code = str(l.get("materialCode") or "").strip().upper()
            if not code: continue
            g = want.setdefault(code, {"qty": 0.0, "batches": [], "warehouse": ""})
            q_ = float(qty(l.get("qty")))
            g["qty"] += q_
            g["batches"].append((str(l.get("batchCode") or "").strip(), q_))
            if not g["warehouse"]:
                g["warehouse"] = str(l.get("warehouse") or "").strip()

        _inv = {}
        def batch_stores(code, bcode):
            """{warehouse: qty} holding this batch, from the same stock feed the app scans against
            (/api/inventory). Used when the app did not send the batch's warehouse."""
            if "rows" not in _inv:
                try:
                    import urllib.request
                    raw_ = urllib.request.urlopen("https://opsdashboard.sukhnafoods.com/api/inventory", timeout=60).read()
                    d_ = json.loads(raw_.decode("utf-8"))
                    _inv["rows"] = d_.get("data") if isinstance(d_.get("data"), list) else next((v for v in d_.values() if isinstance(v, list)), [])
                except Exception as e:
                    log("    stock feed unavailable:", e); _inv["rows"] = []
            out = {}
            for r_ in _inv["rows"]:
                try:
                    if str(r_.get("code", "")).upper() == code.upper() and str(r_.get("batch", "")).upper() == bcode.upper():
                        wh = str(r_.get("warehouse") or "").strip()
                        if wh and wh != "-": out[wh] = out.get(wh, 0.0) + float(r_.get("qty") or 0)
                except Exception: pass
            return out

        def choose_store(n, code, g):
            """The warehouse the line must issue from: the store that holds the scanned batch
            (user decision 2026-12-04: "use its warehouse"). Keeps the PMR's own store when the
            batch is there in enough quantity."""
            current = cell_value(n, "Warehouse").strip()
            if g.get("warehouse"):
                return current, g["warehouse"]
            bcode, bq = g["batches"][0]
            stores = batch_stores(code, bcode)
            log("    %s %s held in: %s (line shows %r)" % (code, bcode, stores, current))
            if not stores: return current, current
            if current and stores.get(current, 0) >= g["qty"] - 1e-6: return current, current
            enough = {w: q for w, q in stores.items() if q >= g["qty"] - 1e-6}
            pool = enough or stores
            return current, max(pool, key=pool.get)

        def pick_link_lines():
            lgrid = grid_with("Link Value")
            if lgrid is None: dump("no_linkinfo"); raise RuntimeError("Link Info did not open")
            box = popup_of(lgrid)
            if NOSAVE: dump("linkinfo")
            found = set()
            for _scroll in range(15):
                for it in box.descendants(control_type="DataItem"):
                    tx = [t.upper() for t in row_texts(it)]
                    for code in want:
                        if code in tx and code not in found:
                            tick_row(it, code); found.add(code); log("    ticked", code, tx[:8])
                if found >= set(want): break
                try:
                    gr = [d for d in box.descendants(control_type="DataGrid")][0]
                    sc = gr.iface_scroll
                    if sc.CurrentVerticalScrollPercent >= 99.5: break
                    sc.SetScrollPercent(-1, min(100.0, sc.CurrentVerticalScrollPercent + 25)); _t.sleep(0.8)
                except Exception: break
            missing = set(want) - found
            if missing:
                dump("linkinfo_missing")
                raise RuntimeError("PMR %s has no line for %s" % (pmr_doc, ", ".join(sorted(missing))))
            click_icon_label(box, "Ok")
            _t.sleep(2.5)

        def grid_codes():
            g = grid_el(); hr = header_rect(g, "Product Code"); out = {}
            for it in g.descendants(control_type="DataItem"):
                cs = [c for c in it.children() if c.element_info.control_type == "Custom"]
                if not cs: continue
                try: n = int((ctext(cs[0]) or "").strip())
                except Exception: continue
                for c in it.descendants(control_type="Custom"):
                    r = c.rectangle()
                    if abs(r.left - hr.left) <= 3 and abs(r.right - hr.right) <= 3:
                        v = ctext(c).upper()
                        if v: out.setdefault(v, []).append(n)
            return out

        def batch_lines(n, code, total, batches):
            g_ = want[code]
            current, store = choose_store(n, code, g_)
            if store and store.upper() != current.upper():
                if len(batches) > 1:
                    raise RuntimeError("%s: batches from more than one store are not handled" % code)
                log("    line %d: switching Warehouse %r -> %r (where %s is)" % (n, current, store, batches[0][0]))
                pick_from_list(n, "Warehouse", store, sorted_list=False)
                still = cell_value(n, "Product Code").upper()
                if still != code.upper():
                    raise RuntimeError("changing the Warehouse cleared line %d (Product Code now %r)" % (n, still))
                scroll_home()
            show_col("Qty")
            pt = click_cell(n, "Qty")
            mouse.click(coords=pt); _t.sleep(0.6)            # second click: edit mode (operator's way)
            send_keys("^a{BACKSPACE}"); _t.sleep(0.1)
            type_text(("%f" % total).rstrip("0").rstrip(".")); _t.sleep(0.3)
            send_keys("{ENTER}")                               # opens "Generate Batch Numbers"
            bgrid = grid_with("BalQty", timeout=12)
            if bgrid is None: dump("no_batchpopup_%d" % n); raise RuntimeError("Enter on Qty did not open Generate Batch Numbers")
            box = popup_of(bgrid)
            if NOSAVE and n == 1: dump("batchpopup")
            br = box.rectangle()
            qh = [d.rectangle() for d in box.descendants(control_type="HeaderItem")
                  if (d.element_info.name or "").strip() == "Quantity" and inside(d.rectangle(), br)]
            if not qh: dump("batch_noqtycol"); raise RuntimeError("no Quantity column in Generate Batch Numbers")
            qh = qh[0]
            def footer(b):
                return [(d.element_info.name or "") for d in b.descendants(control_type="Text")
                        if (d.element_info.name or "").strip().lower().startswith("added")]
            def footer_ok(b, tot):
                f_ = footer(b)
                m_ = re.search(r"([\d,\.]+)\s+of\s+([\d,\.]+)", f_[0] if f_ else "")
                return bool(m_) and same_number(m_.group(1), tot) and same_number(m_.group(2), tot)
            def scan_box(b, bcode):
                br_ = b.rectangle()
                labs = [t.rectangle() for t in b.descendants(control_type="Text")
                        if (t.element_info.name or "").strip() == "Scan Batch" and inside(t.rectangle(), br_)]
                if not labs: log("    no Scan Batch box"); return
                lr = labs[0]
                eds = [e for e in b.descendants(control_type="Edit")
                       if abs(e.rectangle().top - lr.top) <= 12 and e.rectangle().left > lr.left]
                if not eds: log("    no Scan Batch edit"); return
                q = eds[0].rectangle()
                mouse.click(coords=((q.left + q.right) // 2, (q.top + q.bottom) // 2)); _t.sleep(0.4)
                send_keys("^a{BACKSPACE}"); type_text(bcode); _t.sleep(0.3); send_keys("{ENTER}"); _t.sleep(2.0)
                log("    scanned %s into Scan Batch -> %s" % (bcode, footer(b)[:1]))
            def combo_texts(it):
                """The Batch Number cell is a ComboBox whose text is not a Text element (CONFIRMED
                18:13): try every UIA way of reading it."""
                out = []
                for cb in it.descendants(control_type="ComboBox"):
                    for get in (lambda: cb.iface_value.CurrentValue,
                                lambda: cb.selected_text(),
                                lambda: cb.window_text(),
                                lambda: " ".join((x.element_info.name or "") for x in cb.descendants())):
                        try:
                            v = get()
                            if v and str(v).strip(): out.append(str(v).strip())
                        except Exception: pass
                return out
            def doc_date_of(bc):
                m = re.search(r"/(\d{2})(\d{2})(\d{2})\d{2}$", bc)
                return "%s/%s/20%s" % m.groups() if m else None
            items_ = [it for it in bgrid.descendants(control_type="DataItem") if it.rectangle().height() > 0]
            scanned = False
            if len(batches) == 1:
                # The operator's way FIRST: scan the label "<code>_<batch>_<qty>" into Scan Batch
                # (CONFIRMED 18:33). It needs no row match -- and rows cannot always be matched:
                # decanted lots carry the decanting voucher's Doc Date, not the batch-code date
                # (job 4, De-Canting Area, 2026-12-04 19:23).
                bcode0, bq0 = batches[0]
                qs0 = ("%f" % bq0).rstrip("0").rstrip(".")
                for label in ("%s_%s_%s" % (code, bcode0, qs0), "%s_%s" % (code, bcode0)):
                    scan_box(box, label)
                    if footer_ok(box, total): scanned = True; break
                if not scanned: log("    Scan Batch did not allocate - looking for the row to type into")
            for bcode, bq in ([] if scanned else batches):
                row = None
                for it in items_:
                    tx = [t.upper() for t in row_texts(it)] + [t.upper() for t in combo_texts(it)]
                    if any(bcode.upper() in t for t in tx): row = it; break
                if row is None:
                    # Fallback: our batch code ends DDMMYY+NN = the receipt date, shown as Doc Date.
                    dd = doc_date_of(bcode)
                    same = [it for it in items_ if dd and dd in row_texts(it)]
                    log("    batch %s: combo reads %s; rows with Doc Date %s: %d"
                        % (bcode, [combo_texts(it)[:2] for it in items_[:2]], dd, len(same)))
                    if len(same) == 1: row = same[0]
                    elif len(same) > 1:
                        dump("batch_ambiguous")
                        raise RuntimeError("%d batches of %s received on %s - cannot tell which is %s" % (len(same), code, dd, bcode))
                if row is None: dump("batch_missing"); raise RuntimeError("batch %s is not offered for %s" % (bcode, code))
                cell = None
                for c in row.descendants(control_type="Custom"):
                    r = c.rectangle()
                    if abs(r.left - qh.left) <= 3 and abs(r.right - qh.right) <= 3: cell = r; break
                if cell is None: raise RuntimeError("no Quantity cell on batch row %s" % bcode)
                cpt = ((cell.left + cell.right) // 2, (cell.top + cell.bottom) // 2)
                # Typing into the Quantity cell: a single click did not open it (CONFIRMED 18:20).
                mouse.double_click(coords=cpt); _t.sleep(0.6)
                send_keys("^a{BACKSPACE}"); type_text(("%f" % bq).rstrip("0").rstrip(".")); _t.sleep(0.3)
                send_keys("{ENTER}"); _t.sleep(1.2)
            foot = footer(box)
            log("    batch popup:", foot[:1])
            m = re.search(r"([\d,\.]+)\s+of\s+([\d,\.]+)", foot[0] if foot else "")
            if not m or not same_number(m.group(1), total) or not same_number(m.group(2), total):
                if NOSAVE: shot("stock_issue_batch_row%d" % n)
                raise RuntimeError("batch popup says %r, wanted %s of %s" % (foot[:1], total, total))
            if NOSAVE: shot("stock_issue_batch_row%d" % n)
            click_icon_label(box, "Save")
            if grid_with("BalQty", timeout=3) is not None:
                raise RuntimeError("Generate Batch Numbers did not close after Save")
            got = cell_value(n, "Qty")
            if not same_number(got, total): raise RuntimeError("Qty shows %r, wanted %s" % (got, total))

        step("Link = Production Material Request, tick %s" % pmr_doc, link_pmr)
        step("Link Info: tick %s" % ", ".join(sorted(want)), pick_link_lines)
        codes = grid_codes()
        log("    grid lines:", codes)
        extra = set(codes) - set(want)
        if extra: raise RuntimeError("the grid has lines we did not ask for: %s" % ", ".join(sorted(extra)))
        for code, g in want.items():
            rows_ = codes.get(code) or []
            if len(rows_) != 1:
                raise RuntimeError("%s is on %d grid lines (%s) - only one line per material is handled"
                                   % (code, len(rows_), rows_))
            step("line %d: %s x %s (%s)" % (rows_[0], code, g["qty"], ", ".join("%s=%s" % b for b in g["batches"])),
                 lambda n=rows_[0], code=code, g=g: batch_lines(n, code, g["qty"], g["batches"]))
            for bcode, bq in g["batches"]:
                lines_out.append({"materialCode": code, "batchCode": bcode, "qty": bq, "filled": True})

        # What PACT thinks it owes (PMR Qty) vs what we typed (Qty) is visible in the grid; a
        # mismatch means the wrong row bound, so the supervised run must eyeball it before Save.

        # Narration goes in LAST: linking the PMR clears it (CONFIRMED 18:35).
        # Narration (fx 0.1347, fy 0.3880, a plain text box) carries the PMR number, so every
        # voucher this robot makes can be traced back to its PMR and its app challan from PACT.
        if pmr_no:
            note_txt = "App challan - PMR %s" % pmr_no
            def _narr():
                x, y = _xy(0.1347, 0.3880)
                mouse.click(coords=(x, y)); _t.sleep(0.4)
                send_keys("^a{BACKSPACE}"); _t.sleep(0.1)
                type_text(note_txt); _t.sleep(0.4)
                # NO {TAB} here: it wraps focus round to Doc No, and leaving Doc No makes PACT ask
                # "Do you want Load Document?" (CONFIRMED 2026-12-04, run 8 -- Yes would open an
                # EXISTING voucher). Focus stays in Narration; the grid click leaves it harmlessly.
            step("Narration = %s" % note_txt, _narr)

        shot("stock_issue_filled")
        if NOSAVE:
            write_result("error", None, lines_out, note="SI_NOSAVE=1: form filled, Save skipped (nothing posted)")
            return
        if not ARM_POST:
            write_result("error", None, lines_out,
                         note="form filled; Save skipped because C:\\pact\\ARM_SI_POST is absent")
            return

        step("Post", post_form)
        voucher_no, full = saved_banner()
        if voucher_no:
            ledger_put(dedupe, voucher_no)                  # record BEFORE anything else can fail
            log("saved:", full)
        dismiss_message("after Save")
        if not voucher_no:
            shot("stock_issue_no_number")
            write_result("error", None, lines_out,
                         note="Post clicked but no 'Saved as' number read - CHECK PACT before re-queueing")
            return
        write_result("ok", voucher_no, lines_out, note=full[:400])
        close_voucher_tabs("after Post")             # the posted voucher closes without a prompt
    except DesktopLocked as e:
        close_location_dialog()
        write_result("retry", voucher_no, lines_out, note="PACT desktop locked: %s" % e)
    except Exception as e:
        shot("stock_issue_fail")
        close_popups("after failure")
        close_location_dialog()      # a modal dialog left open blocks every other robot
        write_result("error", voucher_no, lines_out, note="%s: %s" % (type(e).__name__, e))

# ---------------------------------------------------------------- main
def main():
    try:                                    # connecting to the box sends Ctrl+C to this window
        import signal; signal.signal(signal.SIGINT, signal.SIG_IGN)
    except Exception: pass
    if len(sys.argv) < 2:
        write_result("error", None, [], note="no request file"); return
    req = json.load(open(sys.argv[1], encoding="utf-8"))
    log("request: PMR %s, %d lines, live=%s, arm_post=%s"
        % (req.get("pmrNo"), len(req.get("lines") or []), LIVE, ARM_POST))
    try:
        if LIVE and os.environ.get("SI_TAKE_LOCK") == "1":
            # Launched directly (supervised test task), NOT by stock_issue_watcher -- which already
            # holds PACT_UI_BUSY for the agent. Take the lock ourselves so a PMR or dispatch robot
            # and this run never drive PACT at the same time (2026-12-04: a test started while
            # pmr_agent was mid-job and had to be stopped).
            sys.path.insert(0, HERE)
            import pact_lock
            with pact_lock.pact_ui(log, "stock issue (direct)", max_wait=60 * 60) as got:
                if not got:
                    write_result("retry", None, [], note="PACT stayed busy for an hour"); return
                live_run(req)
        else:
            (live_run if LIVE else dry_run)(req)
    except Exception as e:
        write_result("error", None, [], note="%s: %s" % (type(e).__name__, e))

if __name__ == "__main__":
    main()
