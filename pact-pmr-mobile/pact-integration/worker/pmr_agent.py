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
    try:
        import pact_lock
        return pact_lock.desktop_active()        # session connect state + input desktop (see pact_lock.py)
    except ImportError:
        import ctypes
        h = ctypes.windll.user32.OpenInputDesktop(0, False, 0x0100)     # DESKTOP_SWITCHDESKTOP
        if not h: return False
        ctypes.windll.user32.CloseDesktop(h); return True

def bqty(v):
    """A batch quantity as PACT should get it: 1 -> '1', 1.5 -> '1.5', 0.25 -> '0.25' (max 3 decimals)."""
    try: f = float(v)
    except Exception: f = 1.0
    if not f > 0: f = 1.0
    return ("%.3f" % f).rstrip("0").rstrip(".")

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
    # Operator (2026-11-23): the robot's jobs go into ITS OWN day group, never the factory team's plain "24-11-2026" one.
    # The first job of a date creates "<dd-mm-yyyy> Created by AI"; every later job of that date (any submission) joins it.
    AI_GROUP_SUFFIX = os.environ.get("PMR_AI_GROUP_SUFFIX", " Created by AI")
    AI_GROUP = DMY + AI_GROUP_SUFFIX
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
    _fast = {}
    def _pact_hwnd_restored():
        """Find the real PACT shell window (NOT the 1x1 'GDI+ Window' helper), RESTORE +
        MAXIMIZE it, and return its handle. Confirmed root-cause fix: the PACT window is
        often left MINIMIZED (parked at -32000), and coordinate clicks silently miss a
        minimized window -> empty grid. Maximizing also normalizes the size to a stable
        1366x728 so the grid-cell fractions below are consistent across RDP sessions."""
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.windll.user32
        # SPEED (2026-11-23): this runs on every win(refresh=True) -- dozens of times per job -- and the full path below
        # sleeps ~1 s each time. When PACT is already restored, 1366x728 at (0,0) and in front, return at once.
        h0 = _fast.get("hwnd")
        if h0 and user32.IsWindow(h0) and not user32.IsIconic(h0) and not user32.IsZoomed(h0)            and user32.GetForegroundWindow() == h0:
            r0 = wintypes.RECT(); user32.GetWindowRect(h0, ctypes.byref(r0))
            if (r0.left, r0.top, r0.right - r0.left, r0.bottom - r0.top) == (0, 0, 1366, 728):
                return h0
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
        # CONFIRMED 2026-11-21: the Add Jobs Output grid is clicked at FRACTIONS of the window, tuned on a 1366x728
        # window. On today's larger screens (RDP 1920 wide, console 1440x900) a maximized window put those clicks on
        # the wrong rows: jobs got saved with no usable BOM rows, and every PMR then failed with Link Info's
        # "Please add atleast one row". So never maximize: always size the window to exactly 1366x728 at (0,0).
        user32.ShowWindow(hwnd, 9);  time.sleep(0.4)   # SW_RESTORE (un-minimize / un-maximize)
        if user32.IsZoomed(hwnd):
            user32.ShowWindow(hwnd, 9); time.sleep(0.4)
        rc = wintypes.RECT(); user32.GetWindowRect(hwnd, ctypes.byref(rc))
        if (rc.left, rc.top, rc.right - rc.left, rc.bottom - rc.top) != (0, 0, 1366, 728):
            user32.SetWindowPos(hwnd, 0, 0, 0, 1366, 728, 0x0004 | 0x0040); time.sleep(0.6)   # SWP_NOZORDER|SWP_SHOWWINDOW
            user32.GetWindowRect(hwnd, ctypes.byref(rc))
            if (rc.right - rc.left, rc.bottom - rc.top) != (1366, 728):
                print(datetime.datetime.now().isoformat(timespec="seconds"), "[pmr_agent]   PACT window is %dx%d after resize (wanted 1366x728)"
                      % (rc.right - rc.left, rc.bottom - rc.top), flush=True)
                # CONFIRMED 2026-11-23: with someone connected through a small remote window the screen is too narrow and
                # PACT stays 1044 wide -- every click then lands wrong (Cancel did nothing, no day group found, minutes per
                # step). Don't work at the wrong size: hand back as 'retry' until the remote window is closed.
                if rc.right - rc.left < 1340 or rc.bottom - rc.top < 700:
                    # CONFIRMED 2026-11-23 12:46-12:50: with the remote window CLOSED the window still came out 1044 wide --
                    # the keep-alive task had moved the session onto the console at its default 1024x768 (1044 = 1024 +
                    # borders), and only the agent's own tscon path grew the screen. Grow it here too, then size again.
                    try:
                        import pact_lock
                        pact_lock._ensure_screen_size(lambda *a: print(datetime.datetime.now().isoformat(timespec="seconds"),
                                                                      "[pmr_agent]", *a, flush=True))
                        user32.SetWindowPos(hwnd, 0, 0, 0, 1366, 728, 0x0004 | 0x0040); time.sleep(0.8)
                        user32.GetWindowRect(hwnd, ctypes.byref(rc))
                    except Exception as e:
                        print("  screen grow failed:", e, flush=True)
                if rc.right - rc.left < 1340 or rc.bottom - rc.top < 700:
                    raise DesktopLocked("PACT window can only be %dx%d on this screen - close the remote-desktop window (X) "
                                        "so the robot gets the full-size screen" % (rc.right - rc.left, rc.bottom - rc.top))
        try: user32.SetForegroundWindow(hwnd)
        except Exception: pass
        time.sleep(0.4)
        _fast["hwnd"] = hwnd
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
        if name != "Output":
            max(cands, key=lambda d: d.rectangle().top).click_input(); return
        # CONFIRMED 2026-11-23 (screenshots bom_typed/bom_menu/bom_fail, two runs): clicking the 'Output' label left the
        # form on GENERAL -- the label's reported position no longer matched the screen after the box was restarted -- so
        # the BOM was typed into nothing and the right-click opened no menu. Select the TAB ITEM through UI Automation
        # (no mouse position involved) and confirm it reports itself selected.
        def tab_items():
            out = []
            for d in cands:                                   # the label's own TabItem (walk up a few parents)
                e = d
                for _ in range(5):
                    try:
                        if e.element_info.control_type == "TabItem":
                            out.append(e); break
                        e = e.parent()
                    except Exception: break
            try:
                for t in win(refresh=True).descendants(control_type="TabItem"):
                    try:
                        if (t.element_info.name or "") == name or any((x.element_info.name or "") == name
                                                                       for x in t.descendants(control_type="Text")):
                            out.append(t)
                    except Exception: pass
            except Exception: pass
            return out
        def selected(t):
            try: return bool(t.iface_selection_item.CurrentIsSelected)
            except Exception: return None
        items = tab_items()
        log("  Output tab: %d tab item(s) found" % len(items))
        for t in items:
            for how in ("uia-select", "pywinauto-select", "click"):
                try:
                    if how == "uia-select": t.iface_selection_item.Select()
                    elif how == "pywinauto-select": t.select()
                    else: t.click_input()
                except Exception:
                    continue
                _t.sleep(1.0)
                if selected(t):
                    log("  Output tab opened (%s)" % how); return
        raise RuntimeError("Output tab did not open (no tab item reports selected; %d found)" % len(items))
    def dbl(w, **kw):     w.child_window(**kw).wait("visible", timeout=12).double_click_input()
    def typ(w, text, **kw):
        c = w.child_window(**kw).wait("visible enabled", timeout=12); c.set_focus()
        c.type_keys("^a{BACKSPACE}", set_foreground=True); c.type_keys(str(text), with_spaces=True, set_foreground=True)
    # Progress for the app: the watcher copies pmr_progress.json into production_jobs.note while running.
    # ~17 UI steps per job, ~7 per batch PMR (when PMR posting is armed).
    _prog = {"done": 0, "total": max(1, (0 if PMR_ONLY else 14 * len(req["jobs"]))
                                     + ((7 * len(req["pmrs"])) if (ARM_POST or NOPOST) else 0))}
    def progress(label):
        _prog["done"] += 1
        pct = min(99, int(100 * _prog["done"] / _prog["total"]))
        try:
            json.dump({"pct": pct, "label": label}, open(os.path.join(HERE, "pmr_progress.json"), "w", encoding="utf-8"))
        except Exception: pass
    def progress_skip(steps, label):
        """A job / PMR finished in an earlier run (ledger): count its steps as done, so a re-run doesn't show 0%."""
        _prog["done"] += max(0, steps - 1); progress(label)
    class _WaitStats:
        def __init__(self, tag): self.tag=tag; self.look=0.0; self.slept=0.0; self.polls=0; self.t0=_t.perf_counter()
        def look_at(self, fn):
            a=_t.perf_counter()
            try: return fn()
            finally: self.look += _t.perf_counter()-a; self.polls += 1
        def nap(self, s):
            a=_t.perf_counter(); _t.sleep(s); self.slept += _t.perf_counter()-a
        def done(self, found):
            tot=_t.perf_counter()-self.t0
            log("    [wait] %-22s found=%s total=%.2fs look=%.2fs(%dx avg%.2f) sleep=%.2fs" % (self.tag, found, tot, self.look, self.polls, (self.look/self.polls if self.polls else 0.0), self.slept))
    class _Tlog:
        def __init__(self, tag): self.tag=tag
        def __enter__(self): self.t=_t.perf_counter(); return self
        def __exit__(self, *a): log("    [t] %-22s %.2fs" % (self.tag, _t.perf_counter()-self.t))
    def tlog(tag): return _Tlog(tag)
    def maybe_census(where):
        maybe_census.n = getattr(maybe_census, "n", 0) + 1
        if os.environ.get("PMR_CENSUS") != "1": return       # SPEED (2026-12-01): diagnostics only on request (1-4 s each)
        with tlog("CENSUS " + where):
            try: log("    [census] %s: %d elements" % (where, len(win(refresh=True).descendants())))
            except Exception as e: log("    [census] failed: %s" % e)
    def step(desc, fn):
        t0 = time.time()
        try: fn(); log("  ok: %s (%.1fs)" % (desc, time.time() - t0)); progress(desc)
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
    def grid_combo(fx, fy, text, snap=None, wait=2.5):
        """Output-grid BOM cell is an EDITABLE autocomplete combo (confirmed with the
        operator 2026-11-16): SINGLE-click the cell to enter edit mode, then the typed
        text filters a dropdown; committing the match binds the BOMID. We paste the
        EXACT full BOM name (clipboard keeps the parens) so the filter resolves to the
        unique row (names like 'ALOO SABJI (1 KG)' vs 'ALOO SABJI - APNI MANDI (1 KG)'
        differ), then Enter commits it. One click, NOT double (double never opened the
        editable combo -- that was the old blocker)."""
        # CONFIRMED 2026-11-30 (HARA BHARA KEBAB): the box's clipboard was broken, the paste came through EMPTY, the list
        # stayed unfiltered and Enter picked its first BOM (3 BEANS & CORN) -> a job for the wrong product. TYPE the name.
        x, y = _xy(fx, fy)
        mouse.click(coords=(x, y)); _t.sleep(0.4)         # single click -> editable combo
        send_keys("^a{BACKSPACE}"); _t.sleep(0.1)         # clear any pre-fill
        type_text(text); _t.sleep(wait)                   # typed name filters the dropdown to the exact BOM
        if snap: shot(snap)                               # diagnostics: what the BOM dropdown shows before Enter
        send_keys("{ENTER}"); _t.sleep(0.6)               # commit the matched BOM (TUNE: {DOWN}{ENTER} if Enter won't bind)
    def shot(name):
        """Save a screenshot of the whole box screen to C:\\pact\\logs\\<name>.png (diagnostics; never fails the job)."""
        try:
            import subprocess
            p = os.path.join(HERE, "logs", name + ".png").replace("'", "")
            ps = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "
                  "$m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($m); "
                  "$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('%s')" % p)
            subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], creationflags=0x08000000, timeout=30)
            log("  screenshot ->", p)
        except Exception as e:
            log("  screenshot failed:", e)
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

    def saved_banner(timeout=12, tag="save-banner"):
        """Read PACT's green 'Saved as ...' toast. CONFIRMED on the box: Job -> "Saved as 'A003245'",
        PMR -> "Saved as PMR-26-27/9727 [Posted]". Returns (number, full_text) or (None, '')."""
        st = _WaitStats(tag)
        end = _t.time() + timeout
        while _t.time() < end:
            def _scan():
                w = win(refresh=True); texts = []
                for d in w.descendants(control_type="Text"):
                    try:
                        nm = (d.element_info.name or "").strip()
                        if nm: texts.append((d.rectangle(), nm))
                    except Exception: pass
                return texts
            try:
                texts = st.look_at(_scan)
                for rc, nm in texts:
                    if nm.lower().startswith("saved"):
                        row = sorted([(r.left, t) for r, t in texts if abs(r.top - rc.top) <= 8 and rc.left <= r.left <= rc.left + 700])
                        full = " ".join(t for _, t in row)
                        m = re.search(r"saved\s*as\s*'?([A-Za-z0-9][A-Za-z0-9/\-]*)", full, re.I)
                        if m: st.done(True); return m.group(1), full
            except Exception: pass
            st.nap(0.7)
        st.done(False); return None, ""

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

    def dismiss_pact_message(where):
        """PACT draws its own message windows: an icon Button with the label 'OK' (a Text) under it. CONFIRMED 2026-11-30:
        such a message stayed open after a half-filled Add Jobs form was closed -> the tab could not close and every
        later job failed ("Jobs list 'Add' not found"). Find the visible 'OK' label, log the message, press its button."""
        try:
            ww = win(refresh=True); wr = ww.rectangle(); hit = False
            # not the Pending-List picker (it has its own Back / OK) or Link Info (Ok / Close) -- handled elsewhere
            if [d for d in find_named(ww, "Back", "Text") if d.rectangle().width() > 0] or find_named(ww, "Link Info"):
                return False
            for lab in find_named(ww, "OK", "Text") + find_named(ww, "Ok", "Text"):
                r = lab.rectangle()
                if r.width() <= 0 or not (wr.left <= r.left <= wr.right and wr.top <= r.top <= wr.bottom): continue
                msg = ""
                p = lab; box = None
                for _ in range(6):                            # the message box = a nearby ancestor holding a few texts
                    try: p = p.parent()
                    except Exception: break
                    try:
                        tx = [(x.element_info.name or "").strip() for x in p.descendants(control_type="Text")[:10]]
                        tx = [t for t in tx if t and t.lower() != "ok"]
                        if tx: msg = " | ".join(tx); box = p; break
                    except Exception: pass
                # CONFIRMED 2026-11-30 (#42): an 'OK' label on a leftover PMR *form* was taken for a message (2 x 35 s).
                # Only a SMALL message window counts, never a document form.
                # (decided by WHAT it says, not by size: the real message is not a small window -- seen 17:41)
                try:
                    br = box.rectangle() if box is not None else None
                    small = br is not None and br.width() * br.height() < 0.35 * max(1, wr.width() * wr.height())
                except Exception: small = False
                if "[Draft]" in msg or "Production Material Request" in msg or "(locked)" in msg:
                    continue
                cx = (r.left + r.right) // 2
                btns = [b for b in (box if small else ww).descendants(control_type="Button") if b.rectangle().width() > 0
                        and b.rectangle().left - 4 <= cx <= b.rectangle().right + 4 and -6 <= r.top - b.rectangle().bottom <= 40]
                log("  PACT message (%s): %s -> OK" % (where, ascii(msg[:200])))
                if btns:
                    b = min(btns, key=lambda b: abs(r.top - b.rectangle().bottom))
                    try: b.invoke()
                    except Exception: b.click_input()
                else:
                    mouse.click(coords=(cx, r.top - 12))
                _t.sleep(1.0); hit = True
                break
            return hit
        except Exception as e:
            log("  PACT message check failed:", e); return False

    def open_add_jobs(mode="add", dmy=None):
        """Open a FRESH Add Jobs form so the agent never depends on what was left on screen.
        CONFIRMED element names on the box 2026-11-19:
          doc tabs   TabItem 'PACT.VIEWMODEL.AddCostCenterViewModel' (Add Jobs, has an 'X' Button)
                     TabItem 'PACT.VIEWMODEL.CostCenterViewModel'    (Jobs list)
          ribbon     'PRODUCTION' tab -> 'Jobs' Button (Production Process group)
          Jobs list  toolbar 'Add' -> quick-add side panel -> its 'Detail' -> full Add Jobs tab
        1) close any open Add Jobs tab (discards a stale / half-filled form; a save prompt -> No),
        2) PRODUCTION -> Jobs -> Add -> Detail, 3) wait for the full form's Group combo (2269)."""
        w = win(refresh=True); wr = w.rectangle()
        _oa = {"t": _t.time()}
        def lap(what):                                        # timing of each part of opening the form (to cut the slow one)
            log("  open-add: %s %.1fs" % (what, _t.time() - _oa["t"])); _oa["t"] = _t.time()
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
            # CONFIRMED 2026-11-30: closing a half-filled Add Jobs form can instead show a PACT message with only an "OK"
            # button; it stayed open, PACT was stuck behind it and every later job failed ("Jobs list 'Add' not found").
            # Log what it says, press OK, and keep looking for a No.
            for _ in range(5):
                _t.sleep(0.5)
                for top in Desktop(backend="uia").windows():
                    try:
                        if top.handle == main: continue
                        btns = top.descendants(control_type="Button")
                        names = [(b.element_info.name or "").replace("&", "").strip().lower() for b in btns]
                        for b, nm in zip(btns, names):
                            if nm == "no":
                                log("  close prompt -> No"); b.click_input(); _t.sleep(0.8); return
                        if "ok" in names and "no" not in names and top.element_info.process_id == win().element_info.process_id:
                            msg = " | ".join((x.element_info.name or "").strip() for x in top.descendants(control_type="Text")[:8] if (x.element_info.name or "").strip())
                            log("  PACT message on close: %s -> OK" % ascii(msg[:200]))
                            btns[names.index("ok")].click_input(); _t.sleep(0.8)
                    except Exception: pass
            # ...or an in-window prompt inside the PACT shell itself
            try:
                for b in find_named(win(refresh=True), "No", "Button"):
                    if b.rectangle().width() > 0:
                        log("  close prompt (in-window) -> No"); b.click_input(); _t.sleep(0.8); return
            except Exception: pass
            # ...or an in-window PACT message with only OK (seen 2026-11-30 - it blocked every later job)
            dismiss_pact_message("on close")
        # 0) clean up whatever a previous run / a person left open (CONFIRMED 2026-11-21: a leftover
        #    Link Info dialog / PMR drafts made every job fail with "Jobs list 'Add' not found").
        send_keys("{ESC}{ESC}{ESC}"); _t.sleep(0.5)
        # a PACT message left open (an 'OK' icon button) blocks everything -- read it, press OK
        for _ in range(3):
            if not dismiss_pact_message("leftover"): break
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
            xs[0].click_input(); log("  closed a Production Material Request draft"); _t.sleep(1.0)
            # SPEED (2026-11-30, #44): a POSTED PMR closes at once with no prompt; looking for one cost ~25 s.
            try: gone = drafts[0].rectangle().width() <= 0
            except Exception: gone = True
            if not gone: answer_no()
            w = win(refresh=True); wr = w.rectangle()
        lap("clean-up (messages, Link Info, PMR tabs)")
        # SPEED (2026-11-30): a Stock Outward tab left open (by the dispatch robot) holds a very large grid and made every
        # lookup 5-10x slower. Close it if it closes cleanly; on a save prompt press Esc and leave it alone.
        try:
            for tab in w.descendants(control_type="TabItem"):
                try:
                    if not any((x.element_info.name or "").startswith("Stock Outward") for x in tab.descendants(control_type="Text")): continue
                    trc = tab.rectangle()
                    xs = [b for b in named("X", "Button") if trc.left <= b.rectangle().left <= trc.right and trc.top - 5 <= b.rectangle().top <= trc.bottom]
                    if not xs: continue
                    xs[0].click_input(); _t.sleep(1.2)
                    prompt = False
                    for top in Desktop(backend="uia").windows():
                        try:
                            if top.handle != main and any((b.element_info.name or "").replace("&", "").strip().lower() == "no" for b in top.descendants(control_type="Button")):
                                prompt = True
                        except Exception: pass
                    if prompt:
                        send_keys("{ESC}"); _t.sleep(0.6); log("  Stock Outward tab has unsaved changes - left open")
                    else:
                        log("  closed leftover Stock Outward tab")
                    break
                except Exception: pass
            w = win(refresh=True); wr = w.rectangle()
        except Exception as e:
            log("  stock outward check skipped:", e)
        lap("clean-up (Stock Outward)")
        # 1) close stale Add Jobs tab(s)
        for _ in range(3):
            tabs = named("PACT.VIEWMODEL.AddCostCenterViewModel", "TabItem")
            if not tabs: break
            trc = tabs[0].rectangle()
            xs = [b for b in named("X", "Button") if trc.left <= b.rectangle().left <= trc.right and trc.top - 5 <= b.rectangle().top <= trc.bottom]
            if not xs: log("  no X on Add Jobs tab"); break
            xs[0].click_input(); log("  closed old Add Jobs tab"); answer_no()
            w = win(refresh=True); wr = w.rectangle()
        lap("clean-up")
        # 2) PRODUCTION ribbon tab (the small header, not the 110px-tall ribbon body)
        p = spot("ribbon_production", named_ok("PRODUCTION"), lambda: named("PRODUCTION", pred=lambda rc: rc.height() < 40 and rc.top < wr.top + 40),
                 pick=lambda h: h[-1], up=0)
        if not p: raise RuntimeError("PRODUCTION ribbon tab not found")
        p.click_input(); _t.sleep(0.7)
        # 3) Jobs button
        j = spot("ribbon_jobs", named_ok("Jobs", "Button"), lambda: named("Jobs", "Button", lambda rc: rc.top < wr.top + 120))
        if not j: raise RuntimeError("ribbon 'Jobs' button not found")
        j.click_input(); _t.sleep(1.0)
        # CONFIRMED 2026-11-19: if the Jobs list is ALREADY open as a tab but another tab (e.g. Stock
        # Outward) is in front, the ribbon button does not bring it forward -> also click its doc tab.
        jt = named("PACT.VIEWMODEL.CostCenterViewModel", "TabItem")
        if jt: jt[0].click_input(); _t.sleep(1.0)
        def click_label(lbl, done, what):
            # Toolbar buttons are an icon with a text label under it: click the icon, then the label.
            rc = lbl.rectangle(); cx = (rc.left + rc.right) // 2
            # CONFIRMED 2026-11-21 (Awadhi, after PACT was restarted): mouse clicks on 'Detail' had no effect while the
            # same flow worked an hour earlier. Press the button itself through UI Automation first (like Link Info's
            # Ok): the Button whose box holds the label, or the one sitting right above it. Mouse clicks stay as fallback.
            try:
                btns = [b for b in win(refresh=True).descendants(control_type="Button") if b.rectangle().width() > 0]
                own =[b for b in btns if b.rectangle().left - 4 <= cx <= b.rectangle().right + 4
                       and (b.rectangle().top <= rc.top <= b.rectangle().bottom or 0 <= rc.top - b.rectangle().bottom <= 40)]
                if own:
                    b = min(own, key=lambda b: abs(rc.top - b.rectangle().bottom))
                    log("  %s -> invoking button %s aid %s" % (what, ascii(b.element_info.name), ascii(b.element_info.automation_id)))
                    try: b.invoke()
                    except Exception as e: log("  invoke failed:", e)
                    for _ in range(16):
                        _t.sleep(0.5)
                        if done(): return
                    log("  %s invoke had no effect, trying mouse clicks" % what)
            except Exception as e:
                log("  %s button lookup failed: %s" % (what, e))
            for cy in (rc.top - 10, (rc.top + rc.bottom) // 2):
                mouse.click(coords=(cx, cy))
                for _ in range(16):
                    _t.sleep(0.5)
                    if done(): return
                log("  %s click at y=%d had no effect, retrying" % (what, cy))
            raise RuntimeError(what + " did not open")
        if mode == "group":
            # Jobs list toolbar 'Group' (icon above its label) opens the 'Add Jobs Group' side panel.
            g = []
            for _ in range(10):
                g = named("Group", pred=lambda rc: wr.top + 130 <= rc.top <= wr.top + 220 and rc.left < wr.left + 1100)
                if g: break
                _t.sleep(0.5)
            if not g: raise RuntimeError("Jobs list toolbar 'Group' not found")
            # CONFIRMED on the box 2026-11-20: 'Group' with no row selected only shows "Please select record".
            # The day groups (5558 '21-11-2026', ...) are folders under the tree's root row 'Production Order',
            # so select that root row first (left-most 'Production Order' text below the grid's 'Code' header;
            # the filter combo above the grid also reads 'Production Order').
            hdr = [d for d in named("Code", "Text") if d.rectangle().left < wr.left + (wr.right - wr.left) // 2]
            if not hdr: raise RuntimeError("Jobs list grid header 'Code' not found")
            htop = min(d.rectangle().top for d in hdr)
            if dmy:
                # Duplicate guard: the day folder (e.g. '28-11-2026') already in the Jobs tree -> never create again.
                if [d for d in named(dmy, "Text") if d.rectangle().top > htop + 5]:
                    raise RuntimeError("group %s already exists in the Jobs list but was not found in the Add Jobs Group combo" % dmy)
            roots = [d for d in named("Production Order", "Text") if d.rectangle().top > htop + 5]
            if not roots: raise RuntimeError("Jobs list root row 'Production Order' not found")
            r = min(roots, key=lambda d: (d.rectangle().left, d.rectangle().top)).rectangle()
            mouse.click(coords=((r.left + r.right) // 2, (r.top + r.bottom) // 2)); _t.sleep(0.8)
            log("  selected root row 'Production Order'")
            base = len(named("Production Date"))
            opened = lambda: bool(named("Add Jobs Group")) or bool(named("Group Sequence no length")) or len(named("Production Date")) > base
            click_label(g[0], opened, "Jobs list 'Group'")
            _t.sleep(1.0)
            return
        # 4) 'Add' on the Jobs list toolbar: click its icon (just above the label), then the label
        # CONFIRMED 2026-11-19: 'Add' opens a quick-add SIDE PANEL on the right of the Jobs list
        # (Code/Name/Job Size/Status/Group/Production Date + Save / Detail / Cancel) -- NOT the full
        # form. Its 'Detail' button opens the full Add Jobs tab (General / ... / Output tabs).
        # CONFIRMED 2026-11-21 (Awadhi, twice "Jobs list 'Add' did not open"): the panel WAS open on screen afterwards.
        # Find its 'Detail' anywhere in the right part of the window (no fixed pixel limit), and if the panel is already
        # open (left from an earlier try) use it instead of clicking Add again.
        side = lambda: (named("Detail", pred=lambda rc: rc.left > wr.left + int(wr.width() * 0.55))
                        or [d for d in named("Detail") if named("Add Jobs", "Text")])
        # CONFIRMED by the operator 2026-11-21: the side panel's 'Detail' only opens the full form when a DAY GROUP row
        # (e.g. '22-11-2026') is selected in the Jobs tree before 'Add' -- the panel then shows Group = 22-11-2026 and a
        # Code. With the root 'Production Order' selected (PACT's default after a restart, and what create_group leaves
        # selected) Detail does nothing. So: drop any open panel, select the day's group row (or, if it does not exist yet,
        # the nearest existing day group -- the full form's Group combo is set to the right day afterwards), then Add.
        # SPEED (2026-11-23): cancelling a leftover side panel never worked (Cancel ignores invoke and clicks) and cost
        # ~55 s per job; with the panel left open, selecting the day row + Add + Detail still opens the full form.
        hdr = spot("jobs_code_hdr", named_ok("Code", "Text"),
                   lambda: [d for d in named("Code", "Text") if d.rectangle().left < wr.left + wr.width() // 2],
                   pick=lambda h: min(h, key=lambda d: d.rectangle().top), up=0)
        htop = hdr.rectangle().top if hdr else wr.top + 150
        base = datetime.date(int(date[0:4]), int(date[5:7]), int(date[8:10]))
        # SPEED (2026-11-30): finding the day row took 110 s -- each name lookup walked ALL of PACT (every open tab). Look only
        # inside the Jobs tree (the control holding the 'Production Order' root row).
        tree = None
        try:
            root_el = xy_find("jobs_root", named_ok("Production Order", "Text"), 0)   # SPEED: remembered spot first
            for d in ([root_el] if root_el is not None else named("Production Order", "Text")):
                if d.rectangle().top > htop + 5 and d.rectangle().left < wr.left + wr.width() // 2:
                    p = d
                    for _ in range(10):
                        p = p.parent()
                        if p is None: break
                        if p.element_info.control_type in ("Tree", "DataGrid", "Table", "List"): tree = p; break
                    if tree is not None:
                        if root_el is None: xy_put("jobs_root", d)
                        break
        except Exception: tree = None
        def tnamed(nm):
            if tree is None: return named(nm, "Text")
            out = []
            try:
                for d in find_named(tree, nm, "Text"):
                    rc = d.rectangle()
                    if rc.width() > 0 and wr.top <= rc.top <= wr.bottom: out.append(d)
            except Exception: return named(nm, "Text")
            return out
        def pick_day_row():
            for off in [0, -1, 1, -2, 2, -3, -4, -5, -6, -7, 3, -8, -9, -10, -14, -21, -30]:
                dd = base + datetime.timedelta(days=off)
                for nm in (dd.strftime("%d-%m-%Y") + AI_GROUP_SUFFIX, dd.strftime("%d-%m-%Y")):   # our own group first
                    rows = [d for d in tnamed(nm) if d.rectangle().top > htop + 5 and d.rectangle().left < wr.left + wr.width() // 2]
                    if rows:
                        r = rows[0].rectangle()
                        mouse.click(coords=((r.left + r.right) // 2, (r.top + r.bottom) // 2)); _t.sleep(0.8)
                        return nm
            return None
        lap("menus to Jobs list")
        picked = pick_day_row()
        if not picked:
            # CONFIRMED 2026-11-23 (ZEPTO BEETROOT TIKKI, right after the box was restarted): a freshly opened PACT shows the
            # Jobs tree COLLAPSED -- the day groups sit inside the root 'Production Order' folder, so no day row was on screen
            # and Detail never opened. Expand the root: select it + Right arrow (standard tree expand), then UIA Expand.
            roots = [d for d in named("Production Order", "Text") if d.rectangle().top > htop + 5 and d.rectangle().left < wr.left + wr.width() // 2]
            if roots:
                r = min(roots, key=lambda d: (d.rectangle().top, d.rectangle().left)).rectangle()
                mouse.click(coords=((r.left + r.right) // 2, (r.top + r.bottom) // 2)); _t.sleep(0.6)
                send_keys("{RIGHT}"); _t.sleep(1.5)
                log("  Jobs tree: expanded root 'Production Order' (Right arrow)")
            picked = pick_day_row()
            if not picked:
                for ct in ("TreeItem", "DataItem"):
                    try:
                        for it in w.descendants(control_type=ct):
                            try:
                                if it.rectangle().left < wr.left + wr.width() // 2: it.iface_expand_collapse.Expand()
                            except Exception: pass
                    except Exception: pass
                _t.sleep(1.5); log("  Jobs tree: tried UIA Expand on tree rows")
                picked = pick_day_row()
            if not picked:
                try:
                    seen = sorted({(d.element_info.name or "").strip() for d in w.descendants(control_type="Text")
                                   if d.rectangle().width() > 0 and d.rectangle().top > htop + 5 and d.rectangle().left < wr.left + wr.width() // 2})
                    log("  Jobs tree texts:", ascii(seen[:60]))
                except Exception: pass
        log("  Jobs tree: selected day group row %s" % (picked or "NONE FOUND - Detail may not open")); lap("day row")
        a = None
        for _ in range(10):
            a = spot("jobs_add", named_ok("Add"), lambda: named("Add", pred=lambda rc: wr.top + 120 <= rc.top <= wr.top + 270 and rc.left < wr.left + int(wr.width() * 0.8)), up=0)
            if a: break
            _t.sleep(0.5)
        if not a: raise RuntimeError("Jobs list 'Add' not found")
        side_q = lambda: spot_quick("jobs_detail", named_ok("Detail"), side, up=0)   # SPEED: remembered spot while polling
        click_label(a, lambda: bool(side_q()), "Jobs list 'Add'")
        full = lambda: bool(named("PACT.VIEWMODEL.AddCostCenterViewModel", "TabItem"))
        d = side_q() or side()
        if not d: raise RuntimeError("side panel 'Detail' not found")
        click_label(d[0], full, "side panel 'Detail'")
        _t.sleep(0.6)
        win(refresh=True).child_window(auto_id="2269", control_type="ComboBox").wait("visible", timeout=15)

    GROUP_MADE = {}
    def create_group(dmy, dmy_slash):
        """Create the day's production group when it does not exist yet (operator's manual step, recorded
        2026-11-21): PRODUCTION > Jobs > toolbar 'Group' -> 'Add Jobs Group' panel (Code, Name *, Job Size,
        Status = In Process, Group * = Production Order, Group Sequence no length, Production Date *) ->
        Name = dd-mm-yyyy, Production Date = dd/mm/yyyy -> Save. Fields are found by their on-screen labels.
        PMR_GROUP_NOSAVE=1 fills the panel and dumps its controls without saving (probe)."""
        log("create_group:", dmy)
        open_add_jobs("group", dmy)
        w = win(refresh=True); wr = w.rectangle()
        def vis(ct):
            out = []
            for d in w.descendants(control_type=ct):
                try:
                    rc = d.rectangle()
                    if rc.width() > 0 and wr.left <= rc.left <= wr.right and wr.top <= rc.top <= wr.bottom: out.append(d)
                except Exception: pass
            return out
        texts = vis("Text")
        def label(*names):
            hits = [t for t in texts if (t.element_info.name or "").replace("*", "").strip().lower() in names]
            return max(hits, key=lambda t: t.rectangle().left) if hits else None   # panel sits right of the list
        pd = label("production date")
        if not pd: raise RuntimeError("Add Jobs Group panel: 'Production Date' label not found")
        P = pd.rectangle(); panel_left = P.left - 40
        texts = [t for t in texts if t.rectangle().left >= panel_left]
        edits = [e for e in vis("Edit") if e.rectangle().left >= panel_left]
        if os.environ.get("PMR_GROUP_NOSAVE") == "1":
            for d in texts + edits + [b for b in vis("Button") if b.rectangle().left >= panel_left]:
                try: log("  probe:", d.element_info.control_type, repr(d.element_info.name), d.element_info.automation_id, d.rectangle())
                except Exception: pass
        def field_for(lab):
            L = lab.rectangle()
            c = [e for e in edits if e.rectangle().top >= L.top - 6]
            if not c: raise RuntimeError("no input next to label %r" % lab.element_info.name)
            return min(c, key=lambda e: ((e.rectangle().left - L.left) ** 2 + (2 * (e.rectangle().top - L.top)) ** 2))
        # Production Date is a DatePicker whose text box has aid 'PART_TextBox' (CONFIRMED 2026-11-20); take the
        # one just below/right of the label, and fall back to the nearest box.
        dps = [e for e in edits if e.element_info.automation_id == "PART_TextBox" and e.rectangle().top >= P.top - 6]
        date_box = min(dps, key=lambda e: abs(e.rectangle().left - P.left) + abs(e.rectangle().top - P.top)) if dps else field_for(pd)
        log("  date label at", P, "| date box", date_box.element_info.automation_id, date_box.rectangle(), "| PART_TextBox count", len(dps))
        # CONFIRMED on the box 2026-11-20: the panel's Name box is Edit aid '2267' (Code = txtAccountCode, Job Size
        # = 2323, Production Date = PART_TextBox). A 'Name' label elsewhere on screen fooled the label search.
        n_ids = [e for e in edits if e.element_info.automation_id == "2267" and e.rectangle().top < P.top]
        if n_ids:
            name_box = min(n_ids, key=lambda e: abs(e.rectangle().left - P.left) + (P.top - e.rectangle().top))
        else:
            nm = label("name")
            if not nm: raise RuntimeError("Add Jobs Group panel: 'Name' box not found")
            name_box = field_for(nm)
        if name_box == date_box: raise RuntimeError("Name and Production Date resolved to the same box")
        set_edit(name_box, dmy)
        def val(e):
            for f in (lambda: e.iface_value.CurrentValue, e.window_text):
                try:
                    v = f()
                    if v: return v
                except Exception: pass
            return ""
        got_date = ""
        def try_type():
            set_edit(date_box, dmy_slash)
        def try_focus_type():
            date_box.click_input(); _t.sleep(0.3)
            send_keys("{HOME}+{END}{BACKSPACE}"); send_keys(dmy_slash); _t.sleep(0.2); send_keys("{TAB}"); _t.sleep(0.6)
        def try_setvalue():
            date_box.iface_value.SetValue(dmy_slash); _t.sleep(0.3)
            try: date_box.set_focus(); send_keys("{TAB}")
            except Exception: pass
            _t.sleep(0.6)
        for how, fn in (("type", try_type), ("focus+type", try_focus_type), ("SetValue", try_setvalue)):
            try: fn()
            except Exception as e: log("  production date via %s failed: %s" % (how, e))
            got_date = val(date_box)
            if got_date.strip() == dmy_slash:
                log("  production date set via", how); break
            log("  production date reads %r after %s, trying next way" % (got_date, how))
        got_name = val(name_box)
        log("  group panel: name=%r date=%r" % (got_name, got_date))
        if got_name and got_name.strip() != dmy:
            raise RuntimeError("group Name box shows %r, expected %s - not saving" % (got_name, dmy))
        if got_date.strip() != dmy_slash:
            raise RuntimeError("group Production Date shows %r, expected %s - not saving" % (got_date, dmy_slash))
        ai_note("group " + dmy, panel_left)
        if os.environ.get("PMR_GROUP_NOSAVE") == "1":
            log("  PMR_GROUP_NOSAVE: filled, not saved"); return None
        # CONFIRMED on the box 2026-11-20: the panel's Save is a Button with automation_id 'Save' and NO name.
        btn = [b for b in vis("Button") if b.element_info.automation_id == "Save" and b.rectangle().left >= panel_left]
        if not btn: raise RuntimeError("Add Jobs Group panel: Save button not found")
        r = max(btn, key=lambda b: b.rectangle().top).rectangle()
        mouse.click(coords=((r.left + r.right)//2, (r.top + r.bottom)//2))
        GROUP_MADE[dmy] = True                            # never click Save twice in one run
        no, full = saved_banner(8)
        log("  group save banner:", repr(full))
        # Proof: the new day folder shows up in the Jobs tree.
        seen = False
        for _ in range(16):
            if [d for d in find_named(win(refresh=True), dmy, "Text") if d.rectangle().width() > 0 and d.rectangle().left < panel_left]:
                seen = True; break
            _t.sleep(0.5)
        log("  group %s in Jobs list after save: %s" % (dmy, seen))
        if not seen and not no:
            raise RuntimeError("group %s Save not confirmed - check PACT Jobs list" % dmy)
        send_keys("{ESC}"); _t.sleep(0.8)
        return no or dmy

    def group_select_or_create():
        try:
            return select_group(win(refresh=True), AI_GROUP)
        except RuntimeError as e:
            if "not in combo" not in str(e) or GROUP_MADE.get(AI_GROUP):
                raise
        log("  day group %s missing -> creating it" % AI_GROUP)
        send_keys("{ESC}{ESC}"); _t.sleep(0.5)
        create_group(AI_GROUP, f"{date[8:10]}/{date[5:7]}/{date[0:4]}")
        open_add_jobs()                                   # fresh Add Jobs form, the new group is now in the list
        return select_group(win(refresh=True), AI_GROUP)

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
        # Operator (2026-11-23): batches can be a decimal (1.5). Job Size and the grid Size get the same decimal.
        n = bqty(job.get("batches") or 1)
        # grid-cell fractions, CONFIRMED on the box 2026-11-17 against the 1366x728 window: row 1 (Stage 2 output) at
        # FY1=0.64, row 2 (Stage 1 WIP) at FY2=0.658.
        F_SNO, F_BOM, F_SIZE, F_UNIT, FY1, FY2 = 0.055, 0.13, 0.44, 0.54, 0.64, 0.658
        # General-tab date fields (CONFIRMED 2026-11-17): Production Date (0.117, 0.673), End Date (0.316, 0.673).
        DMY_SLASH = f"{date[8:10]}/{date[5:7]}/{date[0:4]}"   # "17/11/2026"
        F_PRODDATE, F_ENDDATE, FDATEY = 0.117, 0.316, 0.673
        def bom_once(k):
            """Type the BOM into row 1 and open 'All Stages'. True when the stages loaded. One try per FORM: CONFIRMED
            2026-11-30 (HARA BHARA x2, ALFREDO): when the first BOM try did not land and the robot retried in the SAME
            form, PACT later refused that form's Save (no job). The first try failed because Enter came before the BOM
            list had loaded -> wait longer, and on failure start over in a fresh form instead of retrying here."""
            # form 1 types the BOM NAME; form 2 types the BOM CODE (short, unique) -- CONFIRMED 2026-11-30 some names never
            # land (HARA BHARA, ACHARI): the name in the feed can differ slightly from the name PACT's grid searches.
            what = job["bomName"] if k == 0 or not job.get("bomCode") else job["bomCode"]
            log("  BOM form %d: typing %s" % (k + 1, ascii(what)))
            grid_combo(F_BOM, FY1, what, snap="bom_typed_try%d" % (k + 1), wait=5.0 if k == 0 else 6.0)
            grid_click(F_SNO, FY1)
            send_keys("{ESC}"); _t.sleep(0.3)
            grid_click(F_SNO, FY1, button="right"); _t.sleep(1.0)
            try:
                w.child_window(title="All Stages", control_type="MenuItem").wait("visible enabled", timeout=5).click_input()
                return True
            except Exception:
                pass
            seen = []
            try:
                for top in Desktop(backend="uia").windows():
                    for mi in top.descendants(control_type="MenuItem"):
                        nm = (mi.element_info.name or "").strip()
                        if nm: seen.append(nm)
                        if nm == "All Stages":
                            mi.click_input(); log("  'All Stages' found in a popup window"); return True
            except Exception as e:
                log("  menu scan failed:", e)
            log("  'All Stages' not offered (BOM did not land) - form %d; menu items: %s" % (k + 1, ascii(seen[:20])))
            shot("bom_fail_form%d" % (k + 1))
            send_keys("{ESC}{ESC}"); _t.sleep(0.8)
            return False
        for form_try in range(2):
            # open_add_jobs closes any old Add Jobs tab WITHOUT saving -> a failed form is thrown away, never retried in
            step("open Add Jobs", open_add_jobs)                                       # fresh form every try
            w = win(refresh=True)
            step("Group select",     group_select_or_create)                          # picks the day group; creates it if missing
            step("General tab",      lambda: click_tab(w, "General"))
            step("Production Date",  lambda: set_date(F_PRODDATE, FDATEY, DMY_SLASH))
            step("End Date",         lambda: set_date(F_ENDDATE, FDATEY, DMY_SLASH))
            step("Output tab",       lambda: click_tab(w, "Output"))
            landed = {}
            step("BOM + All Stages", lambda: landed.setdefault("ok", bom_once(form_try)))
            if landed.get("ok"): break
            log("  BOM did not land in form %d - discarding it (no save) and starting a fresh Add Jobs form" % (form_try + 1))
        else:
            raise RuntimeError("BOM '%s' (%s) could not be selected in PACT's job grid in 2 fresh forms - check this BOM in "
                               "PACT (status / approval / stage setup)" % (job["bomName"], job.get("bomCode", "")))
        step("r1 Size=batches",  lambda: grid_num(F_SIZE, FY1, n))                    # CONFIRMED: Stage-2 row Size
        step("r1 Unit=BOM",      lambda: grid_pick(F_UNIT, FY1, "BOM"))              # CONFIRMED: dropdown type-ahead
        # Operator (2026-11-17): Stage-1 row (row 2) must ALSO get Size=batches and Unit=BOM.
        step("r2 Size=batches",  lambda: grid_num(F_SIZE, FY2, n))                    # Stage-1 row Size
        step("r2 Unit=BOM",      lambda: grid_pick(F_UNIT, FY2, "BOM"))              # Stage-1 row Unit
        def name_field():
            """Paste the Name, then READ IT BACK. CONFIRMED 2026-11-21: a job the robot saved as A003253 for
            'Aloo Sabji (8 Kg/Carton) 21-11-2026 2BATCH' is named 'VEG. GALOUTI ...' in PACT -- the clipboard held
            something else at the moment of the paste (the remote-desktop session shares the clipboard)."""
            # Operator (2026-11-23): every NEW job's name starts with "Created by AI - ". The PMR's Pending-List search
            # still works: it types the plain docName into a 'Contains' search.
            full_name = AI_JOB_PREFIX + job["docName"]
            c = w.child_window(auto_id="2267").wait("visible enabled", timeout=12)
            c.set_focus(); _t.sleep(0.2)
            # SPEED (2026-11-30): typing key by key took 8-15 s. Set the value directly, then confirm by reading it back
            # (the next step moves focus away, which commits it). Type only if the direct set did not take.
            try: c.iface_value.SetValue(full_name); _t.sleep(0.3)
            except Exception: pass
            c = w.child_window(auto_id="2267").wrapper_object()
            try: direct_ok = (c.iface_value.CurrentValue or "").strip() == full_name
            except Exception: direct_ok = False
            if not direct_ok:
                c.set_focus(); send_keys("^a{BACKSPACE}"); type_text(full_name); _t.sleep(0.4)   # typed, not pasted
                c = w.child_window(auto_id="2267").wrapper_object()
            def val():
                for f in (lambda: c.iface_value.CurrentValue, c.window_text):
                    try:
                        v = f()
                        if v: return v.strip()
                    except Exception: pass
                return ""
            if val() != full_name:
                log("  Name reads %s after paste - setting it directly" % ascii(val()))
                try: c.iface_value.SetValue(full_name); _t.sleep(0.4)
                except Exception as e: log("  direct set failed:", e)
            if val() != full_name:
                raise RuntimeError("Job Name would not take '%s' (reads %s) - not saving" % (full_name, ascii(val())))
        step("Name (paste)",     name_field)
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
        # CONFIRMED 2026-11-21: the old fallback (return the docName when no 'Saved as' banner was seen) recorded an Aloo
        # Sabji job that was never saved -- the PMRs then searched for a job PACT doesn't have. No banner = not saved.
        if not no:
            # CONFIRMED 2026-11-30 (HARA BHARA KEBAB, twice): no "Saved as" and no job in PACT -- PACT refused the save.
            # Record what PACT said (any popup / message window of PACT) and a screenshot, so the reason is in the log.
            try:
                ww = win(refresh=True); pid = ww.element_info.process_id; said = []
                for top in Desktop(backend="uia").windows():
                    try:
                        if top.handle != ww.handle and top.element_info.process_id == pid:
                            said.append(" | ".join((x.element_info.name or "").strip() for x in top.descendants(control_type="Text")[:12] if (x.element_info.name or "").strip()))
                    except Exception: pass
                for cw in ww.children(control_type="Window"):
                    try: said.append(" | ".join((x.element_info.name or "").strip() for x in cw.descendants(control_type="Text")[:12] if (x.element_info.name or "").strip()))
                    except Exception: pass
                log("  SAVE POPUP:", ascii([x for x in said if x][:4]) if any(said) else "none found")
            except Exception as e:
                log("  save popup check failed:", e)
            shot("job_save_fail")
            # CONFIRMED 2026-11-23 (ZEPTO): Save went through (A003303) but the toast was missed; raising made the next run
            # create the job AGAIN (A003297 + A003303). Record it as UNCONFIRMED instead, so a retry never saves it twice;
            # the PMR step then finds it in the Pending List if it exists, and a person checks PACT.
            log("  no 'Saved as' message - recording the job as unconfirmed (no second save on retry)")
            return "unconfirmed - check PACT for " + AI_JOB_PREFIX + job["docName"]
        return no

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
    def wait_named(nm, ct=None, timeout=10, tag=None):
        st = _WaitStats(tag or ("wait:" + str(nm)[:16]))
        end = _t.time() + timeout
        while _t.time() < end:
            hit = st.look_at(lambda: onscreen_named(win(refresh=True), nm, ct))
            if hit: st.done(True); return hit
            st.nap(0.5)
        st.done(False); return []
    def nearest(els, x, y):
        return min(els, key=lambda d: abs(d.rectangle().left - x) + abs(d.rectangle().top - y)) if els else None
    def by_aid(w, aid, ct):
        return [d for d in w.descendants(control_type=ct) if d.element_info.automation_id == aid and d.rectangle().width() > 0]
    # SPEED (2026-11-30, #44): on a filled PMR even a typed whole-window search costs 30-40 s (the Post label, the Link
    # Info title, the Productionorder box). PACT always sits at 0,0 1366x728, so remember where each one was and next time
    # ask UI Automation what is AT that spot (instant). The element found there is checked before use; if it is not the
    # right one, the old search runs as before.
    XY_FILE = os.path.join(HERE, "ui_xy.json")
    def _xy_all():
        try: return json.load(open(XY_FILE, encoding="utf-8"))
        except Exception: return {}
    def xy_put(key, el):
        try:
            r = el.rectangle(); d = _xy_all(); d[key] = [(r.left + r.right)//2, (r.top + r.bottom)//2]
            json.dump(d, open(XY_FILE, "w", encoding="utf-8"))
        except Exception: pass
    def xy_find(key, ok, up=2):
        p = _xy_all().get(key)
        if not p: return None
        try: el = Desktop(backend="uia").from_point(p[0], p[1])
        except Exception: return None
        for _ in range(up + 1):
            try:
                if el is None: return None
                if ok(el): return el
                el = el.parent()
            except Exception: return None
        return None
    def named_ok(nm, ct=None, aid=None):
        def ok(e):
            try:
                if ct and e.element_info.control_type != ct: return False
                if aid is not None: return e.element_info.automation_id == aid and e.rectangle().width() > 0
                return (e.element_info.name or "").strip() == nm and e.rectangle().width() > 0
            except Exception: return False
        return ok
    def spot(key, ok, slow, pick=None, up=1):
        """SPEED (2026-12-01): the element at its remembered spot when it passes ok(); else slow() (a list), remembering
        the one picked. Returns the element or None."""
        e = xy_find(key, ok, up)
        if e is not None: return e
        hits = slow()
        if not hits: return None
        el = pick(hits) if pick else hits[0]
        xy_put(key, el)
        return el
    def spot_quick(key, ok, slow, every=6, up=1):
        """For 'has it opened yet?' polling: the remembered spot each time, the slow search only every `every` calls
        (or always, when the spot is not known yet). Returns a list like slow()."""
        e = xy_find(key, ok, up)
        if e is not None: return [e]
        spot_quick.n = getattr(spot_quick, "n", 0) + 1
        if not _xy_all().get(key) or spot_quick.n % every == 0:
            hits = slow()
            if hits: xy_put(key, hits[0])
            return hits
        return []
    def set_edit(e, val):
        rc = e.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(0.3)
        send_keys("^a{BACKSPACE}"); send_keys(str(val), with_spaces=True); _t.sleep(0.2); send_keys("{TAB}"); _t.sleep(0.6)   # spaces: group names

    AI_TAG = os.environ.get("PMR_AI_TAG", "Made by AI")
    AI_JOB_PREFIX = os.environ.get("PMR_AI_JOB_PREFIX", "Created by AI - ")
    # CONFIRMED 2026-11-23: 'notes' matched the Add Jobs form's 'Notes' TAB header and the note went into whatever box sat
    # under it on the General tab -- that job's BOM then never landed. Only real field labels from now on.
    AI_LABELS = ("description", "narration", "remarks", "remark")
    def ai_note(where, min_left=None):
        """Operator (2026-11-23): every group, job and PMR the robot makes must say it was made by AI at the END of
        its description. Finds the box next to a 'Description' / 'Narration' / 'Remarks' label (label left of the box
        on the same line, or the box just below it), keeps what is already there and appends AI_TAG. Never fails the
        job: if no such box is found it logs the on-screen labels so the field can be tuned."""
        try:
            w = win(refresh=True); wr = w.rectangle()
            def vis(ct):
                out = []
                for d in w.descendants(control_type=ct):
                    try:
                        rc = d.rectangle()
                        if rc.width() > 0 and wr.left <= rc.left <= wr.right and wr.top <= rc.top <= wr.bottom \
                           and (min_left is None or rc.left >= min_left): out.append(d)
                    except Exception: pass
                return out
            texts = vis("Text"); edits = vis("Edit")
            labs = [t for t in texts if (t.element_info.name or "").replace("*", "").replace(":", "").strip().lower() in AI_LABELS]
            box = None
            for lab in labs:
                L = lab.rectangle(); best = None
                for e in edits:
                    E = e.rectangle()
                    same_line = abs(E.top - L.top) <= 14 and 0 <= E.left - L.right <= 260
                    below = 0 <= E.top - L.bottom <= 30 and abs(E.left - L.left) <= 40
                    if same_line or below:
                        d = abs(E.left - L.right) + 2 * abs(E.top - L.top)
                        if best is None or d < best[0]: best = (d, e)
                if best: box = best[1]; break
            if box is None:
                names = sorted({(t.element_info.name or "").strip() for t in texts if (t.element_info.name or "").strip()})
                log("  AI note (%s): no Description/Narration box found; labels on screen: %s" % (where, ascii(names[:80])))
                return False
            def val():
                for f in (lambda: box.iface_value.CurrentValue, box.window_text):
                    try:
                        v = f()
                        if v is not None: return str(v)
                    except Exception: pass
                return ""
            cur = val().strip()
            if AI_TAG.lower() in cur.lower():
                log("  AI note (%s): already there" % where); return True
            new = (cur + " - " + AI_TAG) if cur else AI_TAG
            try: box.iface_value.SetValue(new); _t.sleep(0.3)
            except Exception as e: log("  AI note direct set failed:", e)
            if AI_TAG.lower() not in val().lower():
                rc = box.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(0.3)
                send_keys("^{END}"); type_text((" - " + AI_TAG) if cur else AI_TAG); _t.sleep(0.2); send_keys("{TAB}"); _t.sleep(0.4)
            ok = AI_TAG.lower() in val().lower()
            log("  AI note (%s): %s -> %s" % (where, "ok" if ok else "NOT set", ascii(val()[:120])))
            return ok
        except Exception as e:
            log("  AI note (%s) skipped: %s" % (where, e)); return False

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
        # SPEED (2026-12-01): the Search window is one of PACT's pop-ups -- look there, not through all of PACT
        ds = []
        for d in pact_dialogs():
            try:
                ds = find_named(d, "Detailed Search")
                if ds: break
            except Exception: pass
        if ds:
            cl = [d for d in onscreen_named(w, "Close") if d.element_info.control_type == "Text"]
            if cl:
                r = min(cl, key=lambda d: abs(d.rectangle().top - ds[0].rectangle().top)).rectangle()
                mouse.click(coords=((r.left + r.right)//2, r.top - 14)); _t.sleep(1.2); log("  closed leftover Search window")
        li_known = bool(_xy_all().get("linkinfo"))              # SPEED: title not at its spot -> Link Info is not open
        if (xy_find("linkinfo", named_ok("Link Info"), 0) is not None) if li_known else link_dialog_open():
            # a position-based click here once hit the wrong button and left PACT wedged ("PMR form did not open" x3)
            if not link_dialog_button("close"):
                send_keys("{ESC}")
            _t.sleep(1.5)
            log("  closed leftover Link Info" if not link_dialog_open() else "  leftover Link Info would NOT close")
        close_pmr_tabs()

    def close_pmr_tabs(limit=6):
        """Close every Production Material Request tab (posted ones close at once; an unsaved draft asks -> No)."""
        for _ in range(limit):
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
            xs[0].click_input(); log("  closed a Production Material Request tab"); _t.sleep(1.0)
            try: gone = drafts[0].rectangle().width() <= 0         # posted PMR: closed at once, no prompt to answer
            except Exception: gone = True
            if not gone: answer_no_prompt()

    def open_pmr_form():
        cleanup_pmr_leftovers()
        w = win(refresh=True); wr = w.rectangle()
        # SPEED (2026-12-01): ribbon tab, 'Issued to Production' and the new form's 'Batch Allocation *' label are taken
        # from their remembered spots (checked by name); the full-window searches only run when a spot does not match.
        p = spot("ribbon_production", named_ok("PRODUCTION"),
                 lambda: [d for d in onscreen_named(w, "PRODUCTION") if d.rectangle().height() < 40 and d.rectangle().top < wr.top + 40],
                 pick=lambda h: h[-1], up=0)
        if not p: raise RuntimeError("PRODUCTION ribbon tab not found")
        p.click_input(); _t.sleep(0.7)
        sb = None
        for _ in range(4):
            sb = spot("ribbon_issued", named_ok("Issued to Production", "SplitButton"),
                      lambda: onscreen_named(win(refresh=True), "Issued to Production", "SplitButton"))
            if sb: break
            _t.sleep(0.5)
        if not sb: raise RuntimeError("'Issued to Production' not found")
        rc = sb.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, rc.bottom - 6)); _t.sleep(1.0)
        main = win().handle
        tops = list(Desktop(backend="uia").windows())
        tops.sort(key=lambda t: 1 if getattr(t, "handle", None) == main else 0)   # the drop-down menu is a pop-up: look there first
        for top in tops:
            try:
                items = top.descendants(control_type="MenuItem")
            except Exception:
                continue
            for m in items:
                if (m.element_info.name or "").strip() == "Production Material Request":
                    m.click_input(); _t.sleep(1.0)
                    if _xy_all().get("pmr_batch_label"):
                        for _ in range(30):
                            if xy_find("pmr_batch_label", named_ok("Batch Allocation *", "Text"), 0) is not None: return
                            _t.sleep(0.5)
                    hit = wait_named("Batch Allocation *", "Text", 15)
                    if hit: xy_put("pmr_batch_label", hit[0]); return
                    raise RuntimeError("PMR form did not open")
        raise RuntimeError("menu item 'Production Material Request' not found")

    def type_text(t):
        # pywinauto send_keys treats + ^ % ~ ( ) { } [ ] as commands: brace-escape them.
        send_keys("".join("{%s}" % ch if ch in "+^%~(){}[]" else ch for ch in str(t)), with_spaces=True)

    def pact_dialogs():
        """PACT's pop-up windows only (child Windows of the main window + PACT's other top-level windows). Searching
        these is a fraction of a second; searching the whole PACT window (big PMR grid behind) took 5-20 s per look."""
        out = []
        ww = win(refresh=True)
        try: out += list(ww.children(control_type="Window"))
        except Exception: pass
        try:
            pid = ww.element_info.process_id
            for top in Desktop(backend="uia").windows():
                try:
                    if top.handle != ww.handle and top.element_info.process_id == pid: out.append(top)
                except Exception: pass
        except Exception: pass
        return out
    def wait_dialog(nm, timeout):
        """The pop-up window that shows text `nm`, or None after `timeout` s."""
        end = _t.time() + timeout
        while _t.time() < end:
            for d in pact_dialogs():
                try:
                    if find_named(d, nm): return d
                except Exception: pass
            _t.sleep(0.3)
        return None

    def pick_pending(doc_name):
        """Pending List opens a 'Search' window (Linked / Code / Name / Production Date) whose list is
        virtualized (~17 rows loaded). CONFIRMED on the box 2026-11-20: TYPING the job name into its search
        box (right of the 'Full Text' / 'Contains' combos) and pressing Enter filters to the job AND opens
        Link Info directly. (A clipboard paste did not land in that box.)"""
        w = win(refresh=True)
        pl = spot("pmr_pending_btn", named_ok("Pending List", "Button"),
                  lambda: [d for d in onscreen_named(w, "Pending List", "Button")])
        if not pl: raise RuntimeError("'Pending List' button not found")
        t0 = _t.time()
        pl.click_input(); _t.sleep(0.4)
        # the Search window can take several seconds to load on the box: wait for its 'Detailed Search' button.
        # SPEED (2026-11-30): look in PACT's pop-up windows first; whole-window search only as a fallback.
        sw = wait_dialog("Detailed Search", 30)
        if sw is None and not wait_named("Detailed Search", None, 20): raise RuntimeError("Pending List search window did not open")
        log("  pending: search window open after %.1fs (%s)" % (_t.time() - t0, "pop-up" if sw is not None else "whole-window search"))
        _t.sleep(0.3)
        # CONFIRMED 2026-11-20 (several runs): typing "straight in" fails whenever another window (e.g. the PowerShell
        # someone just pasted into) is in front -- the keys go there and the Search box stays empty. So bring PACT to the
        # front, CLICK the search box itself, type, and check the box really holds the name (else set it directly).
        def search_box():
            if sw is not None:                                # the box sits inside the Search pop-up itself
                try:
                    eds = [e for e in sw.descendants(control_type="Edit") if e.rectangle().width() > 80]
                    if eds: return max(eds, key=lambda e: e.rectangle().left)
                except Exception: pass
            w = win(refresh=True)
            ds = onscreen_named(w, "Detailed Search")
            if not ds: return None
            d = ds[0].rectangle()
            # SPEED: look for the box inside the Search window (ancestor of 'Detailed Search'), not all of PACT
            root = w; p = ds[0]
            for _ in range(8):
                try: p = p.parent()
                except Exception: break
                try:
                    r = p.rectangle()
                    if r.width() * r.height() > 0.85 * max(1, w.rectangle().width() * w.rectangle().height()): break
                    if r.width() >= 500 and r.height() >= 250: root = p; break
                except Exception: break
            eds = [e for e in root.descendants(control_type="Edit")
                   if e.rectangle().width() > 80 and d.bottom < e.rectangle().top < d.bottom + 160 and d.left - 800 < e.rectangle().left < d.right]
            return max(eds, key=lambda e: e.rectangle().left) if eds else None
        def box_text(e):
            for f in (lambda: e.iface_value.CurrentValue, e.window_text):
                try:
                    v = f()
                    if v: return v
                except Exception: pass
            return ""
        for attempt in range(3):
            try: win(refresh=True).set_focus()
            except Exception: pass
            box = search_box()
            if box is None:
                send_keys("^a{BACKSPACE}"); type_text(doc_name); _t.sleep(1.5)
            else:
                rc = box.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(0.3)
                send_keys("^a{BACKSPACE}"); type_text(doc_name); _t.sleep(0.5)
                if box_text(box).strip() != doc_name:
                    log("  search box reads %r after typing, setting it directly" % box_text(box))
                    try:
                        box.iface_value.SetValue(doc_name); _t.sleep(0.5)
                        mouse.click(coords=(rc.right - 10, (rc.top + rc.bottom)//2)); _t.sleep(0.3)
                    except Exception as e:
                        log("  direct set failed:", e)
                _t.sleep(0.3)
            send_keys("{ENTER}")
            if link_info_seen(12):
                log("  pending job picked via search box (attempt %d) - %.1fs" % (attempt + 1, _t.time() - t0)); return
        if wait_named("Link Info", None, 8): log("  pending job picked via search + Enter"); return
        # fallback: click the filtered row, then the window's Ok
        item = wait_named(AI_JOB_PREFIX + doc_name, None, 3) or wait_named(doc_name, None, 3)
        if not item:
            try: send_keys("{ESC}")
            except Exception: pass
            raise RuntimeError("job not in PACT's Pending List: " + doc_name + " -- check the Job exists in PACT with this name and today's or a later date")
        item[0].click_input(); _t.sleep(0.8)
        for nm in ("Ok", "OK"):
            ok = onscreen_named(win(refresh=True), nm, "Text")
            if ok:
                r2 = max(ok, key=lambda d: d.rectangle().left).rectangle()
                mouse.click(coords=((r2.left + r2.right)//2, r2.top - 12)); break
        if wait_named("Link Info", None, 6): log("  pending job picked via row + Ok"); return
        raise RuntimeError("Link Info did not open for " + doc_name)

    def link_info_seen(timeout):
        """True once Link Info is on screen. SPEED (2026-12-01): watch its title's remembered spot (Link Info is not a
        separate pop-up, so the pop-up check always ran its full 10 s and then a slow whole-window search)."""
        if _xy_all().get("linkinfo"):
            end = _t.time() + timeout
            while _t.time() < end:
                if xy_find("linkinfo", named_ok("Link Info"), 0) is not None: return True
                _t.sleep(0.4)
            return bool(wait_named("Link Info", None, 2))           # spot never matched: one full look before giving up
        return wait_dialog("Link Info", 10) is not None or bool(wait_named("Link Info", None, 3))

    def link_info(stages, qty=1):
        # CONFIRMED 2026-11-30 (#35, twice): "list index out of range" here -- the 'Link Info' title was momentarily not
        # found (someone had just connected to the box, which redraws the screen). Wait for it instead of failing.
        li, dlg = None, None
        if _xy_all().get("linkinfo"):                            # SPEED: the title at its remembered spot (#44: 43 s -> ~1 s)
            for _ in range(16):
                e = xy_find("linkinfo", lambda e: (e.element_info.name or "").strip() == "Link Info", 0)
                if e is not None:
                    li = [e]; dlg = dialog_from_title(e); break
                _t.sleep(0.5)
        if not li:
            dd = wait_dialog("Link Info", 8)
            li = (find_named(dd, "Link Info") if dd is not None else None) or wait_named("Link Info", None, 15)
            if not li: raise RuntimeError("Link Info window not found on screen")
            xy_put("linkinfo", li[0])
        log("  link info title found %s" % ("at its remembered spot" if dlg is not None else "by search"))
        w = win(refresh=True)
        L = li[0].rectangle()
        # SPEED (2026-11-23): one PMR's Link Info took 333 s -- every lookup walked the WHOLE PACT window (thousands of
        # elements after hours of use). Search only inside the Link Info dialog; fall back to the window if not found.
        dlg = dlg or link_dialog() or w
        with tlog("link:find-controls"):
            combos = [c for c in dlg.descendants(control_type="ComboBox") if c.rectangle().width() > 0]
            edits = [e for e in dlg.descendants(control_type="Edit") if e.rectangle().width() > 0]
        if dlg is not w and (not combos or not edits):               # container guess too small: use the whole window
            log("  link info: dialog search found no combo/edit - using the whole window")
            dlg = w
            combos = [c for c in w.descendants(control_type="ComboBox") if c.rectangle().width() > 0]
            edits = [e for e in w.descendants(control_type="Edit") if e.rectangle().width() > 0]
        def chkbox():
            try: return [c for c in dlg.descendants(control_type="CheckBox") if c.element_info.automation_id == "ChkSelecall" and c.rectangle().width() > 0]
            except Exception: return by_aid(win(refresh=True), "ChkSelecall", "CheckBox")
        stage_cb = nearest(combos, L.left + 220, L.top + 55)
        remaining = nearest(edits, L.left + 554, L.top + 55)
        for st in stages:
            try:
                stage_cb.select(st)
            except Exception:
                rc = stage_cb.rectangle(); mouse.click(coords=((rc.left + rc.right)//2, (rc.top + rc.bottom)//2)); _t.sleep(0.5)
                send_keys(st, with_spaces=True); send_keys("{ENTER}")
            _t.sleep(0.8)
            try: got = stage_cb.window_text()
            except Exception: got = "?"
            log("  link info stage ->", repr(got))
            set_edit(remaining, qty)                                 # one batch per PMR (the last can be part of one, e.g. 0.5)
            chk = chkbox()
            if not chk: raise RuntimeError("Link Info 'Select All' not found")
            try:
                if chk[0].get_toggle_state() != 1: chk[0].click_input()
            except Exception:
                chk[0].click_input()
            _t.sleep(0.8)
            # CONFIRMED 2026-11-20: ticking Select All only marks the rows; 'Add Rows' (round icon above its
            # label, top-right of Link Info) copies them into the lower grid -- without it Ok says
            # "Please add atleast one row".
            # CONFIRMED by hand 2026-11-20 (65 MASALA, 2 stages): a working Add Rows copies the ticked rows into the
            # lower grid AND clears every tick incl. 'Select All'. A robot run left the ticks on and the lower grid
            # empty (click missed) -> Ok said "Please add atleast one row". Clicking Add Rows twice DUPLICATES rows,
            # so: click one spot, check whether 'Select All' got cleared, only then try the next spot.
            def ticked():
                c = chkbox()
                try: return bool(c) and c[0].get_toggle_state() == 1
                except Exception: return True
            for _ in range(3):                                       # Select All must really be ticked first
                if ticked(): break
                c = chkbox()
                if c: c[0].click_input(); _t.sleep(1.2)
            if not ticked(): raise RuntimeError("Link Info 'Select All' would not tick for " + st)
            ar_fast = xy_find("li_addrows", named_ok("Add Rows"), 0)   # SPEED: remembered spot of the label
            ar = [ar_fast] if ar_fast is not None else (onscreen_named(dlg, "Add Rows") or onscreen_named(win(refresh=True), "Add Rows"))
            if not ar: raise RuntimeError("Link Info 'Add Rows' not found")
            ar_lab = min(ar, key=lambda d: abs(d.rectangle().top - (L.top + 110)))
            if ar_fast is None and ar_lab.element_info.control_type == "Text": xy_put("li_addrows", ar_lab)
            rc = ar_lab.rectangle()
            cx = (rc.left + rc.right)//2
            spots = [(cx, rc.top - 14), (cx, rc.top - 8), (cx, (rc.top + rc.bottom)//2)]
            for b in [d for d in ar if d.element_info.control_type == "Button"]:
                r2 = b.rectangle(); spots.insert(0, ((r2.left + r2.right)//2, (r2.top + r2.bottom)//2))
            for i, (x, y) in enumerate(spots):
                mouse.click(coords=(x, y))
                for _ in range(5):                                   # SPEED: stop waiting as soon as the ticks clear
                    _t.sleep(0.4)
                    if not ticked(): break
                if not ticked(): break
                log("  Add Rows click %d at (%d,%d) did not add, trying next spot" % (i + 1, x, y))
            else:
                raise RuntimeError("Link Info 'Add Rows' did not add the %s rows" % st)
            log("  link info: added", st, "rows")
        # CONFIRMED 2026-11-20/21: clicking Ok by screen position fails -- a fixed offset hit Close or nothing on the
        # larger screens, and clicking above the 'Ok' label also missed ("still open after Ok", 65 MASALA b2 and Aloo
        # Sabji b1). Press the dialog's own Ok BUTTON through UI Automation (Invoke) -- no coordinates at all.
        # SPEED (2026-11-30, #43/#44): after Ok, the close check scanned every CheckBox in PACT's window (~13 s a look) and
        # ran 3 times (~45 s). We hold the dialog element itself: it is closed once it is gone / no longer shown.
        def dlg_shown():
            try: return dlg.is_visible() and dlg.rectangle().width() > 0
            except Exception: return False
        own = dlg is not w
        if not link_dialog_button("ok", dlg if own else None):
            dump_link_dialog("Ok button not identified")
            raise RuntimeError("Link Info Ok button not found (details in the log)")
        _cst = _WaitStats("link:ok-confirm")
        still = True
        for _ in range(20):
            _cst.nap(0.5)
            still = _cst.look_at(dlg_shown) if own else bool(_cst.look_at(chkbox))
            if not still: break                                      # dialog gone / Select All gone = closed
        if not own and not still: still = link_dialog_open()        # no dialog element: one full check, as before
        _cst.done(not still)
        if still:
            dump_link_dialog("still open after Ok")
            raise RuntimeError("Link Info still open after Ok")
        if form_linked() is False: raise RuntimeError("Link Info closed but the PMR is not linked to the job (Productionorder empty)")

    def _norm(s):
        return re.sub(r"[^A-Z0-9]", "", (s or "").upper())

    def check_link_job(job):
        """CONFIRMED 2026-11-21: when the job is NOT in PACT's Pending List, the search + Enter still opens Link Info --
        for whatever row was selected (an ALFREDO SAUCE job by hand; for the robot, Ok was then refused and the PMR
        could have been linked to the wrong job). Link Info's 'Boms' combo (left-most combo of its top row) names the
        BOM of the job it opened: it must be this job's BOM."""
        want = job.get("bomName") or re.sub(r"\s+\d{2}-\d{2}-\d{4}\s+\d+BATCH\s*$", "", job["docName"])
        w = win(refresh=True)
        li = onscreen_named(w, "Link Info")
        if not li: raise RuntimeError("Link Info not open")
        L = li[0].rectangle()
        row = [c for c in (link_dialog() or w).descendants(control_type="ComboBox")
               if c.rectangle().width() > 0 and L.top + 25 <= c.rectangle().top <= L.top + 110 and c.rectangle().left >= L.left - 20]
        if not row:
            log("  could not find Link Info's Boms box - not checked"); return
        cb = min(row, key=lambda c: c.rectangle().left)
        # CONFIRMED 2026-11-21: the combo's Value can be the WPF item's type name ('PACT.COMMON.ComboBoxItems'), not
        # the text on screen -- read the visible Text inside it first, and ignore anything that looks like a type name.
        got = ""
        def visible_text():
            return " ".join((x.element_info.name or "").strip() for x in cb.descendants(control_type="Text")
                            if (x.element_info.name or "").strip())
        for f in (visible_text, lambda: cb.children(control_type="Edit")[0].window_text(),
                  lambda: cb.iface_value.CurrentValue, cb.window_text, lambda: cb.selected_text()):
            try:
                v = (f() or "").strip()
            except Exception:
                continue
            if v and not re.match(r"^(PACT|System|MS)\.[\w.]+$", v):
                got = v; break
        log("  link info opened for BOM %s" % ascii(got))
        if not got: return
        a, b = _norm(got), _norm(want)
        if not (a.startswith(b) or b.startswith(a)):
            link_dialog_button("close") or send_keys("{ESC}"); _t.sleep(1.5)
            raise RuntimeError("job '%s' is not in PACT's Pending List (Link Info opened for %s instead) - "
                               "check the Job exists in PACT with this exact name" % (job["docName"], got))

    def link_dialog():
        """The Link Info dialog's own container (the ancestor of its 'Link Info' title that is dialog-sized)."""
        for d in pact_dialogs():                              # SPEED: the pop-up window itself, if PACT made one
            try:
                if find_named(d, "Link Info") and find_named(d, "Add Rows"): return d
            except Exception: pass
        for t in onscreen_named(win(refresh=True), "Link Info"):
            p = dialog_from_title(t)
            if p is not None: return p
        return None

    def dialog_from_title(t):
        """The dialog-sized ancestor of a 'Link Info' title element (None if only PACT's main window is above it)."""
        wr = win().rectangle(); warea = max(1, wr.width() * wr.height())
        p = t
        for _ in range(8):
            try: p = p.parent()
            except Exception: p = None
            if p is None: break
            try:
                r = p.rectangle()
                if r.width() * r.height() > 0.85 * warea: break        # reached PACT's main window: not the dialog
                if r.height() >= 300 and r.width() >= 400: return p
            except Exception: pass
        return None

    def link_dialog_open():
        """Link Info is open only while its 'Select All' box (aid ChkSelecall, found nowhere else) is on screen."""
        try: return bool(by_aid(win(refresh=True), "ChkSelecall", "CheckBox"))
        except Exception: return bool(onscreen_named(win(refresh=True), "Link Info"))

    def link_dialog_button(which, dlg=None):
        """Press Link Info's 'ok' or 'close' button via UIA Invoke (click as a fallback). Matches the button by its
        name / automation id, by a child text, or as the button sitting directly above the matching label."""
        dlg = dlg or link_dialog()
        if dlg is None:                 # never search the whole PACT window: its title bar has a 'Close' button too
            log("  link dialog container not found"); return False
        words = {"ok": ("ok", "_ok", "btnok", "okbutton"), "close": ("close", "_close", "btnclose", "cancel")}[which]
        try:
            btns = [b for b in dlg.descendants(control_type="Button") if b.rectangle().width() > 0]
            labels = [x for x in dlg.descendants(control_type="Text") if x.rectangle().width() > 0
                      and (x.element_info.name or "").replace("_", "").strip().lower() == which]
        except Exception as e:
            log("  link dialog read failed:", e); return False
        def quick(b):
            nm = (b.element_info.name or "").replace("_", "").strip().lower()
            aid = (b.element_info.automation_id or "").strip().lower()
            return nm in words or aid in words or aid.endswith(which) or aid.startswith("btn" + which)
        def deep(b):
            try: return any((x.element_info.name or "").replace("_", "").strip().lower() == which for x in b.descendants())
            except Exception: return False
        # SPEED: match by name / automation id first; walk each button's children only when that finds nothing
        cand = [b for b in btns if quick(b)] or [b for b in btns if deep(b)]
        if not cand and labels:
            lr = max(labels, key=lambda x: x.rectangle().top).rectangle(); lc = (lr.left + lr.right) // 2
            near = [b for b in btns if b.rectangle().left - 6 <= lc <= b.rectangle().right + 6
                    and lr.top - 60 <= b.rectangle().bottom <= lr.bottom + 6]
            cand = sorted(near, key=lambda b: abs(b.rectangle().bottom - lr.top))[:1]
        if not cand: return False
        b = max(cand, key=lambda b: b.rectangle().top)
        r = b.rectangle()
        log("  link info %s -> button %r aid %r at (%d,%d)" % (which, b.element_info.name, b.element_info.automation_id, r.left, r.top))
        try: b.invoke()
        except Exception as e:
            log("  invoke failed (%s), clicking" % e)
            mouse.click(coords=((r.left + r.right)//2, (r.top + r.bottom)//2))
        return True

    def dump_link_dialog(why):
        """Write every button / text of the Link Info dialog to the log, so a failure shows what is really there."""
        log("  LINK INFO DUMP (%s):" % why)
        # First: any message PACT popped up in answer to Ok (a separate window of PACT, or a Window inside its main one)
        try:
            w = win(refresh=True); pid = w.element_info.process_id; pops = []
            for top in Desktop(backend="uia").windows():
                try:
                    if top.handle != w.handle and top.element_info.process_id == pid: pops.append(top)
                except Exception: pass
            try: pops += list(w.children(control_type="Window"))
            except Exception: pass
            for p in pops:
                txt = []
                for x in p.descendants(control_type="Text")[:15]:
                    nm = (x.element_info.name or "").strip()
                    if nm: txt.append(nm)
                log("    POPUP %s: %s" % (ascii(p.element_info.name), ascii(" | ".join(txt))[:400]))
            if not pops: log("    no PACT popup window")
        except Exception as e:
            log("    popup check failed:", e)
        dlg = link_dialog()
        if dlg is None: log("    dialog container not found"); return
        try:
            r = dlg.rectangle(); log("    dialog %s at %s" % (dlg.element_info.control_type, r))
            n = 0
            for d in dlg.descendants():
                ct = d.element_info.control_type
                if ct not in ("Button", "Text", "Image", "Hyperlink", "CheckBox"): continue
                rc = d.rectangle()
                if rc.width() <= 0: continue
                log("    %s %s aid=%s %s" % (ct, ascii(d.element_info.name), ascii(d.element_info.automation_id), rc)); n += 1
                if n >= 60: break
        except Exception as e:
            log("    dump failed:", e)

    def form_linked():
        """True/False: the PMR's Productionorder box shows a job. None if the box can't be found."""
        def cb_text(cb):
            v = cb.window_text() or ""
            if not v:
                ed = cb.children(control_type="Edit"); v = ed[0].window_text() if ed else ""
            return v.strip()
        fast = xy_find("prodorder", lambda e: e.element_info.control_type == "ComboBox", 3)
        if fast is not None:                                     # SPEED: remembered spot (#44: this check took ~37 s)
            try:
                if cb_text(fast): return True
            except Exception: pass                                # empty / unreadable here: confirm with the full search
        w = win(refresh=True)
        lab = onscreen_named(w, "Productionorder", "Text")
        if not lab: return None
        lr = lab[0].rectangle()
        cbs = [c for c in w.descendants(control_type="ComboBox")
               if c.rectangle().width() > 0 and lr.bottom - 4 <= c.rectangle().top <= lr.bottom + 45 and abs(c.rectangle().left - lr.left) < 80]
        if not cbs: return None
        cb = cbs[0]; xy_put("prodorder", cb)
        try:
            v = cb.window_text() or ""
            if not v:
                ed = cb.children(control_type="Edit"); v = ed[0].window_text() if ed else ""
        except Exception:
            return None
        return bool(v.strip())

    def batch_allocation(n):
        """Batch Allocation (aid 586293) is a lookup combo whose dropdown is a Name/Code grid (Batch 1, Batch 10..19,
        Batch 2, ...). CONFIRMED 2026-11-20 (2-batch test): searching the whole window for the 'Batch n' text is far too
        slow once the PMR item grid holds ~30 rows (one lookup took ~10 s, the step ran >10 min). So drive it like the
        Group combo: keep the ONE combo element, open it with F4, and arrow DOWN reading the combo's own text until it
        shows 'Batch n'; ENTER commits. The list has at most a few dozen rows."""
        want = "Batch %d" % n
        cbw = aid_el("586293", "ComboBox")
        if cbw is None: raise RuntimeError("Batch Allocation combo (586293) not found")
        rc = cbw.rectangle()
        def read():
            try:
                ed = cbw.children(control_type="Edit")
                v = ed[0].window_text() if ed else ""
                return (v or cbw.window_text() or "").strip()
            except Exception:
                return ""
        def walk():
            mouse.click(coords=(rc.left + 40, (rc.top + rc.bottom)//2)); _t.sleep(0.5)
            send_keys("{F4}"); _t.sleep(3.0)                  # the list takes ~2 s to load on the box
            if read() == want: return True, want
            send_keys("{HOME}"); _t.sleep(0.4)
            last, same = None, 0
            for _ in range(80):
                v = read()
                if v == want: return True, v
                if v == last:
                    same += 1
                    if same >= 5: break                       # stuck at the end of the list
                else:
                    same, last = 0, v
                send_keys("{DOWN}"); _t.sleep(0.3)
            return False, last
        # CONFIRMED 2026-11-20: on the FIRST PMR of a run the list once stayed empty (last seen '') while the same
        # walk worked a minute later for Batch 2 -> if nothing at all was readable, close it, wait, try again.
        last = None
        for attempt in range(3):
            ok, last = walk()
            if ok: break
            send_keys("{ESC}"); _t.sleep(4.0)
            log("  batch list attempt %d saw %r, retrying" % (attempt + 1, last))
            if last: break                                    # list was readable, the batch just isn't in it
        else:
            ok = False
        if not ok:
            raise RuntimeError("%s not found in Batch Allocation list (last seen %r)" % (want, last))
        send_keys("{ENTER}"); _t.sleep(1.0)
        got = read()
        if got != want:
            send_keys("{TAB}"); _t.sleep(0.6); got = read()
        log("  batch allocation ->", repr(got))
        if got != want: raise RuntimeError("Batch Allocation shows %r, wanted %s" % (got, want))

    def aid_el(aid, ct, up=3):
        """The PMR form control with automation id `aid` -- at its remembered spot, else a full search."""
        return spot("aid_" + aid, named_ok(None, ct, aid), lambda: by_aid(win(refresh=True), aid, ct), up=up)

    def doc_number():
        w = win(refresh=True)
        pre = by_aid(w, "drpVoucherPrefix", "ComboBox"); no = by_aid(w, "txtVoucherNo", "Edit")
        return ((pre[0].window_text() if pre else "") + (no[0].window_text() if no else "")).strip()

    def post_doc():
        # SPEED (2026-11-30, #43): without a control type this walked EVERY element of the filled PMR (~40 s);
        # control_type is filtered inside UI Automation, so asking for Text only is a few seconds.
        fast = xy_find("post", lambda e: (e.element_info.name or "").strip() == "Post" and e.element_info.control_type == "Text", 1)
        lab = [fast] if fast is not None else onscreen_named(win(refresh=True), "Post", "Text")
        if not lab: raise RuntimeError("toolbar 'Post' not found")
        el = min(lab, key=lambda d: d.rectangle().top); top = el.rectangle()
        if fast is None: xy_put("post", el)
        log("  Post label found %s" % ("at its remembered spot" if fast is not None else "by search"))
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
                log(f"  b{n} already posted earlier ->", done[str(n)]); out[bp["batchNo"]] = done[str(n)]
                progress_skip(7, f"b{n} posted earlier"); continue
            try:
                out[bp["batchNo"]] = post_one_batch(job, n, stages, bqty(bp.get("batchQty") or 1))
            except DesktopLocked: raise
            except Exception as e:
                # One batch failing (e.g. its Batch n held by someone's draft) must not stop the others.
                log(f"  b{n} FAILED:", e)
                errors.append(f"pmr {job['docName']} batch {n}: {e}")
                out[bp["batchNo"]] = None
                try: cleanup_pmr_leftovers()             # never leave a half-filled draft holding the batch
                except Exception: pass
            if NOPOST: return out
        for bp in batches:                                   # one more try for any batch that failed above
            n = int(bp["batchNo"])
            if out.get(bp["batchNo"]) or str(n) in done: continue
            log(f"  b{n} retry")
            try:
                out[bp["batchNo"]] = post_one_batch(job, n, stages, bqty(bp.get("batchQty") or 1))
                errors[:] = [e for e in errors if not e.startswith(f"pmr {job['docName']} batch {n}:")]
            except DesktopLocked: raise
            except Exception as e:
                log(f"  b{n} retry FAILED:", e)
                try: cleanup_pmr_leftovers()
                except Exception: pass
        return out

    def post_one_batch(job, n, stages, q=1):
            maybe_census("PMR b%d start" % n)
            step(f"b{n} open PMR form",    open_pmr_form)
            step(f"b{n} pending job",      lambda: pick_pending(job["docName"]))
            # (the old "right job" step read Link Info's Boms box, which always came back empty -- ~35 s per PMR for no check.
            #  pick_pending now refuses to press Enter unless the job's own name is in the Pending List.)
            step(f"b{n} link info",        lambda: link_info(stages, q))
            step(f"b{n} batch allocation", lambda: batch_allocation(n))
            def size_box(aid):
                e = aid_el(aid, "Edit")
                if e is None: raise RuntimeError("PMR size box %s not found" % aid)
                return e
            step(f"b{n} actual job size",  lambda: set_edit(size_box("586228"), q))
            # Operator (2026-11-20): Executed Job Size is also set to 1 by hand before Post (aid 586229, right of Actual).
            step(f"b{n} executed job size", lambda: set_edit(size_box("586229"), q))
            ai_note(f"PMR b{n}")                                                    # 'Made by AI' in the narration
            # (the 'linked to the job' check already ran at the end of link_info -- not repeated here: it re-walked all of PACT)
            # SPEED (2026-12-01): the doc no. is only read when PACT's 'Saved as' banner does not give the number
            no = "?"
            if NOPOST:
                log("  NOPOST: PMR filled, stopping before Post"); return None
            res = {}
            step(f"b{n} post", lambda: res.setdefault("no", post_doc()))
            pmr_no = res.get("no")
            if not pmr_no:
                try: no = doc_number()
                except Exception: pass
            if not pmr_no and onscreen_named(win(refresh=True), "[Draft]"):
                # Still a Draft after Post -> PACT did NOT post it (CONFIRMED 2026-11-20: an unlinked, empty PMR). Fail the
                # batch so it is retried, instead of parking it as 'unconfirmed'.
                raise RuntimeError("Post did not go through - the PMR is still a Draft")
            if not pmr_no:
                # Post was clicked but PACT showed no 'Saved as' toast: record it as UNCONFIRMED so a retry
                # never posts it a second time; a person checks PACT.
                pmr_no = "unconfirmed (doc %s) - check PACT" % no
            ledger_put(job["docName"], n, pmr_no)
            # Operator (2026-12-01): close our own posted PMR right away. Left open, the NEXT run spent 1-5 minutes closing
            # it (on 01-12 PACT was slow and it took 5.5 min). It is the front tab now, so this is quick.
            t1 = _t.time()
            try:
                close_pmr_tabs(2); log("  closed the posted PMR tab (%.1fs)" % (_t.time() - t1))
            except Exception as e:
                log("  could not close the posted PMR tab:", e)
            return pmr_no

    if not desktop_active():
        try:
            import pact_lock; pact_lock.ensure_desktop(log)     # remote window closed -> move the session to the console
        except Exception as e:
            log("ensure_desktop failed:", e)
    if not desktop_active():
        write_result("retry", [], [], note="PACT desktop is locked/disconnected - will retry"); return
    try:
        win(refresh=True)                             # size check up front: a too-small screen waits, it doesn't fail
        try:                                          # one diagnostics line: DPI + window rects (UIA vs Win32)
            import ctypes
            from ctypes import wintypes
            u = ctypes.windll.user32; hw = win().handle; rc = wintypes.RECT(); u.GetWindowRect(hw, ctypes.byref(rc))
            aw = u.GetAwarenessFromDpiAwarenessContext(u.GetThreadDpiAwarenessContext())
            log("  dpi: window %s system %s awareness %s | win32 rect (%d,%d,%d,%d) | uia rect %s"
                % (u.GetDpiForWindow(hw), u.GetDpiForSystem(), aw, rc.left, rc.top, rc.right, rc.bottom, win().rectangle()))
        except Exception as e:
            log("  dpi check failed:", e)
    except DesktopLocked as e:
        write_result("retry", [], [], note=str(e)); return
    except Exception:
        pass                                          # e.g. PACT not open: the first step reports it as before
    if req.get("groupTest"):                      # python pmr_agent.py --create-group YYYY-MM-DD
        try:
            got = (open_add_jobs(), group_select_or_create())[1] if os.environ.get("PMR_GROUP_NOSAVE") != "1" else create_group(AI_GROUP, f"{date[8:10]}/{date[5:7]}/{date[0:4]}")
            write_result("ok", [], [], note="group: %s" % got)
        except Exception as e:
            write_result("error", [], [], note="group: %s" % e)
        return
    led = ledger_load()
    unconfirmed_now = set()                       # jobs saved in THIS run without PACT's "Saved as" confirmation
    for job in req["jobs"]:
        if PMR_ONLY:
            jobs_out.append({"bomCode": job["bomCode"], "docName": job["docName"], "jobNo": "(existing)"}); continue
        prev = led.get(job["docName"], {}).get("jobNo")
        if prev:
            log("create_job: already created earlier ->", prev, "|", job["docName"])
            progress_skip(14, "job created earlier")
            jobs_out.append({"bomCode": job["bomCode"], "docName": job["docName"], "jobNo": prev}); continue
        try:
            job_no = create_job(job)
            if job_no: ledger_put(job["docName"], "job", job_no)
            if str(job_no or "").startswith("unconfirmed"):
                unconfirmed_now.add(job["bomCode"])
                errors.append(f"job {job['docName']}: Save not confirmed - check PACT's Jobs list; if the job is there "
                              f"with the right product, re-queue to post its PMRs")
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
        jo = next((x for x in jobs_out if x["bomCode"] == job_code), None)
        # CONFIRMED 2026-11-30: a job whose save was NOT confirmed (it had the wrong BOM) got its PMR linked to whatever
        # row the Pending List had selected. PMRs only for jobs PACT confirmed (or an operator re-queued after checking).
        if jo is not None and (not jo["jobNo"] or job_code in unconfirmed_now):
            log("  skip PMRs for", job_code, "- its Job was not created / not confirmed")
            for b in batches:
                pmrs_out.append({"jobBomCode": job_code, "batchNo": b["batchNo"], "pmrNo": None})
            continue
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
    try:                                              # CONFIRMED 2026-11-23: connecting to the box sent Ctrl+C to the robot
        import signal; signal.signal(signal.SIGINT, signal.SIG_IGN)   # windows and killed runs mid-way -> ignore it
    except Exception: pass
    if len(sys.argv) < 2:
        write_result("error", [], [], note="no request file"); return
    if sys.argv[1] == "--create-group" and len(sys.argv) > 2:
        # Test: open Add Jobs and select the day's group, creating it if missing.
        # PMR_GROUP_NOSAVE=1 -> only open the Add Jobs Group panel, fill it, dump controls, no Save.
        live_run({"group": {"productionDate": sys.argv[2]}, "jobs": [], "pmrs": [], "groupTest": True})
        return
    req = json.load(open(sys.argv[1], encoding="utf-8"))
    log(f"request: {len(req.get('jobs', []))} jobs, {len(req.get('pmrs', []))} pmrs, live={LIVE}")
    try:
        (live_run if LIVE else dry_run)(req)
    except Exception as e:
        write_result("error", [], [], note=f"{type(e).__name__}: {e}")

if __name__ == "__main__":
    main()
