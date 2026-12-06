# Historical release reconciliation

The additional [defect ledger](historical-bundles.csv) has one row per corrected behavior. Each row links to a dated source at a fixed commit. A nonempty check column links to the test declaration at its introducing integration. Three additional test links for previously counted defects appear in the [original ledger](README.md), at IDs 4, 22 and 109. The reported counts include these test links once.

| Evidence set | Fixed behaviors | With an added regression check |
|---|---:|---:|
| Original ledger after retesting IDs 4/109 and locating the store-status check for ID 22 | 109 | 72 |
| June/July imports and dated pre-import evidence | 69 | 12 |
| PR #7 through 3.9.0-beta.41 | 63 | 39 |
| A PR #7 audit finding fixed subsequently in PR #10 | 1 | 1 |
| Further implemented behaviors from the 29-finding PR #56 audit | 5 | 3 |
| **Individually catalogued** | **247** | **127** |

The catalogued rate is **51.4%**. The project has a margin of seven additional untested fixes at the current numerator. An eighth would require one further tested fix. The open items below still affect whether the six-month threshold can be attested. Do not submit a project-wide percentage from this sample.

## Sources and counting decisions

The June/July review used the [June 20 development log](https://github.com/sev7enITA/policywatcher/blob/192c1b6cd6c612e8afddded044cd57b44361557a/DEV_LOG.md), [June 24 security audit](https://github.com/sev7enITA/policywatcher/blob/192c1b6cd6c612e8afddded044cd57b44361557a/SECURITY_REPORT.md), [public implementation history through 3.5.1](https://github.com/sev7enITA/policywatcher/compare/192c1b6...9ea3795), [3.5.1 changelog](https://github.com/sev7enITA/policywatcher/blob/9ea3795298af92d868086837c50f6eec5de2299c/CHANGELOG.md) and [source remediation mappings](https://github.com/sev7enITA/policywatcher/blob/9ea3795298af92d868086837c50f6eec5de2299c/scripts/hostinger-remediate-sources.mjs). The pre-import KPI rendering fix is dated inside the six-month window. Separate source records for the same provider share one count when they have the same underlying fault. The QA release-blocker change and the CI exception for a deliberately seeded fixture serve different environments. ID 247 records the production CLI accepting seed-only data as assured. Original ID 10 covers the subsequent, explicit CI fixture exception. Their opposite expected outcomes are independently visible in the [fixture-exception diff](https://github.com/sev7enITA/policywatcher/commit/fcfbd8e5cab37dae3a0e147ed671b6d3cf258bd8).

The [PR #7 integration](https://github.com/sev7enITA/policywatcher/compare/6386bcfa9da47337e34e78b6461f1d862677e7fe...817b251cb25422c1df5b14ceeb5a050aeb275048) changed 918 paths. It added 51 numbered release headings, including imported intermediate releases. The review compared the changelog with its first parent, searched 55 changed audit/remediation reports, inspected candidate descriptions and located matching assertions in the integration diff. Product features and unimplemented recommendations do not, on their own, establish a prior failure. Cases also covered in the dated audit for an intermediate version appear once. IDs 25 and 245 refer to two different failures: the server's missing-schema response and the client labelling a failed write as accepted.

The [dependency and CodeQL register](https://github.com/sev7enITA/policywatcher/blob/817b251cb25422c1df5b14ceeb5a050aeb275048/docs/security-warning-assessments.md) records nine dependency warning rows. SWA-002 to SWA-004 share one advisory and corrective upgrade. Seven distinct advisories are included. For CodeQL, PR7-007 is a confirmed pre-fix log defect with an added login test. PR7-003 and PR7-004 are duplicate scanner reports. A preventive change for a finding the report considered non-actionable receives neither a defect count nor test credit from the scanner label. PR7-009/010 are retained below for scope reconciliation with the earlier transport logging fix. PR7-011–013 concern source cleanup and fixture spelling without an observed failed behavior.

Checks were credited only for a matching observable assertion. The bearer-token test checks rejection of two incorrect tokens. It does not measure timing and receives no credit for the timing fix. The resolver test asserts a returned IP but does not check which address the client subsequently connects to. It receives no credit for socket pinning. Repeated screenshots, release manifests, audit remarks about successful builds, and full-suite pass counts receive no additional credit.

## PR #56 dispositions

The [29-item source register](https://github.com/sev7enITA/policywatcher/blob/695201d1420af40600b4afaa8d0dd1636f96fb91/docs/reports/engine-v6-r4-remediation-2026-11-11/register.json) and [first-parent diff](https://github.com/sev7enITA/policywatcher/commit/695201d1420af40600b4afaa8d0dd1636f96fb91) distinguish corrected product behavior, diagnostic tools and open qualification work. IDs below are the original audit IDs, including its non-consecutive numbering.

| Audit item(s) | Disposition in the fixed-defect ledger |
|---|---|
| N01 | Diagnostic only. Verifier timeout attribution remained open. |
| N02, N15, N16 | Harness changes prepared. The candidate experiments had not run and did not establish corrected product behavior. |
| N03 | IDs 66, 67, 73 cover repeat work, re-raised review and expiry. Content-key test variants do not multiply these counts. |
| N04 | IDs 217 and 218 add deterministic failures not reaching review and missing terminal review. ID 71 covers duplicated active reviews on repeated failures. |
| N05 | ID 78 covers lost provider status. Per-model telemetry remained open. |
| N06 | ID 72 covers repeated quota attempts. ID 76 covers token accounting. General quota scheduling remained open. |
| N07, N08 | ID 219 covers one routing defect. Eleven taxonomy fixtures exercise the rule; numeric calibration remained open. |
| N09, N10, N13, N14, N18, N20, N21, N28, N31, N36, N38 | Open in this remediation, therefore excluded as fixes from PR #56. |
| N17 | ID 69 covers inconsistent reads. ID 220 covers missing provenance and has no credited provenance-specific test. Streaming and restore remained open. |
| N19 | ID 74 covers the readiness contract for configuration and unmeasured database checks. |
| N22 | ID 75 covers incorrect publication-state projection. |
| N23 | ID 221 covers incomplete build provenance inputs. Runtime identity and archive qualification stayed open. |
| N24 | ID 70 covers falsely advancing successful freshness. |
| N25 | ID 77 covers transport-bound confirmation; validation against baseline transport stayed open. |
| N27 | IDs 68 and 76 cover the installed SDK request contract and accounting for system input. |
| N29 | Changed reviewer-transcript retention procedure. No software regression counted. |

## Items still requiring historical attribution

| Source and outstanding decision | Effect on the denominator |
|---|---|
| The June 24 report's HIGH-01, HIGH-02 and HIGH-03 group different handlers under broad findings. Identify which individual read routes acquired effective limits, which request fields gained validation that corrected an existing failure, and whether a chat prompt-boundary fix actually landed. | Distinct corrections per behavior remain unbounded from the summary. A newly introduced validation facility alone earns no credit. |
| The June 20 log lists credential/health exposure, rate limiting for subscribe/chat and production seed controls as pending. The first public import already contains several mitigations. The old seed and subscription issues identified in the CSV must be excluded from a second count. For the other items trace a change or an independently dated completion receipt. | The missing pre-import parent prevents a mechanical comparison. The starting snapshot cannot establish precisely when each condition changed. |
| The [beta.27 audit](https://github.com/sev7enITA/policywatcher/blob/817b251cb25422c1df5b14ceeb5a050aeb275048/docs/audit-3.9.0-beta.27-functional-technical.md#L94) includes E3–E5, E7–E8 and S1 with partial overlaps in later extraction, notification and API work. Trace each to its corrective commit or establish that the specific old failure remained. | The report describes observations, not six fixes. The changed-path exception still persists a correlation reference (E2). The public press metric still uses the per-IP intake limit (S2), and the reviewed v2 request layer lacks a tenant limiter (S3). E1/E6 already have rows 44/54. E9 records a deliberate behavior. S4 still uses a direct token comparison at the frozen head. ID 246 covers S5's group-revocation defect only. The documented admin access-log retention overlaps S6; backup retention is a separate question. |
| The [PR #7 CodeQL register](https://github.com/sev7enITA/policywatcher/blob/817b251cb25422c1df5b14ceeb5a050aeb275048/docs/security-warning-assessments.md#L136) marks both scraper transport reports as needing review. Check whether each corrected a distinct supported log behavior relative to the earlier exception-redaction change. | Zero, one or two additional defects. The scanner row count alone cannot decide. |

For the catalogue count, count CSV rows and nonempty `check_source` values and add 109 and 72 respectively. Use the fixed source snapshot for repeatability. A fresh attestation also needs a review of intervening fixes and the actual six-month window at submission time.
