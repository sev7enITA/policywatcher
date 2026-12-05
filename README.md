# PolicyWatcher

PolicyWatcher follows changes to the public terms and privacy policies of monitored services. Readers can compare two published versions, inspect the changed passage and open the original source. The dashboard and Policy Briefing are available in English and Italian. [Public dashboard](https://policywatcher.online) · [Policy Briefing](https://policywatcher.online/briefing)

[![Quality Gate](https://github.com/sev7enITA/policywatcher/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/quality.yml) [![CodeQL](https://github.com/sev7enITA/policywatcher/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/codeql.yml) [![Critical-control coverage](https://github.com/sev7enITA/policywatcher/actions/workflows/coverage.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/coverage.yml)

## Start here

| I want to… | Start with |
| --- | --- |
| Run a first test or explore sample data | [Local quickstart](QUICKSTART.md). Node.js and SQLite suffice. |
| Develop a web or client feature | [Runtime boundaries](docs/runtime-boundaries.md), [public API directory](docs/public-api-v1.md), [Android companion](mobile/android-companion/README.md) |
| Use the dashboard | [11-step bilingual How To guide](docs/native-dashboard-user-guide.md) |
| Operate or release the service | [Staging and promotion](docs/hostinger-staging-promotion.md), [PostgreSQL rehearsal](docs/postgresql-rehearsal.md), [release notes](CHANGELOG.md) |
| Administer access or report a security issue | [Security and private reporting](SECURITY.md), [VPS agent operations](vps-agent/README.md) |
| Evaluate claims or research the engine | [Source reliability](docs/source-reliability.md), [evaluation protocol](docs/ai-evaluation-protocol-2026-08-14.md), [Engine 6 qualification](docs/architecture/engine-v6-qualification-campaign.md) |
| Contribute or review | [Contribution guide](CONTRIBUTING.md), [ownership, triage and deprecation](docs/repository-governance.md), [public roadmap](https://policywatcher.online/roadmap) |

## Commands by task

| Group | Entry points |
| --- | --- |
| Core | `dev`, `build`, `start`. The extension and companion each have a separate release. |
| Quality | `check`, `lint:web`, `lint:mobile`, `typecheck`, `typecheck:critical-tests`, `test`, `test:coverage`, `extension:validate`, `extension:smoke` |
| Database | `db:schema:active`, `qa:dataset` and the `db:postgresql:*` rehearsal commands. Review the runbook before any repair, seed or backfill. |
| Deployment | `hostinger:preflight:staging`, `hostinger:smoke:staging`, `release:evidence:validate`. Promotion uses the verified staging artifact. |
| Research | `ai:golden:validate`, `ai:bakeoff`, `extraction:profile`, `engine:test`, `eu:pilot`. Live evaluations can require provider credentials. |

Run commands with `npm run <name>`. Running `npm run` lists all commands from the installed checkout.

## Known limitations

A check can fail because a source blocks retrieval or changes its format. A first capture establishes a baseline. Evidence of a change needs comparable versions. AI-assisted interpretation needs source review. The seeded local dataset contains examples. New live analysis, SMTP delivery, browser rendering and VPS administration each require their own configuration.

The public 5.x line uses the stable scanner. Engine 6 is an isolated experimental channel with private observations and separate qualification. [Web release notes](CHANGELOG.md) · [Preview runbook](docs/architecture/engine-v6-hosted-preview.md)

CI publishes artifacts for the tested commit. A point-in-time deployable dependency audit is not a security certification. The coverage report lists the measured modules, and each Actions run shows which external integrations executed. [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/sev7enITA/policywatcher) · [Best Practices self-assessment](https://www.bestpractices.dev/projects/13465)

## Reuse and history

The repository licence covers PolicyWatcher-authored software and documentation under CC BY 4.0, including commercial reuse with attribution. Retain the licence link, credit Fabrizio Degni and identify modifications. Individual press assets have their own credits and terms. Dependencies and third-party policy texts, photographs and marks retain their respective rights. [Full licence](LICENSE) · [Copyright and attribution notice](NOTICE) · [Editorial asset terms](public/press-kit/LICENSE-ASSETS.md)

[Historical technical reference at the assessed commit](https://github.com/sev7enITA/policywatcher/blob/f1621cceab84f471fc2c1a6537766d9ad0bddfe9/README.md) · [Earlier release notes](docs/archive/changelog-through-4.x.md) · [Development diary](DEV_LOG.md)
