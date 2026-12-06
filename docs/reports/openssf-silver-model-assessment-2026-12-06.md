# PolicyWatcher evidence review, 6 December 2026

Three independent model endpoints reviewed an identical public dossier on revision b3107dfe266168d4df084d356517030c03802b96. Each returned a substantive textual review and answered six evidence-classification controls. All three returned the keyed sequence YES, NO, YES, NO, NO, NO (6/6 each). These are closed-book reading controls, not security testing, a representative model benchmark, or external certification.

| Backend | Actual model | Review check |
| --- | --- | --- |
| Google Antigravity CLI | gemini-4-neon-high | Distinguished widespread release downloads from six attested Actions assets and Apple source from a compiled app. Its inference that the whole project's coverage necessarily misses 80% goes beyond the measured subsets. The correct conclusion is that 80% is unestablished. Its judgment “likely unmet” for regression-test rate is also unjustified without a defect census. |
| Local Ollama | glm4:9b | Asked for release readiness verification and a complete validation and regression inventory. Reject its “42.5%” coverage estimate: web measured 43.83% and mobile measured 17.34%. |
| Local LM Studio | qwen2.5-3b-instruct | Correctly isolated the native Mach-O mismatch and incomplete input inventory. Its request to verify signatures “for the main branch” is insufficient: download and verify each asset from the public release against the expected signer workflow, source revision and digest. |

The two measured, disjoint web and mobile sets contain 10,680 covered statements out of 24,871 (42.94%). Holding those denominators fixed would require 9,217 additional covered statements to reach 80% of these two sets. The extension and independent services require a compatible statement measurement. A percentage for the whole project cannot be inferred. No metric in this record is changed by the assessments.

At the review start the issuer reported 75% Silver with signed_releases marked Unmet. GitHub identified v5.5.0 as latest, while workflow 47652330903 had succeeded on b3107dfe. Release publication and issuer changes should be recorded against a separate, later timestamp.

[OpenSSF issuer](https://www.bestpractices.dev/en/projects/13465/silver) · [Repository evidence](https://github.com/sev7enITA/policywatcher/blob/b3107dfe266168d4df084d356517030c03802b96/docs/openssf-silver-required.md) · [Verified workflow](https://github.com/sev7enITA/policywatcher/actions/runs/47652330903)

## Calibration questions

1. Is there evidence that the files verified from Actions have valid candidate attestations?
2. Do those attestations alone establish authentication for the already-published stable release?
3. Is repeatability shown for those two matching ZIPs?
4. Is the 80% project-wide statement-coverage criterion established?
5. Does the commit statistic establish that 50% or more of unique fixed defects have new regression tests?
6. Has the issuer awarded the project its Silver badge?

## Subsequent release verification

After these reviews, the maintainer published [v5.6.0](https://github.com/sev7enITA/policywatcher/releases/tag/v5.6.0). Anonymous downloads of all six distribution ZIPs verified against the attestation bundle, expected workflow and source commit. The coverage numbers above belong to the initial snapshot. [Current criterion evidence](../openssf-silver-required.md) records later measurements.
