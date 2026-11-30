# Engine 6 native PDF link evidence

30 November 2026 · Separate staging candidate

The AWS Data Processing Addendum exposed a coverage gap in the 500-policy campaign. Its ten pages were retained, while all five URI annotations were absent from the derived text representation. The link gate now reads annotations directly from the retained PDF bytes. Each occurrence is bound to its exact destination, physical page and rectangle in PDF user space. Text and geometry projection remain separate checks.

## Candidate and evidence

- Source commit `a60744d` and implementation `6b6c17fad6213bfd9f85e827ce29390dbf47cd1c6aa1b059d9e0e029e5d5d24b`.
- Staging source archive SHA-256 `408783a9547a5657d516059ac2073198f91984f6b7937f7254d2026b13128a06`.
- Five private contract overlay SHA-256 `0e43dd5d8e284d0e4e1fc2837ffd758f5f3aac497be85f2115564e4e6d0ae216`.
- 1,899 local tests passed, 14 were skipped. Project type checking, targeted ESLint and both generated manifests passed. Quality Gate, coverage, CodeQL and Sonar defined on GitHub passed on evidence checkpoint `59b782e` with the same engine code.

The gate is used for primary PDFs and PDF annexes. The inventory binds the raw byte SHA-256, page count, multiset of destinations and rectangles, and occurrence count. An explicitly reviewed zero is required for a PDF without external URI annotations. The parser keeps duplicate occurrences and zero-area rectangles. PDF.js local GoTo destinations are outside the external URI inventory. Parser-reported links with unsupported destinations or geometry raise a review hold. Annotation targets remain data. The worker does not request or render them as live hyperlinks.

The independent reviewer read PDF-space rectangles with MuPDF, reconciled its per-page URI multiplicities with Poppler, and matched the result to PDF.js. The evidence attests this exact file and the declared external URI scope. It gives no assurance that the destinations resolve, that a zero-area annotation is clickable, or that a signature is cryptographically valid.

`reviewedPdfLinks` is an optional field of the contract's reviewed completeness inventory. It carries `pdfSha256`, `linksSha256` and `count`. The field is required at evaluation when an actual PDF is in scope. For annexes it is nested in the annex inventory and must match the declared annex byte pin. The existing administrator inventory JSON and digest cover the field.

## Offline replay and live staging

| Policy supplying the annex | PDF pages | Independently matched URI annotations |
| --- | ---: | ---: |
| Atlassian DPA | 20 | 14 |
| Salesforce privacy DPA | 17 | 14 |
| AWS Service Terms | 10 | 5 |
| OpenAI Services Agreement | 3 | 0 |
| Klarna US Terms of Service | 1 | 0 |

All five prior contracts produced `pdf_link_inventory_missing` with the new gate. All five matched after adding independent pins. The replay used the retained entities through the normal acquisition path with network access denied. The parent and annex text SHA-256 values remained identical. Controls rejected missing evidence and, where links exist, removed, repeated and retargeted occurrences. Synthetic PDFs also checked changes in page assignment and annotation geometry with unchanged visible text. A separate [offline GoTo control](goto-offline.json) retained an external URI alongside an internal destination and verified the exact zero-link contract for an internal-only file.

The staging worker ran on a fresh SQLite database in observe/silent mode. Run `d07d9330-6384-491c-b5f6-c1389a8c1290` completed in **24.198 seconds**. All five parents and required PDFs returned HTTP 200. All five byte and annotation digests matched the reviewed pins. The 33 external annotations covered 51 physical PDF pages. Every policy reached `confirmation_pending`. The separate verifier rehashed the retained bodies and annotation multisets directly from SQLite. No model calls, public changes, snapshots or outbox rows were created.

This is one observation on the new candidate. The standalone AWS DPA also needs independent qualification of primary document identity and language. The five-source canary contributes zero qualified dates to the 500-policy campaign and leaves the frozen prior candidate intact.

[Offline receipts](annex-offline.json) · [Live receipts](staging-five.json) · [Independent annotation reader](independent-annotations.py) · [Read-only DB verifier](verify-annex-five.py)

To reproduce the live test, use a separate private staging directory and empty database. Copy the [test adapter](stage-annex-five.ts.txt) into the staged package root as `stage-annex-five.ts`. Verify the archive, overlay and implementation hashes above, prepare the database, set observe/silent flags and run the adapter with the overlay and implementation digests. The full original publisher entities and contract patches remain in the protected staging evidence.

[Separate 24-scope catalogue follow-up](priority-24.md).

[Same-day confirmations on the two prior candidates](prior-candidate-confirmations.md).
