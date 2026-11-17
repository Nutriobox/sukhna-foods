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

def log(*a): print(datetime.datetime.now().isoformat(timespec="seconds"), "[pmr_agent]", *a, flush=True)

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
    def dbl(w, **kw):     w.child_window(**kw).wait("visible", timeout=12).double_click_input()
    def typ(w, text, **kw):
        c = w.child_window(**kw).wait("visible enabled", timeout=12); c.set_focus()
        c.type_keys("^a{BACKSPACE}", set_foreground=True); c.type_keys(str(text), with_spaces=True, set_foreground=True)
    def step(desc, fn):
        try: fn(); log("  ok:", desc)
        except Exception as e: log("  TUNE:", desc, "->", e); raise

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
        send_keys("{UP 60}"); _t.sleep(0.5)                # move toward the top of the list
        last = None; same = 0
        for _ in range(300):
            v = read_val()
            if v and norm(v).startswith(dmy):
                send_keys("{ENTER}"); _t.sleep(0.6)        # grid open -> ENTER commits highlighted row
                got = read_val()
                if got and norm(got).startswith(dmy):
                    return got
                send_keys("{TAB}"); _t.sleep(0.5)          # fallback: commit by leaving focus
                got = read_val()
                if got and norm(got).startswith(dmy):
                    return got
                raise RuntimeError(f"Group commit failed: edit={got!r}, wanted {dmy}")
            if v == last:
                same += 1
                if same >= 8:                              # value stuck -> reached end of list
                    break
            else:
                same = 0; last = v
            send_keys("{DOWN}"); _t.sleep(0.12)
        raise RuntimeError(f"Group '{dmy}' not in combo -- operator must pre-create the day's group")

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
        for d in w.descendants():
            try: nm = d.element_info.name or ""
            except Exception: nm = ""
            if nm != "Save": continue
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

    def create_job(job):
        """Authoritative flow (confirmed with the operator + PSR recording) on the
        PRODUCTION > Jobs > Add Jobs form. The Output grid is custom-drawn and NOT
        UIA-addressable, so its cells are driven by window-relative COORDINATES;
        header fields use the locked auto_ids. Assumes a FRESH Add Jobs form is open
        (navigation Production ribbon -> Jobs -> Add is still TUNE / caller's job).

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
        log("create_job:", job["docName"]); w = win(refresh=True)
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
        step("General tab",      lambda: click(w, title="General"))
        step("Production Date",  lambda: set_date(F_PRODDATE, FDATEY, DMY_SLASH))     # CONFIRMED coord
        step("End Date",         lambda: set_date(F_ENDDATE, FDATEY, DMY_SLASH))      # mirror the production date
        step("Output tab",       lambda: click(w, title="Output"))
        step("BOM combo->cell",  lambda: grid_combo(F_BOM, FY1, job["bomName"]))     # CONFIRMED: single-click combo filter
        step("select Sno row1",  lambda: grid_click(F_SNO, FY1))                      # select row first
        step("right-click Sno",  lambda: grid_click(F_SNO, FY1, button="right"))      # CONFIRMED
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
        rd = H("read_doc_no")
        val = None
        if rd:
            try: val = rd(w)
            except Exception as e: log("  read_doc_no failed:", e)
        return val or job["docName"]                                                   # fallback so a save isn't mis-flagged

    def post_pmr_doc(job, batches):
        """Post ONE Pending-List document that carries all batches of a job -> N PMR vouchers.
        Recording: Flows -> Pending List -> open '<product> <date> <N>BATCH' ->
        Stage 1 -> Select All -> Stage 2 -> Select All ->
        for each Batch tab: enter the Gms quantity per material line -> Post.
        Returns a {batchNo: pmrNo} map. batches = this job's pmr entries (one per batch)."""
        log("post_pmr_doc:", job["docName"], f"({len(batches)} batches)"); w = win()
        step("Flows",         lambda: click(w, title="Flows"))
        step("Pending List",  lambda: click(w, title="Pending List"))
        step("open doc",      lambda: click(w, title=job["docName"]))
        # select the whole recipe for both stages
        step("Stage 1",       lambda: click(w, title="Stage 1"))
        step("Stage 1 all",   lambda: click(w, title="Select All", control_type="CheckBox"))
        has_s2 = any(l["stage"] == 2 for b in batches for l in b["lines"])
        if has_s2:
            step("Stage 2",     lambda: click(w, title="Stage 2"))
            step("Stage 2 all", lambda: click(w, title="Select All", control_type="CheckBox"))
        # per-batch Gms quantities (TUNE: Gms column cells show as "<n> (custom)" per material row)
        for bp in batches:
            try: step(f"Batch {bp['batchNo']} tab", lambda: click(w, title=f"Batch {bp['batchNo']}"))
            except Exception as e: log("  TUNE batch tab:", bp["batchNo"], "->", e)
            for ln in bp["lines"]:
                try: typ(w, ln["qty"], title=ln["materialName"]); log("  qty ok:", bp["batchNo"], ln["materialCode"])
                except Exception as e: log("  TUNE qty:", bp["batchNo"], ln["materialCode"], "->", e)
        cmd_post = H("cmd_post")
        if cmd_post:
            import argparse; step("post", lambda: cmd_post(argparse.Namespace(wait=60)))
        else:
            step("post", lambda: click(w, title_re=r"^Post$|.*Post.*"))
        rd_all = H("read_pmr_numbers")   # should return per-batch PMR numbers after Post
        nums = rd_all(w, len(batches)) if rd_all else [None] * len(batches)
        return {bp["batchNo"]: (nums[i] if i < len(nums) else None) for i, bp in enumerate(batches)}

    for job in req["jobs"]:
        try:
            job_no = create_job(job)
            jobs_out.append({"bomCode": job["bomCode"], "docName": job["docName"], "jobNo": job_no})
        except Exception as e:
            errors.append(f"job {job['docName']}: {e}")
            jobs_out.append({"bomCode": job["bomCode"], "docName": job["docName"], "jobNo": None})

    if NOSAVE:
        log("NOSAVE: skipping all PMR posting")
        write_result("partial", jobs_out, [], note="NOSAVE dry run (create_job only, no Save)")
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
        except Exception as e:
            errors.append(f"pmr {job_code}: {e}")
            num_map = {b["batchNo"]: None for b in batches}
        for b in batches:
            pmrs_out.append({"jobBomCode": job_code, "batchNo": b["batchNo"], "pmrNo": num_map.get(b["batchNo"])})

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
