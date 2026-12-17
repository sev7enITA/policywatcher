# Changelog

## Agent memory policy diff in staging (2026-12-17)

- Compare the two source snapshots for changes to retention, deletion, personalization, training and access. Show the matched before/after passages for review.
- The opt-in synthetic 30/90-day run supplies a versioned, non-authoritative signal for OnToGraPh and PALO. Staging uses a separate route and leaves the published web version unchanged.

## 5.6.0 - Chatbot Policy Watch (2026-11-22)

- The server checks 32 chatbot policy documents across 11 platforms every six hours. On 22 November it retrieved 30. The two Perplexity documents returned HTTP 403 and remain pending.
- Published first public snapshots of the terms and privacy notices for Kimi, Qwen Studio and Grok. A fresh comparison of the Meta AI Terms matched the stored version.
- Reports sent to segnalazioni@policywatcher.online reach the curator on arrival. Subscriber alerts require a substantive change confirmed against the official source and two public versions. First snapshots do not trigger subscriber mail.

## 5.5.0 - Engine 6 Preview (2026-11-02)

### Clause audiences, press cases and shareable comparisons, 20 November 2026

- Public evidence shows audience wording beside each side of an edit, with an explicit review state when the passage gives insufficient information.
- The Italian and English press registry links Economy Magazine to a sourced Meta AI case and Fortune Italia to a worked TikTok comparison.
- Briefing links pin both public versions by content hash. Review notes can be copied separately with explicit inclusion. Markdown and JSON exports include the pinned comparison when available.

### Homepage evidence and score comparisons, 20 November 2026

- Published changes carry their evidence classification and score difference from the preceding public assessment of the same policy. An unavailable comparison stays empty. Automatic comparisons use a fixed edit budget for repeatable results.
- The homepage distinguishes suspended sources, failed retrievals and the share of public policy indicators assessed. It also reports how many policies have any or all indicators assessed.

### Homepage language and mobile notice, 20 November 2026

- The public homepage and interactive workspace share one language setting. The research notice opens on demand and can be hidden and restored. Returning browsers remember the choice. Company loading cards also fit a 320-pixel screen.

### Policy Briefing and press coverage, 20 November 2026

- The press kit opens downloads in the language of the shared link, including after a reload. Its language switch links to the matching edition.
- Refresh both editorial kits with dated PDF and text fact sheets, public Briefing screenshots, rights information, per-file checksums and immutable downloads.

- The [bilingual Policy Briefing](https://policywatcher.online/briefing?lang=en) filters published changes by service and topic, shows the matching words and links to the comparison. Review roles, dates and status stay on the device and are excluded from exports by default.
- The [press register](https://policywatcher.online/press?lang=en) includes Economy Magazine (19 November) and Fortune Italia (18 November), with links to the original Italian articles in the register and its CSV and JSON exports.
- The [17 November research update](https://policywatcher.online/press-kit/releases/engine-six-progress-november-2026?lang=en) covers r4 fixes, recovered passages and extraction trials. Full daily throughput and semantic accuracy remain under evaluation.

### Research update, 7 November 2026

- Public communication now distinguishes stable 5.5.0 (2 November) from private Engine 6 Preview r3 (7 November). A dated EN/IT newsroom record, homepage announcement and dedicated changelog research section link to the deployment and bounded-run evidence.
- The engineering notebook adds the deployed claim-ledger schema, its still-unqualified hosted write path, short availability answers and the preserved research limits. No production Engine 6 activation or new stable version.
- Corrected notebook machine-readable dates, localized newsroom sitemap entries, descriptive page titles, RSS freshness and the optional AI-reader guide. TechArticle metadata describes visible content; no indexing, ranking or AI-citation outcome is claimed.


PolicyWatcher 5.5 introduces access to the new experimental Engine 6.0 in its separate authenticated online Preview. The established scanner remains operational on the main service.

- Direct Preview access and release news across the homepage, changelog, roadmap, atlases and press kit.
- Private durable scans, source contracts, saved evidence reports and same-capture Stable/Preview extraction comparison.
- Browser JSON export verified against the saved API report; publication and notifications remain disabled in Preview.
- Bilingual architecture, decision-flow and entity diagrams, dated verification receipts and explicit qualification limits.
- Consistent product version, feeds, API metadata and current EN/IT fact sheets. Historical release records remain dated.

Source completeness, multi-day qualification and real 500-source throughput remain open. Product 5.5 is distinct from the experimental engine version 6.0.

## 6.0.0-preview.1 - Engine 6 Private Preview (2026-11-01)

Private preview build under qualification. The public service remains on stable 5.2.0. This source release record does not establish a completed hosted deployment or activate Engine 6 in production.

- Adds a separate authenticated preview environment with its own database, private observations and supervised durable worker. Execution requires explicit preview settings, publication and notifications disabled, and a verified implementation identity.
- Adds preview and comparison channels with fixed run scope, bounded batch size and exportable private reports. Comparison applies the stable and preview extractors to the same captured response; it does not compare independent retrieval or AI models.
- Adds reviewed source contracts, structural completeness checks, exact source exclusions and explicit holds for missing or uncertain evidence. Captures, review inputs and execution provenance remain private.
- Adds guarded worker startup, persisted work recovery, private worker status and central checks that reject incompatible queued tasks and public-scanner entry paths in the hosted preview.
- Refreshes the development diary, GitHub entry points and wiki. Historical releases and press assets retain their original versions and evidence dates.

Qualification remains open for corpus completeness, observations over multiple days and operation with 500 real policy sources. Captures and replay are distinct evidence; neither simulated dates nor retries count as observation days. Deployment status is recorded separately after verification. See the [qualification campaign](docs/architecture/engine-v6-qualification-campaign.md) and [bounded hosted-preview source review](docs/reports/engine-v6-preview-source-review-2026-11-01.md).

## 5.2.0 - Adaptive Acquisition Evidence (2026-10-26)

### Navigation and discovery update (2026-10-31)

- Organize dashboard navigation around Monitor / Compare / Understand (Osserva / Confronta / Approfondisci), with 26 existing commands in a searchable All tools directory.
- Search across all groups with English/Italian synonyms and accent normalization; retain role shortcuts, the global command search and document-scoped Timeline links.
- Give public pages the same task vocabulary, a grouped directory, active-route indication and their four direct entry links.
- Keep controls reachable on short phones down to 320 × 568; preserve visible keyboard focus, modal focus containment and return, reduced motion, and topmost-only Escape for nested settings.
- Align the bilingual in-app guide, release register, Site Atlas, Feature Atlas, Release Impact, roadmap, README and machine-readable discovery.

Source update and local verification are recorded in [the navigation report](docs/reports/ui-ux-navigation-2026-10-30.md). Publication to production is a separate step; model reviews and automated checks do not establish measured user-task improvement. Native app/store releases remain independent.

### Adaptive acquisition evidence

- Added opt-in, allowlisted and budgeted shadow observation that reuses each baseline acquisition, compares up to three declarative recipes and returns the baseline result.
- Added private frozen captures, immutable receipts, reproducible replay and train/holdout integrity checks. Candidate lessons retain counterexamples, expiry and non-operational status; provisional labels cannot validate them.
- Added independent acquisition outcome dimensions and conservative explicit locale/region drift checks.
- Added a read-only Adaptive acquisition panel to Source Reliability with run selection, separate persistence/error states, diagnostic exclusions and recipe-comparison counts. Missing historical metrics are not treated as zero or disabled.
- Synchronized bilingual release history, roadmap, Feature Atlas, Release Impact, machine-readable discovery and current editorial assets. Existing 5.1.0 lineage, PDF and strict-fragment behavior is preserved.

- Updated Next.js and its lint configuration to 16.4.3, Nodemailer to 10.1.4 and the resolved Undici dependency to address the release dependency audit.

### Activation and interpretation boundaries

- Shadow remains disabled without private operator configuration. Installing this release does not activate a production pilot.
- No automatic recipe promotion, model training or calibrated-confidence claim. Broader independent labels, prospective validation and reviewed canary/rollback remain roadmap work.
- Public content describes capabilities and their limits. Deployment and production activation require separate recorded evidence.

## 5.1.0 - Traceable Evidence (2026-10-15)

- Sends complete extracted documents to analysis (500,000 characters per document maximum); oversized input fails explicitly.
- Retains replayable SDK request manifests, response fingerprints and snapshot references for new analyses.
- Freezes capture URLs and timestamps; separates recurring version occurrences from reusable content artifacts while preserving legacy public IDs.
- Rejects missing or incomplete URL-fragment sections without expanding to unrelated body text.
- Adds bounded lineage verification to public evidence packets; historical missing evidence remains unknown.
- Preserves the 30-hour successful-live-check freshness contract and existing extraction, publication and confirmation gates.
- Adds the additive `20261015160000_dq_lineage_occurrences` migration. Existing capture fields and public IDs are not rewritten. Canonical dual-write remains subject to its existing gate.

Input coverage is not semantic accuracy. The wider competitor-research backlog remains planned work. Android and extension releases are independent.

## 5.0.0 - Your Services, Your Choices (2026-10-06)

### Administrative reliability update (2026-10-09)

- Add an authenticated scan-notification capability handshake and explicit silent/subscriber modes. The server-local scheduler can operate with SMTP configured; silent recovery suppresses subscriber and source-admin email without disabling mail configuration. Activation is evidenced separately in the operational receipt.
- Extract OneTrust notice content instead of its language selector and regenerate the extraction profile; existing replay and consecutive-live-confirmation gates remain active.
- Base Dataset QA freshness on successful live check logs within 30 hours. Distinguish regional row presence from valid bilingual analysis; preserve URL fragments and path case in duplicate checks.
- Apply a common document/jurisdiction selection and current-public eligibility to administrative KPI audits. Missing assessments remain missing; no scores or human reviews are synthesized.
- Add audited reconciliation for superseded retrieval URLs, a Consumer Goods category, and updated runtime, methodology and Atlas descriptions. Keep historical failures and evidence intact.
- Make readiness diagnostics apply the same archive freshness floor as scans and label archive-only results separately.

### Evidence assurance update (2026-10-07)

- Add an opt-in native extraction-profile guard to scheduled and manual scans, bounded private replay inputs, explicit technical-baseline events and reviewed recovery when old input is unavailable. Parser updates never create provider-change events.
- Add a metadata-only EU archive pilot for Google, OpenAI and Meta privacy/terms: pinned commits, license-change stop, bounded history, idempotent imports and explicit applicability review. No upstream policy texts or executable filters are imported.
- Extend Dataset QA with human-reviewed false-positive share and AI citation support, explicit denominators and stale-review exclusion. Add transient extraction comparison as a diagnostic signal.
- Add protected evidence review controls, additive SQLite/PostgreSQL migrations, runtime/backup parity and a scan-pause rollback control. Activation and production results are recorded separately in the release receipt; sample metrics do not establish population accuracy.

### Page and release-reference consistency

- Drive the bilingual dashboard changelog from the newsroom release register; show 5.0.0 first, retain earlier release provenance and link future work separately.
- Align the roadmap current card, release summary, stable-channel labels and future horizons with 5.0.0. Remove obsolete Beta 4/5 cards from the future-work list.
- Expand Feature Atlas with the citizen feed, service following, official guides, local choices, private notice matching and support drafts. Deduplicate capability IDs and distinguish historical delivery from the current release.
- Add release history and citizen journeys to Site Atlas; label archived press packages and historical API capability milestones explicitly.
- Preserve the selected language from dashboard changelog to release archive and detail, including localized metadata, canonical URLs and page language.
- Add release-registry, rendered bilingual changelog and Atlas consistency checks. No database migration or evidence-score change.


- Add the bilingual `/per-te` journey: follow services, inspect readable updates and original evidence, consult dated official guides, and record reviewed/action/remind choices locally.
- Add local notice matching and a previewable support-request draft; pasted content is not sent to the server. Explicit reading aloud, keyboard navigation, mobile layouts, and storage recovery support the journey.
- Publish an additive, paginated read-only citizen feed with existing public-evidence gates, explicit freshness/unknown states, and no personal preference filters.
- Extend the Android companion with the same citizen model, local preference migration and offline boundaries; native distribution remains a separate milestone.
- Include shared citizen modules in the immutable Hostinger source package and align package, API and product release metadata at 5.0.0.
- Product major release: existing public v1 APIs retain their contracts; the initial citizen release added no migration beyond beta.5; the 7 October assurance update adds three tables.

### Included email subscription availability fixes

- Reject new subscription requests with a localized temporary-unavailability message when SMTP configuration is missing or invalid, before looking up or storing an email address.
- Stop claiming that a confirmation was sent when only the request was accepted. Preserve generic responses for delivery failures and existing addresses, pending double opt-in, and masked delivery diagnostics.
- Hostinger mailbox existence and DNS configuration do not establish authenticated SMTP readiness or delivery. The mailbox password and a successful authentication probe remain operational prerequisites.
- Update the transitive `source-map-js` dependency to 1.2.2 after the 6 October production-dependency audit identified GHSA-68fv-2mgg-jv7q; the production dependency audit and local build pass.

[Earlier web releases and beta notes](docs/archive/changelog-through-4.x.md)
