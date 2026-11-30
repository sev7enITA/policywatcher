# OntoGraph in Engine 6 reports

The administrative scan report evaluates saved task and acquisition records against a versioned OntoGraph dictionary. In the report JSON, `ontology.modelSha256` identifies the dictionary used when the operator opened the report. `metadata.implementationHash` identifies the engine that performed the scan. Older runs retain their original identity.

| Report item | What it establishes |
| --- | --- |
| Source contract | The report recalculates SHA-256 over the frozen task contract and checks that the URL matches the task. |
| Parent inventory | The report verifies the capture envelope and rehashes the retained HTTP entity bytes after transfer decompression and before character or PDF conversion. It reassesses the saved capture against the verified contract and its independent inventory. The parent-document publication criterion requires zero expected attachments. |
| Claim concepts | Eight SKOS concepts express content, last-update date, effective date, addition, removal, modification, inferred interpretation and approved interpretation. Unknown ledger values retain their raw value and a null concept. |
| Verifier verdict | The ledger verdict accompanies each group in the report. An unsupported claim can retain observed passages and an inferred interpretation. |
| Decision | Each scoped rule returns `allow`, `hold` or `out_of_scope`. These describe evidence for that report item. Editorial and publication authority stays with Engine 6 and its review workflow. |

Older and renderer-only captures can lack the original HTTP entity. Missing or corrupt blobs and entity digests are reported explicitly. The operator can inspect the controls per policy and export the existing private report as JSON. Claim counts cover only policy tasks in the requested run. The ledger query attaches concept IRIs to individual claims alongside their existing passage references. This model classifies recorded claim attributes. It does not infer legal topics or rights from text. Source freshness, upstream completeness and semantics require independent evidence.

## Reproduce the model checks

Use a trusted local checkout of OnToGraPh. The reference revision tested was `804d3ec04940b09016ce199bc3c52a650e7135ae`. From the PolicyWatcher repository, set `ONTOGRAPH_ROOT` to that checkout and run:

```sh
python3 -B scripts/engine-ontograph.py --ontograph "$ONTOGRAPH_ROOT"
qa_dir=$(mktemp -d)
python3 -B scripts/engine-ontograph.py --ontograph "$ONTOGRAPH_ROOT" --vocabulary "$qa_dir/terms.jsonld"
model="$PWD/research/ontograph/engine-report.json"
(cd "$ONTOGRAPH_ROOT" && python3 -B -m ontograph weighted-impact "$model" contract-recorded)
```

The first command validates the source model, runs its probes and compares the native scoped bundle and dictionary with the tracked TypeScript input. The second exports the native SKOS scheme and concepts for this candidate. The third traverses typed dependencies to the controls and administrative consumer. The model has no assessed edge weights. The runtime uses the generated local data and needs no Python service, registry credentials, network connection or model inference.

After an intentional model edit, use `--write`, regenerate the engine implementation manifest, run the regression suite, and retain both the model and generated bundle in the same review. The model is a code-reviewed candidate. No OntoGraph registry release or activation was performed for this test.

[Staging evidence and reproduction](../../docs/reports/engine-v6-cutover-2026-11-30/ontograph/README.md)
