"""Create an evidence-linked source-review queue. This tool does not create or approve contracts."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
diagnostic = json.loads((root / "catalogue-window.json").read_bytes())
strict = json.loads((root / "strict-500-verified.json").read_bytes())
source_cases = json.loads((root / "source-cases.json").read_bytes())
by_id = {r["id"]: r for r in strict["ledger"]}
individual = {r["id"]: r["conclusion"] for r in source_cases["caseReports"]}
stripe = json.loads((root / "stripe-locales.json").read_bytes())
individual.update({r["id"]:r["conclusion"] for r in stripe["rows"]})
pdf_links = json.loads((root / "aws-primary-pdf-links.json").read_bytes())
individual[pdf_links["scopeId"]] = pdf_links["sourceCoverageDisposition"]
blue = json.loads((root / "bluesky-live.json").read_bytes())
drafts = {r["policyId"]:r["outcome"] for r in blue["observations"]}
assert len(by_id) == len(diagnostic["ledger"]) == 500
assert diagnostic["catalogueHash"] == strict["catalogueSha256"]
groups = defaultdict(list)
forward = []
for row in diagnostic["ledger"]:
    gate = by_id[row["id"]]
    if gate["contractHash"]:
        state = "await_independent_confirmation" if gate["matchedReviewedInventory"] else "repair_reviewed_scope_or_retrieval"
    elif row["id"] in drafts:
        state = ("separate_canary_await_independent_confirmation" if drafts[row["id"]] == "confirmation_pending"
                 else "repair_contract_after_separate_canary")
    elif row["id"] in individual:
        state = individual[row["id"]]
    elif row["diagnosticState"] == "verified_transport_extraction_completed":
        state = "build_and_review_independent_reference"
    elif row["extractionIssues"] or row["extraction"] == "rejected":
        state = "investigate_document_scope_or_extraction"
    elif row["diagnosticState"] == "source_drift":
        state = "review_authoritative_source_identity"
    else:
        state = "review_transport_without_bypassing_publisher_controls"
    item = {"id":row["id"],"source":row["source"],"host":row["host"],"provenance":row["provenance"],
            "diagnosticState":row["diagnosticState"],"strictOutcome":gate["outcome"],"state":state}
    groups[state].append(item)
    if state == "build_and_review_independent_reference":
        forward.append(item)
# For the next batch, retain the input order within each provenance group.
# A batch prioritizes review effort only and never changes the frozen denominator.
next_batch = sorted(forward,key=lambda r: r["provenance"]!="PolicyWatcher public catalogue")[:24]
print(json.dumps({"catalogueSha256":diagnostic["catalogueHash"],"scopes":500,
                  "counts":{k:len(v) for k,v in sorted(groups.items())},
                  "byProvenance":{k:dict(Counter(r["provenance"] for r in v)) for k,v in sorted(groups.items())},
                  "nextReferenceBatch":next_batch,
                  "pendingByState":dict(sorted(groups.items()))},indent=2,ensure_ascii=False))
