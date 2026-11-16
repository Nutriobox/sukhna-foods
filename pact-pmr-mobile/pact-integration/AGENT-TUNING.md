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

## 3b. BOM-cell input — the one remaining blocker (2026-11-16)

The Output-grid BOM cell is the sole blocker for live `create_job`. Everything around it
(Group combo, Sno left-click→right-click→All Stages, header auto_ids) is working.

**What was tried, all failed to land text in the cell (row highlights yellow, cell stays empty):**
- `send_keys` typing into the cell (with paren-escaping).
- `tkinter` clipboard + double-click + `^v` (tkinter clipboard unreliable on the box).
- `Set-Clipboard` + double-click + `^a^v` + Enter — console reported "pasted", cell empty.

Manual paste by the operator **works**. So the cell's edit entry is something the automated
double-click isn't triggering (likely a lookup/search popup or a combo that opens on click,
and the paste/Enter dismisses it without committing). **Needs the operator to demonstrate the
manual mechanism** (click the empty BOM cell → screenshot what opens: inline edit box? search
popup? dropdown? "…" button? → paste/type the name → screenshot how it's confirmed), then
replicate that exact interaction instead of a blind double-click.

**Clipboard: pyperclip is NOT installed on the box.** `pmr_agent.py` now sets the clipboard
via a stdlib helper `_clip_set(text)` that shells out to PowerShell `Set-Clipboard` (value
passed through the `PMR_CLIP` env var so quoting never mangles parentheses/spaces;
`CREATE_NO_WINDOW` so no console flash). Both `paste_literal` (Name field) and `grid_paste`
(BOM cell) use it. No pyperclip import remains.

**Group combo** also needs a robust selection method: typing `dd-mm-yyyy`+Enter left it empty;
`{DOWN}{ENTER}` picked the wrong value. Manual dropdown selection of the dated group works.
Open: type-to-filter then pick the matching item, or auto-create the group if missing.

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

### `post_pmr(job, bp)` — one batch PMR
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
