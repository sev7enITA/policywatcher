"""Read native URI records from MuPDF and independently reconcile Poppler's page/URI list."""
from collections import Counter
from decimal import Decimal, ROUND_FLOOR
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
import pymupdf

root = Path(sys.argv[1])
output = []
for path in sorted(root.glob("*.pdf")):
    document = pymupdf.open(path)
    links = []
    unresolved = []
    for page in document:
        for link in page.get_links():
            if link["kind"] == pymupdf.LINK_GOTO:
                continue
            if link["kind"] != pymupdf.LINK_URI or link["xref"] <= 0:
                unresolved.append((page.number + 1, link["kind"]))
                continue
            label, rect = document.xref_get_key(link["xref"], "Rect")
            assert label == "array"
            coords = [Decimal(value) for value in rect[1:-1].split()]
            assert len(coords) == 4
            x0, y0, x1, y1 = coords
            coords = [min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)]
            # Same declared unit, independent PDF-space coordinates read directly from the annotation object.
            rect100 = [int((coordinate * 100 + Decimal("0.5")).quantize(Decimal(1), rounding=ROUND_FLOOR)) for coordinate in coords]
            links.append({"page": page.number + 1, "destination": link["uri"], "rect": rect100})
    result = subprocess.run(["pdfinfo", "-url", str(path)], check=True, capture_output=True, text=True)
    external = Counter()
    for line in result.stdout.splitlines()[1:]:
        parts = line.split(maxsplit=2)
        if len(parts) == 3 and re.match(r"^(?:https?://|mailto:|tel:)", parts[2], re.I):
            external[(int(parts[0]), parts[2])] += 1
    mupdf = Counter((x["page"], x["destination"]) for x in links)
    output.append({"policyId":path.stem,"pdfSha256":sha256(path.read_bytes()).hexdigest(),
                   "pageCount":len(document),"links":links,"popplerPageUriCountsMatch":external==mupdf,
                   "unresolvedNativeActions":unresolved})
print(json.dumps(output, indent=2, ensure_ascii=False))
