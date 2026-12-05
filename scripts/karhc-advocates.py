#!/usr/bin/env python3
"""Advocate lines from Karnataka HC cause-list PDFs, using the parser in the
separate (private) causelist checker, which tells party names (oblique) from
advocates (upright) by column. Usage: karhc-advocates.py TOOL_DIR PDF...
Prints one JSON object per PDF."""
import json
import sys
from pathlib import Path

sys.path.append(sys.argv[1])
import causelist_checker as cc  # noqa: E402


def advocate_lines(item):
    pet, res = (cc.marker_x(item.styled, m) for m in ("PET:", "RES:"))
    cuts = [p[2] - 4 for p in (pet, res) if p]
    first = min((p for p in (pet, res) if p), default=None, key=lambda p: (p[0], p[1]))
    out = {"petitioner": [], "respondent": []}
    for line in item.styled:
        if first is None or (line.page, line.y) < (first[0], first[1]):
            continue
        for x, text, _bold, italic in cc.cut_spans(line, cuts):
            if italic:
                continue
            if res and x >= res[2] - 4:
                out["respondent"].append(text.strip())
            elif pet and x >= pet[2] - 4:
                out["petitioner"].append(text.strip())
    return out


for path in sys.argv[2:]:
    doc = cc.parse_pdf(Path(path), "")
    print(json.dumps({"file": path, "date": doc.list_date,
                      "items": [{"case": i.case_no, **advocate_lines(i)} for i in doc.items]}))
