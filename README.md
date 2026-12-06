# PolicyWatcher

**SonarQube Cloud** [![Quality Gate status on main](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=alert_status)](https://sonarcloud.io/dashboard?id=sev7enITA_policywatcher)

**Targeted coverage** [![Codecov coverage for measured modules on main](https://codecov.io/gh/sev7enITA/policywatcher/branch/main/graph/badge.svg)](https://app.codecov.io/gh/sev7enITA/policywatcher/tree/main)

[![OpenSSF Best Practices self-assessment](https://www.bestpractices.dev/projects/13465/badge)](https://www.bestpractices.dev/projects/13465) [![OpenSSF OSPS Baseline status](https://www.bestpractices.dev/projects/13465/baseline)](https://www.bestpractices.dev/en/projects/13465/baseline-1) [![OpenSSF Scorecard score](https://api.scorecard.dev/projects/github.com/sev7enITA/policywatcher/badge)](https://scorecard.dev/viewer/?uri=github.com/sev7enITA/policywatcher)

![PolicyWatcher logo beside two policy versions showing a removed and an added passage](docs/media/github/policywatcher-comparison.png)

**What changed in the policy you agreed to?** PolicyWatcher lets you compare published versions of privacy policies and terms of service, read the changed passage in context and follow it back to the publisher.

[Explore the dashboard in English](https://policywatcher.online/?lang=en) · [Apri il dashboard in italiano](https://policywatcher.online/?lang=it) · [Run the local demo](QUICKSTART.md) · [Browse the Wiki](https://github.com/sev7enITA/policywatcher/wiki)

**GitHub Actions**

[![GitHub Actions build and test workflow](https://github.com/sev7enITA/policywatcher/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/quality.yml) [![CodeQL analysis](https://github.com/sev7enITA/policywatcher/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/codeql.yml) [![Targeted reliability coverage workflow](https://github.com/sev7enITA/policywatcher/actions/workflows/coverage.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/coverage.yml) [![Pull request controls](https://github.com/sev7enITA/policywatcher/actions/workflows/pr-controls.yml/badge.svg?event=pull_request)](https://github.com/sev7enITA/policywatcher/actions/workflows/pr-controls.yml)

[![Client compatibility](https://github.com/sev7enITA/policywatcher/actions/workflows/client-compatibility.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/client-compatibility.yml) [![Local demo smoke](https://github.com/sev7enITA/policywatcher/actions/workflows/local-demo.yml/badge.svg)](https://github.com/sev7enITA/policywatcher/actions/workflows/local-demo.yml) [![OpenSSF Scorecard workflow](https://github.com/sev7enITA/policywatcher/actions/workflows/scorecard.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/scorecard.yml) [![SonarQube analysis workflow](https://github.com/sev7enITA/policywatcher/actions/workflows/sonar.yml/badge.svg?branch=main)](https://github.com/sev7enITA/policywatcher/actions/workflows/sonar.yml)

**Project and releases**

[![Live demo policywatcher.online](https://img.shields.io/badge/Live%20demo-policywatcher.online-6366f1)](https://policywatcher.online) [![Repository licence](https://img.shields.io/github/license/sev7enITA/policywatcher?label=license)](https://github.com/sev7enITA/policywatcher/blob/main/LICENSE) [![Web package version](https://img.shields.io/github/package-json/v/sev7enITA/policywatcher?label=web)](https://github.com/sev7enITA/policywatcher/blob/main/CHANGELOG.md) [![Browser extension version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fsev7enITA%2Fpolicywatcher%2Fmain%2Fbrowser-extension%2Fmanifest.json&query=%24.version_name&label=Browser%20extension&color=b45309)](https://github.com/sev7enITA/policywatcher/blob/main/browser-extension/manifest.json)

[![Next.js version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fsev7enITA%2Fpolicywatcher%2Fmain%2Fpackage.json&query=%24.dependencies.next&label=Next.js&color=222222)](https://github.com/sev7enITA/policywatcher/blob/main/package.json) [![React version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fsev7enITA%2Fpolicywatcher%2Fmain%2Fpackage.json&query=%24.dependencies.react&label=React&color=087ea4)](https://github.com/sev7enITA/policywatcher/blob/main/package.json) [![TypeScript version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fsev7enITA%2Fpolicywatcher%2Fmain%2Fpackage-lock.json&query=%24.packages%5B%27node_modules%2Ftypescript%27%5D.version&label=TypeScript&color=3178c6)](https://github.com/sev7enITA/policywatcher/blob/main/package-lock.json) [![Gemini 2.5 Flash](https://img.shields.io/badge/Gemini-2.5%20Flash-4285f4)](https://github.com/sev7enITA/policywatcher/blob/main/src/lib/gemini.ts)

[SonarQube metrics](#sonarqube-metrics) · [Badges to work towards](#badges-to-work-towards)

## Start here

| If you want to… | Follow this path |
| --- | --- |
| **Review changes** | Open [Policy Briefing](https://policywatcher.online/briefing?lang=en) and choose the services and topics you follow. The [11-step bilingual How To guide](docs/native-dashboard-user-guide.md) explains the filters and evidence views. |
| **Understand the evidence** | Start with [source reliability](docs/source-reliability.md), then read the [evaluation protocol](docs/ai-evaluation-protocol-2026-08-14.md) or inspect the [visual workflow atlas](https://github.com/sev7enITA/policywatcher/wiki/Workflow-Atlas-Publication). |
| **Build or contribute** | Run the [first local test](QUICKSTART.md), then explore the [runtime boundaries](docs/runtime-boundaries.md), [public API](docs/public-api-v1.md) or [Android companion](mobile/android-companion/README.md). See the [contribution guide](CONTRIBUTING.md) and [ownership rules](docs/repository-governance.md) before opening a PR. |
| **Operate the service** | Follow [staging and promotion](docs/hostinger-staging-promotion.md), [PostgreSQL rehearsal](docs/postgresql-rehearsal.md) or [VPS agent operations](vps-agent/README.md). Use [private reporting](SECURITY.md) for security issues. |

## From a source to a published change

```mermaid
flowchart TD
    source["Publisher’s policy"] --> check["Retrieve and validate the document"]
    check -->|First accepted capture| baseline["Save a baseline"]
    check -->|Comparable later capture| compare["Compare with the saved version"]
    baseline -.-> compare
    compare -->|Verified change| evidence["Publish the passage and source link"]
    check -->|Insufficient evidence| hold["Record the limitation for review"]
```

A first capture gives readers a reference point. A published change needs a later, comparable version. The [ingestion guide](https://github.com/sev7enITA/policywatcher/wiki/Policy-Ingestion-Pipeline) explains source checks, fallbacks and holds.

## Policy Briefing

[![Policy Briefing in English with scope filters and a list of published changes to review](public/press-kit/policywatcher-briefing-en-2026-11-20.webp)](https://policywatcher.online/briefing?lang=en)

*Product screenshot, 20 November 2026. Images: PolicyWatcher / Fabrizio Degni.* [Open the briefing in English](https://policywatcher.online/briefing?lang=en) · [Apri il briefing in italiano](https://policywatcher.online/briefing?lang=it)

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

## SonarQube metrics

The Quality Gate evaluates new code on `main`. These badges describe the overall code analysed by SonarQube. Coverage reflects the files included in the coverage analysis.

[![Reliability](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=reliability_rating)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=reliability_rating&view=list) [![Security](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=security_rating)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=security_rating&view=list) [![Maintainability](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=sqale_rating)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=sqale_rating&view=list) [![Coverage](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=coverage)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=coverage&view=list) [![Duplicated lines](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=duplicated_lines_density)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=duplicated_lines_density&view=list)

[![Bugs](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=bugs)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=bugs&view=list) [![Vulnerabilities](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=vulnerabilities)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=vulnerabilities&view=list) [![Code smells](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=code_smells)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=code_smells&view=list) [![Technical debt](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=sqale_index)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=sqale_index&view=list) [![Lines of code](https://sonarcloud.io/api/project_badges/measure?project=sev7enITA_policywatcher&metric=ncloc)](https://sonarcloud.io/component_measures?id=sev7enITA_policywatcher&metric=ncloc&view=list)

## Badges to work towards

[OpenSSF evidence and open requirements](docs/openssf-assessment.md)

| Target | Next step for PolicyWatcher |
| --- | --- |
| [OpenSSF Best Practices Silver](https://www.bestpractices.dev/en/projects/13465/silver) | The [stable v5.6.0 distribution](https://github.com/sev7enITA/policywatcher/releases/tag/v5.6.0) includes independently verifiable signatures. Track the remaining governance, build and test requirements in the [Silver evidence register](docs/openssf-silver-required.md). |
| [OpenSSF Best Practices Gold](https://www.bestpractices.dev/en/projects/13465/gold) | Record independent contributions and reviews. Extend the repeatable extension build check to other release channels. |

## Roadmap

[Year-ahead priorities and exclusions](docs/product-roadmap.md) · [Public roadmap](https://policywatcher.online/roadmap) · [Engine 6 qualification](docs/architecture/engine-v6-qualification-campaign.md)

## Reuse and history

The repository licence covers PolicyWatcher-authored software and documentation under CC BY 4.0, including commercial reuse with attribution. Retain the licence link, credit Fabrizio Degni and identify modifications. Individual press assets have their own credits and terms. Dependencies and third-party policy texts, photographs and marks retain their respective rights. [Full licence](LICENSE) · [Copyright and attribution notice](NOTICE) · [Editorial asset terms](public/press-kit/LICENSE-ASSETS.md)

[Historical technical reference at the assessed commit](https://github.com/sev7enITA/policywatcher/blob/f1621cceab84f471fc2c1a6537766d9ad0bddfe9/README.md) · [Earlier release notes](docs/archive/changelog-through-4.x.md) · [Development diary](DEV_LOG.md)
