"""Recompute byte proofs and reconcile every diagnostic outcome against the frozen catalogue."""
from collections import Counter
from hashlib import sha256
import json
from math import ceil
from pathlib import Path
from urllib.parse import urlsplit

root = Path.cwd()
assert root.parent.name == "engine6-private-qualification"
assert root.name.startswith("cutover-daily500-")
window = root / "output/live-window-01"
catalogue_bytes = (root / "real-500-catalogue.json").read_bytes()
catalogue = json.loads(catalogue_bytes)["rows"]
report = json.loads((window / "report.json").read_bytes())
assert report["catalogueHash"] == sha256(catalogue_bytes).hexdigest()
assert len(catalogue) == report["configuredPolicies"] == 500
assert report["retainEntities"] is True
assert report["completedEndpoints"] == report["httpEndpoints"] == len(report["rows"]) == 495
resources = json.loads((root / "live-window-01.resources.json").read_bytes())
assert resources["exitCode"] == 0
contracts = json.loads((root / "final50-contracts.json").read_bytes())
reviewed = {r["id"]: (r["url"], r["retrievalUrl"]) for r in contracts}
assert len(reviewed) == 50

def receipt_bytes(name, target_hash, size):
    path = window / name
    assert path.is_file() and path.resolve().parent == window.resolve()
    raw = path.read_bytes()
    assert len(raw) == size and sha256(raw).hexdigest() == target_hash

def verified200(attempt):
    proof = attempt.get("transportProof") or {}
    return (attempt.get("status") == 200 and attempt.get("ok") and not attempt.get("drift")
            and proof.get("scope") == "origin_response" and proof.get("streamEnd") == "observed"
            and proof.get("framing") == "complete" and proof.get("lengthCheck") in ("matched", "not_declared")
            and proof.get("decoding") != "failed" and bool(attempt.get("entityFile")))

def attempt_receipt(attempt):
    return {"kind": attempt["kind"], "status": attempt.get("status"), "error": attempt.get("error"),
            "drift": attempt.get("drift"), "entityBytes": attempt.get("entityBytes"), "entitySha256": attempt.get("entitySha256"),
            "observedAt": attempt["observedAt"], "durationMs": attempt["durationMs"],
            "framing": (attempt.get("transportProof") or {}).get("framing"),
            "lengthCheck": (attempt.get("transportProof") or {}).get("lengthCheck"),
            "age": (attempt.get("validators") or {}).get("age"),
            "serverDate": (attempt.get("validators") or {}).get("serverDate"),
            "retainedVerifiedHttp200": bool(verified200(attempt))}

by_scope = {}
attempt_count = 0
accepted_endpoints = 0
for row in report["rows"]:
    assert (window / (row["id"] + ".receipt.json")).exists()
    assert json.loads((window / (row["id"] + ".receipt.json")).read_bytes()) == row
    for attempt in row["attempts"]:
        attempt_count += 1
        if attempt.get("entityFile"):
            receipt_bytes(attempt["entityFile"], attempt["entitySha256"], attempt["entityBytes"])
        if attempt.get("bodyFile"):
            receipt_bytes(attempt["bodyFile"], attempt["bodyHash"], attempt["bodyBytes"])
    accepted_endpoints += int(any(verified200(a) for a in row["attempts"]))
    for scope in row["scopes"]:
        assert scope["source"] not in by_scope
        by_scope[scope["source"]] = (row, scope)
assert len(by_scope) == 500 and attempt_count == report["attempts"]
assert set(by_scope) == {r["retrievalUrl"] for r in catalogue}

ledger = []
for registered in catalogue:
    source = registered["retrievalUrl"]
    row, scope = by_scope[source]
    attempts = row["attempts"]
    complete = any(verified200(a) for a in attempts)
    extraction_issues = []
    if scope.get("extraction") == "completed":
        state = "verified_transport_extraction_completed" if complete else "unverified_transport_extraction_completed"
        extraction = json.loads((window / scope["file"]).read_bytes())
        assert extraction["document"]["hash"] == scope["textHash"]
        assert sha256(extraction["document"]["text"].encode()).hexdigest() == scope["textHash"]
        extraction_issues = sorted({issue["reason"] for issue in extraction.get("extraction", {}).get("issues", [])})
        if extraction_issues and complete:
            state = "verified_transport_extraction_with_structural_holds"
    elif scope.get("extraction") == "rejected":
        state = "extraction_rejected"
    elif scope.get("reason") != "transport_rejected":
        state = scope["reason"]
    elif any(a.get("error") == "expected_pdf_received_non_pdf" for a in attempts):
        state = "expected_pdf_received_non_pdf"
    elif any(a.get("error") == "too_many_redirects" for a in attempts):
        state = "redirect_limit"
    elif any(a.get("drift") for a in attempts):
        state = "source_drift"
    elif any(a.get("transportProof", {}).get("framing") == "incomplete" for a in attempts):
        state = "transport_framing_incomplete"
    else:
        state = next((f"http_{a['status']}" for a in reversed(attempts) if a.get("status")), "no_http_result")

    ledger.append({"id": registered["id"], "source": source, "company": registered["company"], "name": registered["name"],
                   "provenance": registered["provenance"], "host": urlsplit(source).hostname,
                   "hasExactReviewedContract": reviewed.get(registered["id"]) == (registered["url"], source),
                   "diagnosticState": state, "scopeReason": scope.get("reason"), "extraction": scope.get("extraction"),
                   "extractionIssues": extraction_issues, "textSha256": scope.get("textHash"), "textLength": scope.get("textLength"), "blocks": scope.get("blocks"),
                   "language": scope.get("language"), "verifiedHttp200Entity": complete,
                   "attempts": [attempt_receipt(a) for a in attempts]})

latency = sorted(a["durationMs"] for r in report["rows"] for a in r["attempts"])
receipt = {k: v for k, v in report.items() if k not in ("rows", "boundary")}
receipt.update({"boundedDiagnosticOnly": True, "resources": resources,
                "verifiedHttp200Endpoints": accepted_endpoints, "verifiedHttp200Scopes": sum(r["verifiedHttp200Entity"] for r in ledger),
                "exactReviewedContractsAvailable": sum(r["hasExactReviewedContract"] for r in ledger),
                "requestAttemptLatencyMs": {q:latency[ceil(len(latency)*p)-1] for q,p in (("p50",.50),("p95",.95),("max",1))},
                "scopeStates": dict(sorted(Counter(r["diagnosticState"] for r in ledger).items())),
                "structuralHoldReasons": dict(Counter(issue for r in ledger for issue in r["extractionIssues"])),
                "scopeReasonsForRejectedExtraction": dict(Counter(r["scopeReason"] for r in ledger if r["extraction"] == "rejected")),
                "ledger":ledger})
print(json.dumps(receipt, indent=2, ensure_ascii=False))
