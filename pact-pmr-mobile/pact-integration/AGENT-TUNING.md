# Tuning `pmr_agent.py` to live PACT — checklist

Everything around the agent is built and dry-run-verified (app → Supabase →
`pmr_watcher.py` → agent → write-back → Submitted tab). The **only** work left is
filling in the real PACT clicks in `pmr_agent.py`'s `create_job()` and `post_pmr()`.
This is the same iterative UI-automation your `pact_agent.py` dispatch flow went
through (its `.bak_*` patch history). Budget ~1–2 focused hours on the box.

## 0. Safety (read first)

Two independent gates — PACT is touched only when **both** are set:
- `C:\pact\ARM_PMR` exists **and**
- env `PMR_LIVE=1`.

Rules:
- Tune with the watcher **stopped** and `ARM_PMR` **absent**. Run the agent by hand
  (below) so you control every run.
- First real posts: use **one fresh production day** no one else is posting.
- `create_job`/`post_pmr` raise on the **first** control they can't find (the `step()`
  wrapper), so early runs fail *before* any Save/Post — they can't create a voucher
  until every prior step is mapped. Only once navigation is fully mapped does it reach
  Save/Post, so do that first real Save under supervision.
- If a wrong/duplicate voucher is ever created, you already have `cancel_old_jobs.py`.

## 1. Put the full agent on the box

The box currently has the **dry-run placeholder** `C:\pact\pmr_agent.py`. Replace it
with the full recording-based draft from this repo:
`pact-integration/worker/pmr_agent.py` (has `create_job`/`post_pmr` scaffolds,
`PMR_LIVE` gate, `step()` logging, and the discovered control IDs). Copy it to
`C:\pact\pmr_agent.py` (paste via a here-string, or commit to the repo and pull).
It needs **pywinauto** (already installed — `pact_agent.py` uses it).

## 2. Iteration loop (fast, no app/watcher needed)

Make a one-job request file and run the agent directly, watching the log:

```powershell
cd C:\pact
# a minimal request to post (edit bomName/date to a real product + fresh day):
@'
{"group":{"productionDate":"2026-11-20","createdBy":"tuning"},
 "jobs":[{"bomCode":"BOM000158","bomName":"65 MASALA (1 KG)","docName":"65 MASALA (1 KG) 20-11-2026 1BATCH","batches":1,"isPack":false}],
 "pmrs":[{"jobBomCode":"BOM000158","batchNo":1,"bomCode":"BOM000158","bomName":"65 MASALA (1 KG)","lines":[{"materialCode":"RM0075","materialName":"Basa Fish","qty":100,"uom":"Gms","stage":1}]}]}
'@ | Set-Content C:\pact\tune_req.json -Encoding utf8
$t=[System.IO.File]::ReadAllText("C:\pact\tune_req.json").TrimStart([char]0xFEFF); [System.IO.File]::WriteAllText("C:\pact\tune_req.json",$t,(New-Object System.Text.UTF8Encoding($false)))

# open PACT, log in, then:
$env:PMR_LIVE="1"; python pmr_agent.py tune_req.json
type pmr_result.json
```

Read the log. Each UI action prints `ok: <desc>` or `TUNE: <desc> -> <error>`. The
first `TUNE:` line is the control to fix next.

## 3. Mapping a control

When a step fails, find the real control with the inspectors already on the box
(`inspect_pact.py` exact-title, `inspect2.py` all interactive controls — run with PACT
on the relevant screen), or `pact_agent.py`'s own helpers. Then edit that `step(...)`
in `pmr_agent.py` to use the right selector — prefer, in order:
`auto_id="..."` (if unique) → `title="...", control_type="..."` → parent/child
navigation (for repeated `PART_EditableTextBox` / `PART_Button`). Reuse
`pact_agent.py` helpers where they fit: `set_combo`, `pick_list_item`, `read_doc_no`,
`cmd_post`, `_write_result`.

## 3a. CONFIRMED on the box — live pairing 2026-11-15 (supersedes §4/§5 below)

**Screen:** the job is created on **PRODUCTION ▸ Jobs ▸ Add** → the **"Add Jobs"** form
(not "Add Cost Center" — the recording's `AddCostCenterViewModel` label was misleading).
PACT runs **maximized at 1366×728**.

**The Output grid is custom-drawn and NOT UIA-addressable** — `descendants()` finds 0
`DataItem`/`Table`/`DataGrid`; `from_point` only ever returns the `TabControl` wrapper.
So grid cells must be driven by **window-relative coordinates** (fractions of the
maximized window). Header fields use locked `auto_id`s.

**Locked header auto_ids (proven with `fill_job.py`):**
| Field | auto_id |
|---|---|
| Group (production-date combo) | `2269` (type `dd-mm-yyyy` + `{ENTER}` filters to the day's group) |
| Name (product/doc) | `2267` (set by clipboard paste — keeps parens) |
| Job Size | `2323` |
| BatchSeqNo | `2275` · Status `2268` · Currency `557015` |

**`create_job` recipe (authoritative — from the operator):**
1. Group combo (`2269`) = production-date group.
2. Click **Output** tab.
3. **Paste** `bomName` into the **BOM cell**, row 1 (`fx≈0.13, fy≈0.60`). — **OPEN: manual
   paste works, automation does NOT land yet (see §3b).**
4. **Left-click the Sno cell to SELECT the row, THEN right-click it** (`fx≈0.055, fy≈0.60`)
   → click **"All Stages"**. — **CONFIRMED loads Stage 1 + Stage 2.**
   - Gotchas: the left-click-to-select is **required** or no menu appears. The context
     menu is **hosted inside the PACT window** — locate it with
     `w.child_window(title="All Stages", control_type="MenuItem")`, NOT the global
     `find_elements` (which returns []).
5. Grid **Size** col = batch count; **Unit** col = `BOM`. — **OPEN / still TUNE.**
   My coordinate edits (`Size fx≈0.44`, `Unit fx≈0.54` at `fy 0.60`) **misfired**: result
   was **3 rows** (a duplicate), row 1 Unit=`QTY` not `BOM`, and a stray `4173.913` in a
   Size cell. Clean target from the manual form = **2 rows, each Size=4 / Unit=BOM**.
   Next: calibrate per-row (rows at `fy≈0.60` and `≈0.645`), and check whether Size/Unit
   actually need editing or just inherit from Job Size (the manual form had them right
   without touching each cell).
6. **Name** (`2267`) = `docName`; **Job Size** (`2323`) = batch count; click **Save** (`title="Save"`).

**`post_pmr` side:** NOT yet tuned (Pending List → Stage 1/2 Select All → per-batch Gms
→ Post). Next session. The dry-run pipeline (app → Supabase → watcher → agent → Submitted)
is fully proven, incl. secondary-packaging expansion.

Current `pmr_agent.py` `create_job` already encodes steps 1–4, 6 as above; step 5 is
flagged TUNE in-code.

## 3b. BOM-cell input — SOLVED: it is an editable autocomplete combo (2026-11-16)

The Output-grid BOM cell is **an editable autocomplete combo**, not a paste target. The
operator confirmed the mechanism: **single-click the cell → type (or paste) the BOM name →
a filtered dropdown opens (BOM Name / BOM Code / BOMID columns) → the matched row commits
and binds the BOMID.**

Why the old attempts failed: they used a **double**-click, which never opened the editable
combo (the row just highlighted). A **single** click opens it.

`pmr_agent.py` now uses `grid_combo(fx, fy, text)` (replaced `grid_paste`): single-click →
`^a{BACKSPACE}` → paste the **exact full** BOM name via clipboard (keeps parens) → `{ENTER}`.
The exact full name is required because near-duplicates exist (e.g. `ALOO SABJI (1 KG)` vs
`ALOO SABJI - APNI MANDI (1 KG)`); the exact name filters to a unique row. Commit key is
`{ENTER}` (TUNE: `{DOWN}{ENTER}` if Enter ever fails to bind the BOMID).

Test `tune_combo.py` ran clean on the box (All Stages menu found + clicked with no error,
which only works on a selected row with a bound BOM) — **pending the form screenshot** to
visually confirm the BOM text + loaded stage rows.

**Clipboard: pyperclip is NOT installed on the box.** `pmr_agent.py` sets the clipboard via a
stdlib helper `_clip_set(text)` that shells out to PowerShell `Set-Clipboard` (value passed
through the `PMR_CLIP` env var so quoting never mangles parentheses/spaces; `CREATE_NO_WINDOW`
so no console flash). Both `paste_literal` (Name field) and `grid_combo` (BOM cell) use it.
No pyperclip import remains.

## 3c. Full operator recipe incl. GROUP creation (2026-11-16)

Each production day is a **Group** named by the production date. **Production date = today + 1
day** (next-day production). Jobs live under their date's group.

**Create the group (only if the production-date group does not exist yet):**
1. Click **Group**.
2. Set the group **name = the production date** (same date selected in the app).
3. Open the **calendar** and select the **same production date**.
4. **Save** → group created.

**Create a job (group exists):**
1. Select/tap the group.
2. Click **Add**.
3. Click **Details** → select the **production date**.
4. **Output** tab → paste the job (BOM) name into the BOM cell, row 1 (the §3b combo).
5. **S.No 1** → right-click → select the 1st option **"All Stages"**.
6. **Size** column = batch size (batch count).
7. **Unit** column = `BOM`.
8. **Name** = `<BOM name> <space> <date> <space> <batch size>` (the agent types `job["docName"]`
   verbatim — keep app-generated docName == the PACT Name so `post_pmr` can find it in Pending List).
9. **Job Size** = batch size.
10. **Save** → job posted.

Open vs the current agent: `create_job` selects the group by typing the date into combo `2269`;
it does NOT yet CREATE the group if missing, nor use the explicit Add → Details → production-date
steps. To wire next: group-exists check → create-group subroutine; Details/production-date step.

**Group combo** also needs a robust selection method: typing `dd-mm-yyyy`+Enter left it empty;
`{DOWN}{ENTER}` picked the wrong value. Manual dropdown selection of the dated group works.
Open: type-to-filter then pick the matching item, or auto-create the group if missing.

## 3d. Output-grid flow FULLY CONFIRMED on the box (2026-11-17)

**Root cause of all earlier flakiness: the PACT window was often MINIMIZED.** Win32
`EnumWindows` showed only two PACT windows: a 1x1 `GDI+ Window (PACT.VIEW.exe)` helper and the
real shell `PACT RevenU ...`, the latter `min=True` (parked at -32000). Coordinate clicks
silently miss a minimized window → empty grid. `.window(title_re=...)`/`.windows()` also
resolved inconsistently (sometimes a stale 1024-wide window, sometimes the phantom).

**Fix (now in `pmr_agent.py` `win()`):** find the shell window by Win32 EnumWindows (title has
`RevenU`, not `GDI+`), `ShowWindow(SW_RESTORE)` then `ShowWindow(SW_MAXIMIZE)`,
`SetForegroundWindow`, bind pywinauto by handle, cache it. `create_job` calls `win(refresh=True)`.
Maximized size is a stable **1366×728**, so the grid fractions are now reliable.

**Confirmed grid cells (maximized 1366×728, fractions of the window):**
| Cell | fx | mechanism |
|------|----|-----------|
| Sno (row 1) | 0.055 | left-click to select, right-click → **All Stages** MenuItem |
| BOM (row 1) | 0.13 | editable combo: single-click → paste exact name → Enter (`grid_combo`) |
| Size (row 1) | 0.44 | numeric: single-click → clear → type → TAB (`grid_num`) |
| Unit (row 1) | 0.54 | **dropdown**: click → click to open → type-ahead `BOM` → Enter (`grid_pick`) |
| **row-1 Y** | **FY1 = 0.64** | 0.60 lands on the column HEADER when window top=0 — that was the flaky bug |

Observed, all correct: BOM commits + binds BOMID; **All Stages creates two rows** (row1 Stage 2
output, row2 Stage 1 WIP); **Size on the Stage-2 row auto-computes the Stage-1 input qty**
(e.g. 4 batches → 4173.91 Gms — normal PACT multi-stage math, not a bug); **UOM auto-fills**
(Kg / Gms); Unit `BOM` selected via type-ahead. The Unit combo's ListItems have **no usable
UIA titles** (all `PACT.COMMON.ComboBoxItems`, 0-rects) and **paste does not work** on it —
type-ahead is required.

Robust Y anchor available if fractions ever drift: the **Output tab** (`title="Output"`,
Static) bottom ≈ 408 and row 1 ≈ 465, i.e. row1_y ≈ Output.bottom + 57 (position-independent).

## 3e. Full create_job DRY RUN + the Group combo problem (2026-11-17)

A full no-save dry run (`PMR_NOSAVE=1`, or the standalone `tune_full.py`) that mirrors
`create_job` 1:1 confirmed **everything except Group**:
- **Name** (`2267`) via `paste_literal` → `ALOO SABJI (1 KG) 15-11-2026 4BATCH` ✅
- **Job Size** (`2323`) via `typ` → 4 ✅
- Grid row 1: BOM / Stage 2 / Size 4 / Unit BOM / UOM Kg ✅ (plus auto Stage-1 rows)

**Group combo (`auto_id 2269`) is the one unsolved piece.** It is an *editable* custom
ComboBox whose items are `System.Data.DataRowView` with **no UIA-readable text**
(`texts()` → 8× 'System.Data.DataRowView', `descendants("ListItem")` → []). Tried:
- `typ(date)+Enter` → sets invalid partial text, field goes **red** (empty).
- open dropdown (click arrow at `rect.right-12`) + type-ahead the date → **no match** (None).
- open + `{DOWN}{ENTER}` → selects the **first** item (`01-05-2026`), i.e. wrong group.
Because item text isn't readable, neither type-ahead nor index selection lands the right
group reliably.

**Decision needed / next approaches:**
1. **Create the group each run** per §3c (Group → name=date → calendar=date → Save). Since
   production is next-day and each day is a new group, creation may be the natural path and
   avoids selecting from the unreadable dropdown. Needs the create-group flow tuned.
2. Coordinate-click the dropdown item (open → screenshot/derive the Nth row's Y → click).
   Works for a one-off but is position-fragile; viable if groups are pre-created and the
   target's position is deterministic.

Everything else in `create_job` is confirmed. `create_job` has NOT been run end-to-end
**with Save**, and the whole `post_pmr` side is still untuned.

### 3f. Group combo — SOLVED (edit-child DOWN-scan), confirmed on the box 2026-11-17

The Group combo (`auto_id 2269`) is a **WPF editable combo**: `combo.handle` is `None`
(so **no** Win32 `CB_*` messages), and when opened its dropdown rows are `ListItem`s of
class `PACT.COMMON.ComboBoxItems` whose **label text is custom-GDI-drawn and invisible to
UIA** — `window_text()` returns the type name, `element_info.name` the type name, and the
items have **no child Text elements** (`child_texts=[]`). So item-by-text matching and
`SelectionItem.select()` are both impossible, and keyboard type-ahead collides on date
prefixes.

The dropdown is actually a **~200-row lookup grid** (Name/Code columns, `Count: 198`), and
its rows are **GDI-drawn / UIA-invisible** too, so clicking a read row is out. **Typing is
rejected** (free text → `ENTER` clears it; it does NOT filter/navigate). The ONLY thing that
moves the grid selection is **arrow keys**, and the combo's **Edit child**
(`combo.children(control_type="Edit")[0]`) IS readable and updates to each row as you arrow.
The list is **date-sorted ascending** (lexicographic `dd-mm-yyyy`).

**CRUCIAL gotcha:** `{DOWN}` only walks reliably while the dropdown GRID is **OPEN**. With
it closed, `{DOWN}` **stalls at a scroll boundary (~row 60)** — that is exactly why the
first integrated run stuck at `11-09-2026`. Also: a huge `{UP 250}` kills subsequent
`{DOWN}`, and `{PGDN}` doesn't advance this grid at all.

So `select_group(w, dmy)` does:
1. click the editable text area (left side, `rect.left+30`, NOT the arrow) to focus;
2. **`{F4}` to OPEN the grid** (so `{DOWN}` doesn't stall);
3. `{UP 60}` toward the top;
4. `{DOWN}` (0.12s apart) reading the Edit value, **cap ~300** (grid has ~200 rows);
5. stop when `norm(value)` **startswith** the production date — `norm` maps `/`→`-` because
   some groups display `dd/mm/yyyy`; also suffix-tolerant;
6. `{ENTER}` commits the highlighted row (fallback `{TAB}`); re-read to verify.

Proven run (`TARGET=17-11-2026`, grid open): DOWN-walked `06-08 → 09-09 → 12-11 → 16-04` and
matched at **row 73** `17-11-2026`, `after ENTER: 17-11-2026` → **committed** (field shows
`17-11-2026`). Wired into `pmr_agent.py` as `select_group()`, replacing the old flaky
`typ(DMY, auto_id="2269")+Enter`.
**Contract:** the operator pre-creates the day's group named so its display string starts
with the production date in `dd-mm-yyyy`.

### 3g. create_job PROVEN end-to-end WITH Save — real voucher created 2026-11-17

Two more pieces closed the loop:
- **General-tab Production Date (REQUIRED).** The form does NOT default it for next-day
  production, and an empty Production Date silently blocks Save. `create_job` now, right
  after Group select, clicks the inner **General** tab and sets **Production Date** at window
  fraction **(0.117, 0.673)** and **End Date** at **(0.316, 0.673)** via `set_date()` —
  single-click, clear, type `dd/mm/yyyy`, TAB. Confirmed: typing `18/11/2026` set the field.
- **Toolbar Save.** The real Save is the TOP toolbar floppy — a Static **`Save`** label at
  ~y173 (icon just above it). There are several `Save` labels (and a decoy `auto_id='Save'`
  Button at y405 that only adds a grid row); `save_form()` picks the **topmost on-screen**
  `Save` label and clicks the icon above it. `is_visible()` is False on these (WinForms
  quirk), so the click is by coordinate, not a `wait('visible')`.

Full confirmed run (`PMR_LIVE=1`, no NOSAVE, fresh form): every step logged `ok`
(Group select → General tab → Production Date → End Date → Output → BOM → All Stages →
r1/r2 Size+Unit → Name → Job Size → **Save**), PACT showed **"Saved as 'A003166'"**, and
`pmr_result.json` was `status:"ok"`. `read_doc_no` returned empty, so `jobNo` currently
falls back to `docName` — a follow-up could parse the "Saved as '<code>'" banner to capture
the real voucher code (e.g. A003166).

**create_job is DONE.** Remaining: tune the whole `post_pmr` side (Pending List → Stage 1/2
Select All → per-batch Gms → Post → read PMR numbers).

## 4. The PACT step sequence (from the PSR recording — historical; see §3a for the truth)

### `create_job(job)` — Add Cost Center voucher
1. Double-click **DB View** (`PACT.VIEWMODEL.DBViewViewModel`).
2. **Cost Center** (`PACT.VIEWMODEL.CostCenterViewModel`) → pick the tree node.
3. **Add** (`PACT.VIEWMODEL.AddCostCenterViewModel`).
4. **Show Calendar** → select the production day. *(discovered: Button
   title `Show Calendar`, auto_id `PART_Button` — non-unique, select by title.)*
5. Choose the **product** = `job['bomName']` (the "Output" area; a combo /
   checked-list — see `txtCheckedlistboxSearch` + `btnFilter`).
6. Set the **batch count** = `job['batches']` (drives the `… NBATCH` doc name).
7. **Save** *(discovered: Button auto_id `Save`; confirm vs `PSave`)*.
8. Read the created doc number → return it (`read_doc_no`).

### `post_pmr(job, bp)` — one batch PMR — DETAILED from the recording (2026-11-20)
Source: `Downloads\job Recording\Recording_20261114_1405.mht`, steps 41–111 (ALOO SABJI (1 KG)
15-11-2026 4BATCH, posted as Batch 1 then Batch 2; screenshots survive for steps 87–111).
One PMR document = ONE batch. Per batch:
1. Open a new **Production Material Request** document (tab `PACT.VIEWMODEL.AddEditDocumentViewModel`).
   Recording: Flows (text) in the DB View tab → double-click → the PMR form opens. TUNE how to reach it.
2. Header right side: **Link = "Jobs"** (combo, default), **Pending List [Open]** → a `Dialog` with a
   `SearchDocument` list of pending jobs → click the job's docName (`ALOO SABJI (1 KG) 15-11-2026 4BATCH`)
   → confirm (keyboard).
3. **Link Info** dialog (`Dialog` > `Link`): Boms = the product, **Stages = Stage 1**,
   **Remaining Qty = 1** (one batch; Quantity shows the job's 4) → **Select All** checkbox → the lower grid
   fills with Stage-1 lines scaled to one batch (e.g. Water 307,200 → 76,800 Gms).
   Then **Stages = Stage 2**, Remaining Qty = 1, **Select All** (skip for stage-1-only pack BOMs).
   → **Ok** (✓ button bottom-centre; Close ✗ beside it). Buttons "Select All Stages / Select All Boms" exist too.
4. Back on the form the lines grid is filled (Stages / Item Group / Product Code / Product Name / Units /
   Qty / UnitPrice / Value / Warehouse). Extra Fields: Productionorder = the job (auto), Production Date
   (auto from job), JOB Size (auto, e.g. 4), Location = Factory.
   - **Batch Allocation \*** = `Batch <n>` — a Name/Code lookup GRID (Batch 1…28, Count 28; NOT sorted
     numerically: … Batch 19, Batch 2 …) → likely the same edit-child DOWN-scan as the Group combo.
   - **Actual Job Size \*** = 1 → Executed Job Size becomes 1, Balance = JOB Size − executed.
5. **Post** (toolbar: New / Post / Delete / Post &…) → read the Doc No (e.g. `26-27/` + `9487`).
Repeat for the next batch (Pending List again → same job → Remaining Qty 1 → Batch n+1).

### `post_pmr(job, bp)` — original short draft
1. **Pending List** → open `job['docName']` (in a Dialog).
2. **Stage 1** → **Select All** *(checked-list: `txtCheckedlistboxSearch` + `btnFilter`
   + per-row CheckBox + a `Select All` checkbox)*.
3. **Stage 2** → **Select All** (only if `bp['lines']` has any `stage==2`).
4. Enter per-line **quantities** from `bp['lines']` (match each grid row by
   `materialCode` / `materialName`; unit is `Gms` etc.).
5. **Post** (`cmd_post`) → read the PMR number → return it.

## 5. Discovered control IDs (from inspect2.py — confirm each)

| Purpose | Selector |
|---|---|
| Calendar button | `title="Show Calendar"` (auto_id `PART_Button` repeats) |
| Save | `auto_id="Save"` (also `PSave`/`PDetail`/`PCancel`) |
| Material search | Edit `auto_id="txtCheckedlistboxSearch"` |
| Material filter | Button `auto_id="btnFilter"` |
| Combos | `auto_id` `lstLocation`, `lstDivision`, `drpType` |
| Editable combo text | Edit `auto_id="PART_EditableTextBox"` (NON-UNIQUE — by parent) |

## 6. Data contract (what the agent gets/returns)

**Input** `pmr_request.json` = `production_jobs.payload`:
`{ group:{productionDate,createdBy}, jobs:[{bomCode,bomName,docName,batches,isPack,parentBomCode}],
   pmrs:[{jobBomCode,batchNo,bomCode,bomName,lines:[{materialCode,materialName,qty,uom,stage}]}] }`

**Output** `pmr_result.json` (the watcher writes it back to `production_jobs.result`):
`{ status:"ok"|"partial"|"error",
   jobs:[{bomCode,docName,jobNo}],
   pmrs:[{jobBomCode,batchNo,pmrNo}], note }`

`status` must be `ok` only when **every** job + pmr got a real number; `partial` if
some did; `error` if none. Keep `_write_result` writing those shapes.

## 7. Go live

Once `create_job`/`post_pmr` post one job + its batches cleanly by hand:
1. Register `pmr_watcher.py` as a scheduled task **in the interactive Administrator
   session** (so pywinauto can drive PACT), same as your other watchers.
2. Set `PMR_LIVE=1` in that task's environment.
3. `type nul > C:\pact\ARM_PMR` to arm it.
4. Submit **one** day from the app, watch it post in PACT, confirm the numbers on the
   Submitted tab. After a few clean days it's hands-off.

**Golden rule (same as dispatch):** exactly one thing posts to PACT. Keep `ARM_PMR`
absent until you're ready; `PMR_LIVE` is the second gate so dry-runs never fire.
