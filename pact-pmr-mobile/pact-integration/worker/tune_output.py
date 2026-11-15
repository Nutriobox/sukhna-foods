#!/usr/bin/env python3
# tune_output.py  --  READ-ONLY inspector for the PACT "Add Cost Center" Output grid.
# Run on the box with PACT already on: Cost Center -> (pick date) -> Add Cost Center ->
# click "Output" -> type a product name so the grid filters to it. Then:
#     python tune_output.py ALOO
# It attaches to the running PACT window and prints candidate control ids for:
#   (a) the "Output" clickable, (b) the filtered product row, (c) grid/data items.
# Nothing is clicked or saved. Pure inspection.

import sys, re
from pywinauto import Desktop

FILTER = (sys.argv[1] if len(sys.argv) > 1 else "ALOO").strip()

def ei(c):
    e = c.element_info; r = e.rectangle
    return (f"[{e.control_type:<11}] id={str(e.automation_id)!r:<16} "
            f"cls={str(e.class_name)!r:<26} name={str(e.name)[:60]!r} "
            f"@({r.left},{r.top})-({r.right},{r.bottom})")

def main():
    w = Desktop(backend="uia").window(title_re=".*PACT RevenU.*")
    w.wait("visible", timeout=10)
    print("PACT window:", w.element_info.name)
    try:
        descs = w.descendants()
    except Exception as e:
        print("descendants() failed, retrying depth-limited:", e)
        descs = w.descendants(depth=18)
    print("total descendants:", len(descs))

    print(f"\n=== (A) elements whose NAME contains {FILTER!r} (the product rows) ===")
    hits = [c for c in descs if FILTER.lower() in str(c.element_info.name or "").lower()]
    for c in hits[:40]:
        print("  ", ei(c))
    if not hits:
        print("   (none — did the Output filter actually show the product? try a shorter string)")

    print('\n=== (B) the "Output" / "Input" / "BOM" / stage tab labels ===')
    for c in descs:
        n = str(c.element_info.name or "")
        if n in ("Output", "Input", "BOM", "All Stages", "Stage 1", "Stage 2") or n.strip() in ("Output","BOM"):
            print("  ", ei(c))

    print("\n=== (C) grid containers & data rows (first 30) ===")
    gridish = ("DataItem", "ListItem", "Table", "DataGrid", "List", "Tree", "TreeItem")
    rows = [c for c in descs if c.element_info.control_type in gridish]
    for c in rows[:30]:
        print("  ", ei(c))
    print("\ncounts:", {ct: sum(1 for c in descs if c.element_info.control_type == ct)
                        for ct in gridish})

if __name__ == "__main__":
    main()
