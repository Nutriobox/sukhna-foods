#!/usr/bin/env python3
# pmr_agent.py  -- posts ONE production submission (Job voucher + N batch PMRs) into PACT.
#
#   python pmr_agent.py pmr_request.json   ->  writes pmr_result.json
#
# Request (from the watcher's payload):
#   { "group": {"productionDate":"2026-11-15","createdBy":"..."},
#     "jobs":  [ {"bomCode","bomName","docName","batches","isPack","parentBomCode"} ],
#     "pmrs":  [ {"jobBomCode","batchNo","bomCode","bomName",
#                 "lines":[{"materialCode","materialName","qty","uom","stage"}]} ] }
#
# Result:
#   { "status":"ok|partial|error",
#     "jobs":[{"bomCode","docName","jobNo"}],
#     "pmrs":[{"jobBomCode","batchNo","pmrNo"}],
#     "note":"..." }
#
# MODES (both gated; nothing posts to PACT unless BOTH are set):
#   - default / PMR_LIVE unset  -> DRY RUN: assigns placeholder numbers, no PACT. Use
#     this to validate the Supabase -> watcher -> writeback loop end to end.
#   - PMR_LIVE=1                 -> drives PACT.VIEW.exe via pywinauto.
#
# The PACT UI steps below are transcribed from the PSR recording of the manual flow
# (Add Cost Center job -> Pending List -> Stage 1/2 Select All -> per-batch qty -> Post).
# They MUST be tuned on the box during the first supervised run — reuse the proven
# helpers already in pact_agent.py (set_combo, pick_list_item, read_doc_no, cmd_post,
# _write_result) wherever marked TUNE.

import os, sys, json, time, datetime, re

HERE = os.path.dirname(os.path.abspath(__file__))
RESULT_FILE = os.path.join(HERE, "pmr_result.json")
LIVE = os.environ.get("PMR_LIVE") == "1"
# Tuning safety: PMR_NOSAVE=1 drives the real PACT flow but STOPS before any Save/Post,
# so create_job can be exercised end-to-end without creating a voucher. Also skips post_pmr.
NOSAVE = os.environ.get("PMR_NOSAVE") == "1"
# PMR testing: PMR_ONLY=1 skips create_job (jobs already exist); PMR_NOPOST=1 fills one PMR, no Post.
PMR_ONLY = os.environ.get("PMR_ONLY") == "1"
NOPOST = os.environ.get("PMR_NOPOST") == "1"
# Real PMR posting is OFF until C:\pact\ARM_PMR_POST exists (create it once a supervised PMR posts cleanly).
ARM_POST = os.path.exists(os.path.join(HERE, "ARM_PMR_POST"))

def log(*a): print(datetime.datetime.now().isoformat(timespec="seconds"), "[pmr_agent]", *a, flush=True)

# Retry safety: every Job / PMR the agent creates in PACT is recorded here the moment it is saved, keyed
# by the job's docName. A re-run of the same submission (watcher retry, re-queue, app resubmit) skips what
# is already in the ledger, so nothing is ever created twice.
LEDGER_FILE = os.path.join(HERE, "pmr_ledger.json")
def ledger_load():
    try: return json.load(open(LEDGER_FILE, encoding="utf-8"))
    except Exception: return {}
def ledger_put(doc_name, key, value):
    led = ledger_load(); ent = led.setdefault(doc_name, {})
    if key == "job": ent["jobNo"] = value
    else: ent.setdefault("pmrs", {})[str(key)] = value
    json.dump(led, open(LEDGER_FILE, "w", encoding="utf-8"), indent=1)

class DesktopLocked(Exception):
    """The Windows session is locked / disconnected: pywinauto cannot click. Retry later, don't fail."""
def desktop_active():
    import ctypes
    h = ctypes.windll.user32.OpenInputDesktop(0, False, 0x0100)     # DESKTOP_SWITCHDESKTOP
    if not h: return False
    ctypes.windll.user32.CloseDesktop(h); return True

def write_result(status, jobs, pmrs, note=""):
    json.dump({"status": status, "jobs": jobs, "pmrs": pmrs, "note": note},
              open(RESULT_FILE, "w", encoding="utf-8"))
    log("result:", status, f"{len(jobs)} jobs, {len(pmrs)} pmrs", note)

# ---------------------------------------------------------------- DRY RUN
def dry_run(req):
    date = req["group"]["productionDate"].replace("-", "")
    jobs_out, pmrs_out = [], []
    for i, j in enumerate(req["jobs"], 1):
        jobs_out.append({"bomCode": j["bomCode"], "docName": j["docName"], "jobNo": f"JOB/{date}/{i:03d}"})
    for i, p in enumerate(req["pmrs"], 1):
        pmrs_out.append({"jobBomCode": p["jobBomCode"], "batchNo": p["batchNo"], "pmrNo": f"PMR/{date}/{i:04d}"})
    write_result("ok", jobs_out, pmrs_out, note="DRY RUN (PMR_LIVE not set) — no PACT posting")

# ---------------------------------------------------------------- LIVE (PACT)
def live_run(req):
    # Imported lazily so DRY RUN needs no pywinauto install.
    from pywinauto import Desktop            # noqa
    # Prefer the proven helpers if present:
    helpers = None
    try:
        import pact_agent as helpers          # reuse set_combo/pick_list_item/read_doc_no/...
        log("using pact_agent helpers")
    except Exception as e:
        log("pact_agent helpers unavailable, using local fallbacks:", e)

    date = req["group"]["productionDate"]
    jobs_out, pmrs_out, errors = [], [], []

    # --- CONTROL IDS ---
    # Confirmed on the Add Jobs form (inspect4.py): these are LOCKED.
    #   Group (production-date combo):  auto_id '2269'   (select via select_group(): edit-child DOWN-scan)
    #   Name (product edit):            auto_id '2267'   (set via clipboard paste to keep parens)
    #   BatchSeqNo (combo):             auto_id '2275'
    #   Job Size (edit):                auto_id '2323'
    #   Status (combo):                 auto_id '2268'    Currency (combo): '557015'
    # Still to capture on the box (TUNE — marked below): the Output-grid product row,
    # the right-click -> "All Stages" menu item, the "BOM" name field (Ctrl-C source),
    # and the PMR Gms/qty grid cells. The flow below is the PSR recording's exact order
    # (Recording_20261114_1405: Output -> type-filter -> click product row ->
    #  right-click "All Stages" -> copy BOM name -> fill Group/Name/Size -> Save;
    #  then Flows -> Pending List -> Stage 1 Select All -> Stage 2 Select All ->
    #  per-batch Gms quantities -> Post).
    DAY = str(int(date[8:10]))               # calendar day cell, e.g. "15" from 2026-11-15
    DMY = f"{date[8:10]}-{date[5:7]}-{date[0:4]}"  # "15-11-2026" for the Group combo
    H = lambda n: getattr(helpers, n, None) if helpers else None   # pact_agent helper or None

    def _clip_set(text):
        """Put text on the Windows clipboard WITHOUT pyperclip (the box has no pyperclip).
        The value is passed through an env var so PowerShell quoting never mangles
        parentheses/spaces. Confirmed working on the box (Set-Clipboard)."""
        import subprocess, os
        env = dict(os.environ, PMR_CLIP=str(text))
        subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", "Set-Clipboard -Value $env:PMR_CLIP"],
            env=env, check=True, creationflags=0x08000000,  # CREATE_NO_WINDOW: no console flash
        )

    def paste_literal(w, text, **kw):
        """Set an edit's text via clipboard so parentheses survive (type_keys eats '(' ')')."""
        c = w.child_window(**kw).wait("visible enabled", timeout=12); c.set_focus()
        c.type_keys("^a{BACKSPACE}", set_foreground=True)
        _clip_set(text); c.type_keys("^v", set_foreground=True)

    # --- tiny pywinauto helpers (every control id below is TUNE: confirm vs your build) ---
    def _pact_hwnd_restored():
        """Find the real PACT shell window (NOT the 1x1 'GDI+ Window' helper), RESTORE +
        MAXIMIZE it, and return its handle. Confirmed root-cause fix: the PACT window is
        often left MINIMIZED (parked at -32000), and coordinate clicks silently miss a
        minimized window -> empty grid. Maximizing also normalizes the size to a stable
        1366x728 so the grid-cell fractions below are consistent across RDP sessions."""
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.windll.user32
        EnumProc = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
        hits = []
        def cb(hwnd, _):
            n = user32.GetWindowTextLengthW(hwnd)
            b = ctypes.create_unicode_buffer(n + 1); user32.GetWindowTextW(hwnd, b, n + 1)
            t = b.value
            if "RevenU" in t and "GDI+" not in t:
                hits.append(int(hwnd))
            return True
        user32.EnumWindows(EnumProc(cb), 0)
        if not hits:
            raise RuntimeError("PACT RevenU shell window not found (is PACT.VIEW.exe running?)")
        hwnd = hits[0]
        user32.ShowWindow(hwnd, 9);  time.sleep(0.4)   # SW_RESTORE (un-minimize)
        user32.ShowWindow(hwnd, 3);  time.sleep(0.5)   # SW_MAXIMIZE
        try: user32.SetForegroundWindow(hwnd)
        except Exception: pass
        time.sleep(0.4)
        return hwnd

    _wcache = {}
    def win(refresh=False):
        # Always use our own restore+maximize-by-handle path (confirmed on the box). A
        # pact_agent 'pact_window' helper, if any, does NOT guarantee the window is
        # un-minimized/maximized, which was the root cause of the empty-grid failures.
        if refresh or "w" not in _wcache:
            _wcache["w"] = Desktop(backend="uia").window(handle=_pact_hwnd_restored())
        return _wcache["w"]
    def click(w, **kw):   w.child_window(**kw).wait("visible enabled", timeout=12).click_input()
    def find_named(w, nm, ct=None):
        """Elements of w named exactly nm (optionally of control type ct), filtered SERVER-SIDE by
        UI Automation -- fast even with a big grid on screen. pywinauto spells the name filter
        `title=` in 0.6.x and `name=` later; fall back to a (slow) Python walk if neither works."""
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
    def click_tab(w, name):
        """Click an INNER form tab (General / Output / ...), disambiguated from the
        same-named RIBBON dashboard buttons. CONFIRMED on the box 2026-11-18: when the
        PACT shell is on the HOME ribbon it shows 'General' and 'Flows' DashBoard buttons,
        so a plain child_window(title=...) match is AMBIGUOUS (2 elements) and throws.
        The inner form tab always sits BELOW the ribbon button, so among on-screen matches
        pick the one with the largest top (lowest on screen)."""
        # descendants(title=...) lets UI Automation filter server-side (fast); walking every element
        # and reading its name is very slow when a big grid (e.g. Stock Outward) is on screen.
        wr = w.rectangle(); cands = []
        for d in find_named(w, name):
            try: rc = d.rectangle()
            except Exception: continue
            if wr.left <= rc.left <= wr.right and wr.top <= rc.top <= wr.bottom and rc.width() > 0 and rc.height() > 0:
                cands.append(d)
        if not cands:
            raise RuntimeError("inner tab %r not found on screen" % name)
        max(cands, key=lambda d: d.rectangle().top).click_input()
    def dbl(w, **kw):     w.child_window(**kw).wait("visible", timeout=12).double_click_input()
    def typ(w, text, **kw):
        c = w.child_window(**kw).wait("visible enabled", timeout=12); c.set_focus()
        c.type_keys("^a{BACKSPACE}", set_foreground=True); c.type_keys(str(text), with_spaces=True, set_foreground=True)
    # Progress for the app: the watcher copies pmr_progress.json into production_jobs.note while running.
    # ~17 UI steps per job, ~7 per batch PMR (when PMR posting is armed).
    _prog = {"done": 0, "total": max(1, (0 if PMR_ONLY else 17 * len(req["jobs"]))
                                     + ((7 * len(req["pmrs"])) if (ARM_POST or NOPOST) else 0))}
    def progress(label):
        _prog["done"] += 1
        pct = min(99, int(100 * _prog["done"] / _prog["total"]))
        try:
            json.dump({"pct": pct, "label": label}, open(os.path.join(HERE, "pmr_progress.json"), "w", encoding="utf-8"))
        except Exception: pass
    def step(desc, fn):
        try: fn(); log("  ok:", desc); progress(desc)
        except Exception as e:
            log("  TUNE:", desc, "->", e)
            if "no active desktop" in str(e).lower() or not desktop_active():
                raise DesktopLocked(str(e))
            raise

    # --- coordinate helpers for the Output grid (custom-drawn, NOT UIA-addressable) ---
    # Cells are driven by window-relative fractions of the maximized window (confirmed
    # 1366x728 on the box). Row 1 sits at FY1; columns measured from the Add Jobs form.
    from pywinauto import mouse
    from pywinauto.keyboard import send_keys
    import time as _t
    def _xy(fx, fy):
        r = win().rectangle(); return (r.left + int(r.width()*fx), r.top + int(r.height()*fy))
    def grid_click(fx, fy, button="left"):
        x, y = _xy(fx, fy)
        (mouse.right_click if button == "right" else mouse.click)(coords=(x, y)); _t.sleep(0.3)
    def grid_combo(fx, fy, text):
        """Output-grid BOM cell is an EDITABLE autocomplete combo (confirmed with the
        operator 2026-11-16): SINGLE-click the cell to enter edit mode, then the typed
        text filters a dropdown; committing the match binds the BOMID. We paste the
        EXACT full BOM name (clipboard keeps the parens) so the filter resolves to the
        unique row (names like 'ALOO SABJI (1 KG)' vs 'ALOO SABJI - APNI MANDI (1 KG)'
        differ), then Enter commits it. One click, NOT double (double never opened the
        editable combo -- that was the old blocker)."""
        x, y = _xy(fx, fy)
        _clip_set(text)                                   # load clipboard BEFORE entering the cell
        mouse.click(coords=(x, y)); _t.sleep(0.4)         # single click -> editable combo
        send_keys("^a{BACKSPACE}"); _t.sleep(0.1)         # clear any pre-fill
        send_keys("^v"); _t.sleep(0.8)                    # paste exact name -> filters dropdown to unique match
        send_keys("{ENTER}"); _t.sleep(0.6)               # commit the matched BOM (TUNE: {DOWN}{ENTER} if Enter won't bind)
    def grid_num(fx, fy, val):
        """Plain numeric grid cell (Size): single-click, clear, type, TAB to commit.
        Confirmed for the Size column -- setting Size on the Stage-2 row makes PACT
        auto-compute the Stage-1 input quantity (normal multi-stage behavior)."""
        x, y = _xy(fx, fy)
        mouse.click(coords=(x, y)); _t.sleep(0.35)
        send_keys("^a{BACKSPACE}"); _t.sleep(0.1)
        send_keys(str(val)); _t.sleep(0.2)
        send_keys("{TAB}"); _t.sleep(0.4)
    def grid_pick(fx, fy, text):
        """Dropdown grid cell (Unit): click to focus, click again to OPEN the dropdown,
        then type-ahead the option text and Enter to commit. Confirmed for Unit='BOM'
        (the dropdown ListItems have no usable UIA titles, so type-ahead is the way;
        paste does NOT work on this combo)."""
        x, y = _xy(fx, fy)
        mouse.click(coords=(x, y)); _t.sleep(0.4)         # focus the cell
        mouse.click(coords=(x, y)); _t.sleep(0.5)         # open the dropdown
        send_keys(str(text)); _t.sleep(0.3)               # type-ahead to the option
        send_keys("{ENTER}"); _t.sleep(0.4)               # commit
    def set_date(fx, fy, val):
        """General-tab date field (Production Date / End Date): single-click the input,
        clear, type dd/mm/yyyy, TAB. CONFIRMED on the box 2026-11-17: Production Date is at
        window fraction (0.117, 0.673); typing '18/11/2026' set it cleanly."""
        x, y = _xy(fx, fy)
        mouse.click(coords=(x, y)); _t.sleep(0.4)
        send_keys("^a{BACKSPACE}"); _t.sleep(0.15)
        send_keys(str(val), with_spaces=True); _t.sleep(0.25)
        send_keys("{TAB}"); _t.sleep(0.4)

    def select_group(w, dmy):
        """Select the operator-created production-date group in the Group combo
        (auto_id 2269). CONFIRMED on the box 2026-11-17: this is a WPF editable lookup
        combo whose dropdown is a ~200-row Name/Code GRID. Its rows are GDI-drawn and
        expose NO readable UIA text, and TYPING is rejected (free text -> cleared, does
        not filter). The ONLY reliable navigation is ARROW keys, and the combo's Edit
        child value IS readable and updates to each row as you arrow. CRUCIAL: the grid
        must be OPEN ({F4}) -- with it CLOSED, {DOWN} STALLS at a scroll boundary
        (~row 60). The list is date-sorted ascending. So: focus, {F4} to open the grid,
        {UP 60} toward the top, then {DOWN}-walk reading the edit value until it matches
        the production date (dd-mm-yyyy); {ENTER} commits the highlighted row. Match is
        '/'-tolerant (some groups show dd/mm/yyyy) and suffix-tolerant."""
        def norm(v): return (v or "").replace("/", "-")
        combo = w.child_window(auto_id="2269", control_type="ComboBox").wait("visible", timeout=12)
        cr = combo.rectangle()
        def read_val():
            try:
                ed = combo.children(control_type="Edit")
                if ed:
                    v = ed[0].window_text()
                    if v: return v
            except Exception: pass
            try:
                v = combo.selected_text()
                if v: return v
            except Exception: pass
            return None
        # focus the editable text area (left side, NOT the arrow), OPEN the grid with {F4}
        # (so {DOWN} doesn't stall at a scroll boundary), then {UP 60} toward the top and
        # {DOWN}-walk the sorted ~200-row list. Do NOT use a huge {UP} repeat -- a large
        # {UP 250} was observed to kill subsequent {DOWN}.
        mouse.click(coords=(cr.left + 30, (cr.top + cr.bottom)//2)); _t.sleep(0.5)
        send_keys("{F4}"); _t.sleep(0.8)                   # OPEN the dropdown grid
        # CONFIRMED 2026-11-20: the form can open with a LATE group pre-selected (e.g. code 5642) while the
        # wanted day (5557) sits >60 rows above it -- the old "{UP 60} then walk down" missed it. So walk
        # UP one row at a time to the very top checking every row, then walk DOWN to the bottom.
        def walk(key, limit):
            last = None; same = 0
            for _ in range(limit):
                v = read_val()
                if v and norm(v).startswith(dmy): return True
                if v == last:
                    same += 1
                    if same >= 6: return False             # value stuck -> reached that end of the list
                else:
                    same = 0; last = v
                send_keys(key); _t.sleep(0.12)
            return False
        if walk("{UP}", 400) or walk("{DOWN}", 400):
            send_keys("{ENTER}"); _t.sleep(0.6)            # grid open -> ENTER commits highlighted row
            got = read_val()
            if got and norm(got).startswith(dmy):
                return got
            send_keys("{TAB}"); _t.sleep(0.5)              # fallback: commit by leaving focus
            got = read_val()
            if got and norm(got).startswith(dmy):
                return got
            raise RuntimeError(f"Group commit failed: edit={got!r}, wanted {dmy}")
        raise RuntimeError(f"Group '{dmy}' not in combo -- operator must pre-create the day's group")

    def saved_banner(timeout=12):
        """Read PACT's green 'Saved as ...' toast. CONFIRMED on the box: Job -> "Saved as 'A003245'",
        PMR -> "Saved as PMR-26-27/9727 [Posted]". Returns (number, full_text) or (None, '')."""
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
                        row = sorted([(r.left, t) for r, t in texts if abs(r.top - rc.top) <= 8 and rc.left <= r.left <= rc.left + 700])
                        full = " ".join(t for _, t in row)
                        m = re.search(r"saved\s*as\s*'?([A-Za-z0-9][A-Za-z0-9/\-]*)", full, re.I)
                        if m: return m.group(1), full
            except Exception: pass
            _t.sleep(0.7)
        return None, ""

    def save_form(w):
        """Click the Add Jobs TOP-toolbar Save. CONFIRMED on the box 2026-11-17: the toolbar
        Save/Print/Preview/Report are Static text LABELS at the top (the 'Save' label at
        rect ~(959,173,979,185)); the clickable floppy ICON sits just ABOVE its label. There
        are several 'Save' labels on-screen (a sub-panel Save at y~435 is NOT the toolbar one
        -- clicking it just adds a grid row), so pick the TOPMOST on-screen 'Save' (smallest
        top) = the toolbar, and click the icon a few px above the label. NOTE: the earlier
        auto_id='Save' Button at y405/435 is the WRONG one and does not save the job."""
        wr = w.rectangle()
        saves = []
        for d in find_named(w, "Save"):             # server-side filter (fast)
            try: rc = d.rectangle()
            except Exception: continue
            if wr.left <= rc.left <= wr.right and wr.top <= rc.top <= wr.bottom:
                saves.append(rc)
        if not saves:
            raise RuntimeError("no on-screen Save label found")
        top = min(saves, key=lambda rc: rc.top)        # toolbar Save is the topmost on-screen one
        cx = (top.left + top.right)//2
        cy = top.top - 10                               # the floppy icon is above its text label
        mouse.click(coords=(cx, cy)); _t.sleep(1.5)

    def open_add_jobs():
        """Open a FRESH Add Jobs form so the agent never depends on what was left on screen.
        CONFIRMED element names on the box 2026-11-19:
          doc tabs   TabItem 'PACT.VIEWMODEL.AddCostCenterViewModel' (Add Jobs, has an 'X' Button)
                     TabItem 'PACT.VIEWMODEL.CostCenterViewModel'    (Jobs list)
          ribbon     'PRODUCTION' tab -> 'Jobs' Button (Production Process group)
          Jobs list  toolbar 'Add' -> quick-add side panel -> its 'Detail' -> full Add Jobs tab
        1) close any open Add Jobs tab (discards a stale / half-filled form; a save prompt -> No),
        2) PRODUCTION -> Jobs -> Add -> Detail, 3) wait for the full form's Group combo (2269)."""
        w = win(refresh=True); wr = w.rectangle()
        def named(nm, ct=None, pred=None):
            # Server-side UIA filter: CONFIRMED 2026-11-19 a full Python walk of w.descendants() hung
            # for minutes when the Stock Outward grid was the active tab.
            out = []
            for d in find_named(w, nm, ct):
                try:
                    rc = d.rectangle()
                    if rc.width() <= 0 or not (wr.left <= rc.left <= wr.right and wr.top <= rc.top <= wr.bottom): continue
                    if pred and not pred(rc): continue
                    out.append(d)
                except Exception: pass
            return out
        main = w.handle
        def answer_no():
            # A "save changes?" prompt is its own small top-level window: press its No button.
            for _ in range(4):
                _t.sleep(0.5)
                for top in Desktop(backend="uia").windows():
                    try:
                        if top.handle == main: continue
                        for b in top.descendants(control_type="Button"):
                            if (b.element_info.name or "").replace("&", "").strip().lower() == "no":
                                log("  close prompt -> No"); b.click_input(); _t.sleep(0.8); return
                    except Exception: pass
            # ...or an in-window prompt inside the PACT shell itself
            try:
                for b in find_named(win(refresh=True), "No", "Button"):
                    if b.rectangle().width() > 0:
                        log("  close prompt (in-window) -> No"); b.click_input(); _t.sleep(0.8); return
            except Exception: pass
        # 0) clean up whatever a previous run / a person left open (CONFIRMED 2026-11-21: a leftover
        #    Link Info dialog / PMR drafts made every job fail with "Jobs list 'Add' not found").
        send_keys("{ESC}{ESC}{ESC}"); _t.sleep(0.5)
        w = win(refresh=True); wr = w.rectangle()
        li = named("Link Info")
        if li:                                                   # Link Info: Close sits right of Ok at the bottom
            L = li[0].rectangle()
            btns = [b for b in w.descendants(control_type="Button") if b.rectangle().width() > 0]
            if btns:
                cl = min(btns, key=lambda b: abs(b.rectangle().left - (L.left + 485)) + abs(b.rectangle().top - (L.top + 451)))
                rc = cl.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(1.0)
                log("  closed leftover Link Info")
            w = win(refresh=True); wr = w.rectangle()
        back = named("Back", "Text")
        if back and named("OK", "Text"):                         # leftover Pending List picker
            back[0].click_input(); _t.sleep(1.0); log("  closed leftover Pending List")
            w = win(refresh=True); wr = w.rectangle()
        for _ in range(6):                                       # unsaved Production Material Request drafts
            drafts = []
            for t in named("PACT.VIEWMODEL.AddEditDocumentViewModel", "TabItem"):
                try:
                    if any((x.element_info.name or "").startswith("Production Materi") for x in t.descendants(control_type="Text")):
                        drafts.append(t)
                except Exception: pass
            if not drafts: break
            trc = drafts[0].rectangle()
            xs = [b for b in named("X", "Button") if trc.left <= b.rectangle().left <= trc.right and trc.top - 5 <= b.rectangle().top <= trc.bottom]
            if not xs: break
            xs[0].click_input(); log("  closed a Production Material Request draft"); answer_no()
            w = win(refresh=True); wr = w.rectangle()
        # 1) close stale Add Jobs tab(s)
        for _ in range(3):
            tabs = named("PACT.VIEWMODEL.AddCostCenterViewModel", "TabItem")
            if not tabs: break
            trc = tabs[0].rectangle()
            xs = [b for b in named("X", "Button") if trc.left <= b.rectangle().left <= trc.right and trc.top - 5 <= b.rectangle().top <= trc.bottom]
            if not xs: log("  no X on Add Jobs tab"); break
            xs[0].click_input(); log("  closed old Add Jobs tab"); answer_no()
            w = win(refresh=True); wr = w.rectangle()
        # 2) PRODUCTION ribbon tab (the small header, not the 110px-tall ribbon body)
        p = named("PRODUCTION", pred=lambda rc: rc.height() < 40 and rc.top < wr.top + 40)
        if not p: raise RuntimeError("PRODUCTION ribbon tab not found")
        p[-1].click_input(); _t.sleep(1.0)
        # 3) Jobs button
        j = named("Jobs", "Button", lambda rc: rc.top < wr.top + 120)
        if not j: raise RuntimeError("ribbon 'Jobs' button not found")
        j[0].click_input(); _t.sleep(1.5)
        # CONFIRMED 2026-11-19: if the Jobs list is ALREADY open as a tab but another tab (e.g. Stock
        # Outward) is in front, the ribbon button does not bring it forward -> also click its doc tab.
        jt = named("PACT.VIEWMODEL.CostCenterViewModel", "TabItem")
        if jt: jt[0].click_input(); _t.sleep(1.5)
        # 4) 'Add' on the Jobs list toolbar: click its icon (just above the label), then the label
        a = []
        for _ in range(10):
            a = named("Add", pred=lambda rc: wr.top + 130 <= rc.top <= wr.top + 220 and rc.left < wr.left + 1100)
            if a: break
            _t.sleep(0.5)
        if not a: raise RuntimeError("Jobs list 'Add' not found")
        def click_label(lbl, done, what):
            # Toolbar buttons are an icon with a text label under it: click the icon, then the label.
            rc = lbl.rectangle(); cx = (rc.left + rc.right) // 2
            for cy in (rc.top - 10, (rc.top + rc.bottom) // 2):
                mouse.click(coords=(cx, cy))
                for _ in range(16):
                    _t.sleep(0.5)
                    if done(): return
                log("  %s click at y=%d had no effect, retrying" % (what, cy))
            raise RuntimeError(what + " did not open")
        # CONFIRMED 2026-11-19: 'Add' opens a quick-add SIDE PANEL on the right of the Jobs list
        # (Code/Name/Job Size/Status/Group/Production Date + Save / Detail / Cancel) -- NOT the full
        # form. Its 'Detail' button opens the full Add Jobs tab (General / ... / Output tabs).
        side = lambda: named("Detail", pred=lambda rc: rc.left > wr.left + 1000)
        click_label(a[0], lambda: bool(side()), "Jobs list 'Add'")
        full = lambda: bool(named("PACT.VIEWMODEL.AddCostCenterViewModel", "TabItem"))
        click_label(side()[0], full, "side panel 'Detail'")
        _t.sleep(1.0)
        win(refresh=True).child_window(auto_id="2269", control_type="ComboBox").wait("visible", timeout=15)

    def create_job(job):
        """Authoritative flow (confirmed with the operator + PSR recording) on the
        PRODUCTION > Jobs > Add Jobs form. The Output grid is custom-drawn and NOT
        UIA-addressable, so its cells are driven by window-relative COORDINATES;
        header fields use the locked auto_ids. open_add_jobs() opens a FRESH Add Jobs form first
        (PRODUCTION ribbon -> Jobs -> Add; any stale Add Jobs tab is closed first).

          1. Group combo (2269) = production-date group (select_group: edit-child DOWN-scan).
          2. Output tab.
          3. BOM cell (row 1) is an editable combo: single-click, type/paste the exact
             BOM name to filter, Enter to commit the matched BOM.
          4. Right-click the Sno cell of row 1 -> 'All Stages' (loads Stage 1 + Stage 2).
          5. Grid Size column (row 1) = batch count; Unit column = 'BOM'.
          6. Name (2267) = docName  = '<bomName> <dd-mm-yyyy> <N>BATCH' (kept == app docName
             so post_pmr can find the row in Pending List).
          7. Job Size (2323) = batch count.
          8. Save.
        """
        log("create_job:", job["docName"])
        step("open Add Jobs", open_add_jobs)                                           # fresh form every job
        w = win(refresh=True)
        n = int(job.get("batches") or 1)
        # grid-cell fractions, CONFIRMED on the box 2026-11-17 against the restored+
        # maximized 1366x728 window. Row 1 sits at FY1=0.64 (0.60 lands on the column
        # HEADER when the window is at top=0 -- the earlier flaky bug). win(refresh=True)
        # above guarantees the window is un-minimized and maximized first.
        # Row 1 = Stage 2 (output) at FY1=0.64; Row 2 = Stage 1 (WIP) one row below. The grid
        # rows are ~0.0175 apart (confirmed: FY1=0.64 -> row1, 0.675 -> row3), so FY2=0.658.
        F_SNO, F_BOM, F_SIZE, F_UNIT, FY1, FY2 = 0.055, 0.13, 0.44, 0.54, 0.64, 0.658
        # General-tab date fields (CONFIRMED 2026-11-17): Production Date (0.117, 0.673),
        # End Date one column right (0.316, 0.673). dd/mm/yyyy. Production Date is REQUIRED;
        # the form does NOT default it correctly for next-day production, so set it here.
        DMY_SLASH = f"{date[8:10]}/{date[5:7]}/{date[0:4]}"   # "17/11/2026"
        F_PRODDATE, F_ENDDATE, FDATEY = 0.117, 0.316, 0.673
        step("Group select",     lambda: select_group(w, DMY))                        # CONFIRMED: F4-open grid DOWN-scan
        step("General tab",      lambda: click_tab(w, "General"))                       # CONFIRMED: disambiguate from ribbon 'General'
        step("Production Date",  lambda: set_date(F_PRODDATE, FDATEY, DMY_SLASH))     # CONFIRMED coord
        step("End Date",         lambda: set_date(F_ENDDATE, FDATEY, DMY_SLASH))      # mirror the production date
        step("Output tab",       lambda: click_tab(w, "Output"))                        # inner tab (robust vs any ribbon dup)
        step("BOM combo->cell",  lambda: grid_combo(F_BOM, FY1, job["bomName"]))     # CONFIRMED: single-click combo filter
        step("select Sno row1",  lambda: grid_click(F_SNO, FY1))                      # select row first
        # CONFIRMED 2026-11-18: after BOM combo + select-click the cell is in EDIT mode, so a
        # bare right-click yields the text Cut/Copy/Paste menu. {ESC} leaves edit mode first, then
        # the right-click shows the GRID row menu whose items include 'All Stages'.
        step("exit edit + rc",   lambda: (send_keys("{ESC}"), _t.sleep(0.25), grid_click(F_SNO, FY1, button="right")))
        step("All Stages",       lambda: click(w, title="All Stages", control_type="MenuItem"))  # CONFIRMED
        step("r1 Size=batches",  lambda: grid_num(F_SIZE, FY1, n))                    # CONFIRMED: Stage-2 row Size
        step("r1 Unit=BOM",      lambda: grid_pick(F_UNIT, FY1, "BOM"))              # CONFIRMED: dropdown type-ahead
        # Operator (2026-11-17): Stage-1 row (row 2) must ALSO get Size=batches and Unit=BOM.
        step("r2 Size=batches",  lambda: grid_num(F_SIZE, FY2, n))                    # Stage-1 row Size
        step("r2 Unit=BOM",      lambda: grid_pick(F_UNIT, FY2, "BOM"))              # Stage-1 row Unit
        step("Name (paste)",     lambda: paste_literal(w, job["docName"], auto_id="2267"))
        step("Job Size",         lambda: typ(w, n, auto_id="2323"))
        if NOSAVE:
            log("  NOSAVE: form filled, skipping Save (no voucher created)")
            return None
        # Add Jobs toolbar Save button (CONFIRMED on the box 2026-11-17): a labelled button
        # auto_id='Save', name='Save'. Inactive tabs' Save buttons are off-screen, so the
        # visible-filter picks the active Add Jobs form's one.
        step("Save",             lambda: save_form(w))                                 # topmost toolbar Save label
        no, full = saved_banner(12)
        log("  saved banner:", repr(full))
        return no or job["docName"]                                                    # fallback so a save isn't mis-flagged

    # ---------------- PMR (Production Material Request) -- one PMR document per batch ----------------
    # Flow from the operator's steps recording (Recording_20261114_1405.mht, steps 41-111) and the
    # control map probed on the box 2026-11-20 (window maximized at 0,0,1366,728):
    #   PRODUCTION > 'Issued to Production' split-button arrow > MenuItem 'Production Material Request'
    #   -> new PMR form (txtVoucherNo e.g. 9683, drpVoucherPrefix e.g. '26-27/', drpLinkDoc = Jobs)
    #   -> 'Pending List' button -> list of pending jobs (only jobs dated today or later) -> pick the
    #      job's docName -> Enter/OK -> 'Link Info' dialog:
    #        Stages combo (Link Info title +220,+55), Remaining Qty edit (+554,+55) = 1 batch,
    #        'Select All' CheckBox aid 'ChkSelecall'; repeat for Stage 2; Ok button (+442..+480,+451)
    #   -> form: Batch Allocation combo aid '586293' = 'Batch <n>' (popup DataGrid, rows are UIA Text),
    #      Actual Job Size edit aid '586228' = 1  -> Post (toolbar icon above the 'Post' label).
    def onscreen_named(w, nm, ct=None):
        wr = w.rectangle(); out = []
        for d in find_named(w, nm, ct):
            try:
                rc = d.rectangle()
                if rc.width() > 0 and wr.left <= rc.left <= wr.right and wr.top <= rc.top <= wr.bottom: out.append(d)
            except Exception: pass
        return out
    def wait_named(nm, ct=None, timeout=10):
        end = _t.time() + timeout
        while _t.time() < end:
            hit = onscreen_named(win(refresh=True), nm, ct)
            if hit: return hit
            _t.sleep(0.5)
        return []
    def nearest(els, x, y):
        return min(els, key=lambda d: abs(d.rectangle().left - x) + abs(d.rectangle().top - y)) if els else None
    def by_aid(w, aid, ct):
        return [d for d in w.descendants(control_type=ct) if d.element_info.automation_id == aid and d.rectangle().width() > 0]
    def set_edit(e, val):
        rc = e.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(0.3)
        send_keys("^a{BACKSPACE}"); send_keys(str(val)); _t.sleep(0.2); send_keys("{TAB}"); _t.sleep(0.6)

    def answer_no_prompt():
        main = win(refresh=True).handle
        for _ in range(4):
            _t.sleep(0.5)
            for top in Desktop(backend="uia").windows():
                try:
                    if top.handle == main: continue
                    for b in top.descendants(control_type="Button"):
                        if (b.element_info.name or "").replace("&", "").strip().lower() == "no":
                            log("  close prompt -> No"); b.click_input(); _t.sleep(0.8); return
                except Exception: pass
        try:
            for b in find_named(win(refresh=True), "No", "Button"):
                if b.rectangle().width() > 0:
                    log("  close prompt (in-window) -> No"); b.click_input(); _t.sleep(0.8); return
        except Exception: pass

    def cleanup_pmr_leftovers():
        """Close whatever a failed PMR attempt left open: the Pending-List 'Search' window, 'Link Info',
        and unsaved Production Material Request draft tabs (save prompt -> No). An abandoned draft can
        hold a batch (CONFIRMED 2026-11-20: Batch 1 vanished for a job after failed attempts)."""
        send_keys("{ESC}{ESC}"); _t.sleep(0.5)
        w = win(refresh=True)
        ds = onscreen_named(w, "Detailed Search")
        if ds:
            cl = [d for d in onscreen_named(w, "Close") if d.element_info.control_type == "Text"]
            if cl:
                r = min(cl, key=lambda d: abs(d.rectangle().top - ds[0].rectangle().top)).rectangle()
                mouse.click(coords=((r.left + r.right)//2, r.top - 14)); _t.sleep(1.2); log("  closed leftover Search window")
        w = win(refresh=True)
        li = onscreen_named(w, "Link Info")
        if li:
            L = li[0].rectangle()
            btns = [b for b in w.descendants(control_type="Button") if b.rectangle().width() > 0]
            if btns:
                cl = nearest(btns, L.left + 485, L.top + 451)
                r = cl.rectangle(); mouse.click(coords=((r.left + r.right)//2, (r.top + r.bottom)//2)); _t.sleep(1.0)
                log("  closed leftover Link Info")
        for _ in range(6):
            w = win(refresh=True); drafts = []
            for t in onscreen_named(w, "PACT.VIEWMODEL.AddEditDocumentViewModel", "TabItem"):
                try:
                    if any((x.element_info.name or "").startswith("Production Materi") for x in t.descendants(control_type="Text")):
                        drafts.append(t)
                except Exception: pass
            if not drafts: break
            trc = drafts[0].rectangle()
            xs = [b for b in onscreen_named(w, "X", "Button") if trc.left <= b.rectangle().left <= trc.right and trc.top - 5 <= b.rectangle().top <= trc.bottom]
            if not xs: break
            xs[0].click_input(); log("  closed a Production Material Request draft"); answer_no_prompt()

    def open_pmr_form():
        cleanup_pmr_leftovers()
        w = win(refresh=True)
        p = [d for d in onscreen_named(w, "PRODUCTION") if d.rectangle().height() < 40]
        if not p: raise RuntimeError("PRODUCTION ribbon tab not found")
        p[-1].click_input(); _t.sleep(1.0)
        sb = onscreen_named(win(refresh=True), "Issued to Production", "SplitButton")
        if not sb: raise RuntimeError("'Issued to Production' not found")
        rc = sb[0].rectangle(); mouse.click(coords=((rc.left + rc.right)//2, rc.bottom - 6)); _t.sleep(1.5)
        for top in Desktop(backend="uia").windows():
            try:
                items = top.descendants(control_type="MenuItem")
            except Exception:
                continue
            for m in items:
                if (m.element_info.name or "").strip() == "Production Material Request":
                    m.click_input(); _t.sleep(3.0)
                    if wait_named("Batch Allocation *", "Text", 15): return
                    raise RuntimeError("PMR form did not open")
        raise RuntimeError("menu item 'Production Material Request' not found")

    def type_text(t):
        # pywinauto send_keys treats + ^ % ~ ( ) { } [ ] as commands: brace-escape them.
        send_keys("".join("{%s}" % ch if ch in "+^%~(){}[]" else ch for ch in str(t)), with_spaces=True)

    def pick_pending(doc_name):
        """Pending List opens a 'Search' window (Linked / Code / Name / Production Date) whose list is
        virtualized (~17 rows loaded). CONFIRMED on the box 2026-11-20: TYPING the job name into its search
        box (right of the 'Full Text' / 'Contains' combos) and pressing Enter filters to the job AND opens
        Link Info directly. (A clipboard paste did not land in that box.)"""
        w = win(refresh=True)
        pl = [d for d in onscreen_named(w, "Pending List") if d.element_info.control_type == "Button"]
        if not pl: raise RuntimeError("'Pending List' button not found")
        pl[0].click_input(); _t.sleep(1.0)
        # the Search window can take several seconds to load on the box: wait for its 'Detailed Search' button
        if not wait_named("Detailed Search", None, 15): raise RuntimeError("Pending List search window did not open")
        _t.sleep(1.2)
        # The search box has keyboard focus when the window opens (CONFIRMED 2026-11-20): type straight in.
        send_keys("^a{BACKSPACE}"); type_text(doc_name); _t.sleep(1.5); send_keys("{ENTER}")
        if wait_named("Link Info", None, 8): log("  pending job picked via search (focused box) + Enter"); return
        # Fallback: click the search box = widest Edit in the band just below 'Detailed Search', then retype.
        w = win(refresh=True)
        ds = onscreen_named(w, "Detailed Search")
        if ds:
            d = ds[0].rectangle()
            eds = [e for e in w.descendants(control_type="Edit")
                   if e.rectangle().width() > 80 and d.bottom < e.rectangle().top < d.bottom + 160 and d.left - 800 < e.rectangle().left < d.right]
            if eds:
                rc = max(eds, key=lambda e: e.rectangle().left).rectangle()
                mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(0.4)
                send_keys("^a{BACKSPACE}"); type_text(doc_name); _t.sleep(1.5)
                send_keys("{ENTER}")
        if wait_named("Link Info", None, 8): log("  pending job picked via search + Enter"); return
        # fallback: click the filtered row, then the window's Ok
        item = wait_named(doc_name, None, 3)
        if not item: raise RuntimeError("job not in Pending List (it lists only jobs dated today or later): " + doc_name)
        item[0].click_input(); _t.sleep(0.8)
        for nm in ("Ok", "OK"):
            ok = onscreen_named(win(refresh=True), nm, "Text")
            if ok:
                r2 = max(ok, key=lambda d: d.rectangle().left).rectangle()
                mouse.click(coords=((r2.left + r2.right)//2, r2.top - 12)); break
        if wait_named("Link Info", None, 6): log("  pending job picked via row + Ok"); return
        raise RuntimeError("Link Info did not open for " + doc_name)

    def link_info(stages):
        w = win(refresh=True)
        L = onscreen_named(w, "Link Info")[0].rectangle()
        combos = [c for c in w.descendants(control_type="ComboBox") if c.rectangle().width() > 0]
        edits = [e for e in w.descendants(control_type="Edit") if e.rectangle().width() > 0]
        stage_cb = nearest(combos, L.left + 220, L.top + 55)
        remaining = nearest(edits, L.left + 554, L.top + 55)
        for st in stages:
            try:
                stage_cb.select(st)
            except Exception:
                rc = stage_cb.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(0.5)
                send_keys(st, with_spaces=True); send_keys("{ENTER}")
            _t.sleep(1.2)
            try: got = stage_cb.window_text()
            except Exception: got = "?"
            log("  link info stage ->", repr(got))
            set_edit(remaining, 1)                                   # one batch per PMR
            chk = by_aid(win(refresh=True), "ChkSelecall", "CheckBox")
            if not chk: raise RuntimeError("Link Info 'Select All' not found")
            try:
                if chk[0].get_toggle_state() != 1: chk[0].click_input()
            except Exception:
                chk[0].click_input()
            _t.sleep(1.2)
            # CONFIRMED 2026-11-20: ticking Select All only marks the rows; 'Add Rows' (round icon above its
            # label, top-right of Link Info) copies them into the lower grid -- without it Ok says
            # "Please add atleast one row".
            ar = onscreen_named(win(refresh=True), "Add Rows")
            if not ar: raise RuntimeError("Link Info 'Add Rows' not found")
            rc = min(ar, key=lambda d: abs(d.rectangle().top - (L.top + 110))).rectangle()
            mouse.click(coords=((rc.left + rc.right)//2, rc.top - 14)); _t.sleep(1.5)
            log("  link info: added", st, "rows")
        btns = [b for b in win(refresh=True).descendants(control_type="Button") if b.rectangle().width() > 0]
        ok = nearest(btns, L.left + 442, L.top + 451)                # Ok sits left of Close at the bottom
        rc = ok.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(2.5)
        if onscreen_named(win(refresh=True), "Link Info"): raise RuntimeError("Link Info still open after Ok")

    def batch_allocation(n):
        """Batch Allocation (aid 586293) opens a Name/Code grid (Batch 1, Batch 10..19, Batch 2, ...). CONFIRMED
        2026-11-20: the list takes ~2 s to appear on the box and opens at the TOP with 'Batch 1' visible --
        so WAIT for it before looking, and only scroll if the wanted batch is not on screen."""
        want = "Batch %d" % n
        cb = by_aid(win(refresh=True), "586293", "ComboBox")
        if not cb: raise RuntimeError("Batch Allocation combo (586293) not found")
        rc = cb[0].rectangle(); mouse.click(coords=(rc.right - 8, (rc.top + rc.bottom)//2))
        lx, ly = (rc.left + rc.right)//2, rc.bottom + 120
        def visible():
            return [d for d in find_named(win(refresh=True), want) if d.rectangle().width() > 0 and d.rectangle().top > rc.bottom]
        def pick(hit):
            hit[0].click_input(); _t.sleep(1.0)
            log("  batch allocation ->", repr(by_aid(win(refresh=True), "586293", "ComboBox")[0].window_text()))
        for _ in range(16):                                   # wait up to ~8 s for the list to open
            _t.sleep(0.5)
            hit = visible()
            if hit: return pick(hit)
            if find_named(win(refresh=True), "Batch 1"): break   # list is open, wanted batch further down
        deadline = _t.time() + 120                           # never search for more than ~2 min
        for wheel in [-3] * 10 + [3] * 20:                    # down, then back up
            if _t.time() > deadline: break
            mouse.scroll(coords=(lx, ly), wheel_dist=wheel); _t.sleep(0.5)
            hit = visible()
            if hit: return pick(hit)
        send_keys("{ESC}")
        raise RuntimeError(want + " not found in Batch Allocation list")

    def doc_number():
        w = win(refresh=True)
        pre = by_aid(w, "drpVoucherPrefix", "ComboBox"); no = by_aid(w, "txtVoucherNo", "Edit")
        return ((pre[0].window_text() if pre else "") + (no[0].window_text() if no else "")).strip()

    def post_doc():
        lab = [d for d in onscreen_named(win(refresh=True), "Post") if d.element_info.control_type == "Text"]
        if not lab: raise RuntimeError("toolbar 'Post' not found")
        top = min(lab, key=lambda d: d.rectangle().top).rectangle()
        mouse.click(coords=((top.left + top.right)//2, top.top - 12)); _t.sleep(1.5)
        no, full = saved_banner(15)
        log("  post banner:", repr(full))
        return no

    def post_pmr_doc(job, batches):
        """One PMR per batch: new PMR form -> Pending List -> job -> Link Info (Remaining Qty 1,
        Select All per stage) -> Batch Allocation 'Batch n' -> Actual Job Size 1 -> Post.
        PMR_NOPOST=1 fills the FIRST batch and stops before Post (dry run).
        Returns {batchNo: pmrNo}."""
        log("post_pmr_doc:", job["docName"], f"({len(batches)} batches)")
        stages = ["Stage 1"] + (["Stage 2"] if any(l["stage"] == 2 for b in batches for l in b["lines"]) else [])
        out = {}
        done = ledger_load().get(job["docName"], {}).get("pmrs", {})
        for bp in batches:
            n = int(bp["batchNo"])
            if str(n) in done:
                log(f"  b{n} already posted earlier ->", done[str(n)]); out[bp["batchNo"]] = done[str(n)]; continue
            try:
                out[bp["batchNo"]] = post_one_batch(job, n, stages)
            except DesktopLocked: raise
            except Exception:
                try: cleanup_pmr_leftovers()             # never leave a half-filled draft holding the batch
                except Exception: pass
                raise
            if NOPOST: return out
        return out

    def post_one_batch(job, n, stages):
            step(f"b{n} open PMR form",    open_pmr_form)
            step(f"b{n} pending job",      lambda: pick_pending(job["docName"]))
            step(f"b{n} link info",        lambda: link_info(stages))
            step(f"b{n} batch allocation", lambda: batch_allocation(n))
            step(f"b{n} actual job size",  lambda: set_edit(by_aid(win(refresh=True), "586228", "Edit")[0], 1))
            # Operator (2026-11-20): Executed Job Size is also set to 1 by hand before Post (aid 586229, right of Actual).
            step(f"b{n} executed job size", lambda: set_edit(by_aid(win(refresh=True), "586229", "Edit")[0], 1))
            no = doc_number(); log(f"  b{n} doc no:", no)
            if NOPOST:
                log("  NOPOST: PMR filled, stopping before Post"); return None
            res = {}
            step(f"b{n} post", lambda: res.setdefault("no", post_doc()))
            pmr_no = res.get("no")
            if not pmr_no:
                # Post was clicked but PACT showed no 'Saved as' toast: record it as UNCONFIRMED so a retry
                # never posts it a second time; a person checks PACT.
                pmr_no = "unconfirmed (doc %s) - check PACT" % no
            ledger_put(job["docName"], n, pmr_no)
            return pmr_no

    if not desktop_active():
        write_result("retry", [], [], note="PACT desktop is locked/disconnected - will retry"); return
    led = ledger_load()
    for job in req["jobs"]:
        if PMR_ONLY:
            jobs_out.append({"bomCode": job["bomCode"], "docName": job["docName"], "jobNo": "(existing)"}); continue
        prev = led.get(job["docName"], {}).get("jobNo")
        if prev:
            log("create_job: already created earlier ->", prev, "|", job["docName"])
            jobs_out.append({"bomCode": job["bomCode"], "docName": job["docName"], "jobNo": prev}); continue
        try:
            job_no = create_job(job)
            if job_no: ledger_put(job["docName"], "job", job_no)
            jobs_out.append({"bomCode": job["bomCode"], "docName": job["docName"], "jobNo": job_no})
        except DesktopLocked:
            write_result("retry", jobs_out, [], note="PACT desktop locked mid-run - will retry (finished items are kept)"); return
        except Exception as e:
            errors.append(f"job {job['docName']}: {e}")
            jobs_out.append({"bomCode": job["bomCode"], "docName": job["docName"], "jobNo": None})

    if NOSAVE:
        log("NOSAVE: skipping all PMR posting")
        write_result("partial", jobs_out, [], note="NOSAVE dry run (create_job only, no Save)")
        return
    if not (ARM_POST or NOPOST):
        log("PMR posting not armed (no ARM_PMR_POST file) -- jobs only")
        st = "partial" if any(x["jobNo"] for x in jobs_out) else "error"
        write_result(st, jobs_out, [], note=(" | ".join(errors) + " | " if errors else "") + "PMR posting not enabled yet")
        return
    # PMRs: one Pending-List document per job carries all its batches -> post once, read N numbers.
    by_job = {}
    for p in req["pmrs"]:
        by_job.setdefault(p["jobBomCode"], []).append(p)
    for job_code, batches in by_job.items():
        job = next((j for j in req["jobs"] if j["bomCode"] == job_code), None)
        batches = sorted(batches, key=lambda b: b["batchNo"])
        try:
            num_map = post_pmr_doc(job, batches)
        except DesktopLocked:
            write_result("retry", jobs_out, pmrs_out, note="PACT desktop locked mid-run - will retry (finished items are kept)"); return
        except Exception as e:
            errors.append(f"pmr {job_code}: {e}")
            num_map = {b["batchNo"]: None for b in batches}
        for b in batches:
            pmrs_out.append({"jobBomCode": job_code, "batchNo": b["batchNo"], "pmrNo": num_map.get(b["batchNo"])})
        if NOPOST:
            log("NOPOST: stopping after the first job's PMR"); break

    for x in pmrs_out:
        if str(x.get("pmrNo") or "").startswith("unconfirmed"):
            errors.append(f"pmr {x['jobBomCode']} batch {x['batchNo']}: Post not confirmed - check PACT")
    posted = [x for x in jobs_out if x["jobNo"]] and all(x["pmrNo"] for x in pmrs_out)
    status = "ok" if posted and not errors else ("partial" if (any(x["jobNo"] for x in jobs_out) or any(x["pmrNo"] for x in pmrs_out)) else "error")
    write_result(status, jobs_out, pmrs_out, note=" | ".join(errors)[:900])

# ---------------------------------------------------------------- main
def main():
    if len(sys.argv) < 2:
        write_result("error", [], [], note="no request file"); return
    req = json.load(open(sys.argv[1], encoding="utf-8"))
    log(f"request: {len(req.get('jobs', []))} jobs, {len(req.get('pmrs', []))} pmrs, live={LIVE}")
    try:
        (live_run if LIVE else dry_run)(req)
    except Exception as e:
        write_result("error", [], [], note=f"{type(e).__name__}: {e}")

if __name__ == "__main__":
    main()
