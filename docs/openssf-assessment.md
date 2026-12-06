# OpenSSF assessment evidence

Use this worksheet to update [project 13465](https://www.bestpractices.dev/en/projects/13465). The project record is authoritative for awarded badges. The evidence below was checked on 6 December 2026.

## OSPS Baseline Level 1

The [issuer's Level 1 questionnaire](https://www.bestpractices.dev/en/projects/13465/baseline-1) defines 24 controls. The IDs below correspond to its form fields.

| Controls | Evidence for the assessment |
| --- | --- |
| AC-01.01 · MFA | Obtain evidence that MFA is required for every privileged collaborator. The collaborator listing alone does not establish enforcement. |
| AC-02.01 · granting access | The repository belongs to an individual account. The owner invites collaborators. The [governance guide](repository-governance.md) describes how a deputy accepts access. |
| AC-03.01, AC-03.02 · primary branch | The [active rules](https://github.com/sev7enITA/policywatcher/rules) require a PR for main and prohibit deletion. The API showed no bypass actors on either active ruleset. |
| BR-01.01, BR-01.03 · CI inputs and privileges | The [PR controls](../.github/workflows/pr-controls.yml) run with read-only contents. The [coverage workflow](../.github/workflows/coverage.yml) passes the base SHA through an environment variable. Review trust boundaries across all enabled workflows before attesting these controls, including jobs using provider credentials. |
| BR-03.01, BR-03.02 · official channels and downloads | The [repository](https://github.com/sev7enITA/policywatcher), [public service](https://policywatcher.online) and [release downloads](https://github.com/sev7enITA/policywatcher/releases) use HTTPS. |
| BR-07.01 · inadvertent secrets | GitHub reported secret scanning and push protection enabled for this repository. The owner can verify both settings under repository security settings. |
| DO-01.01, DO-02.01 · user guides and bug reporting | [Dashboard guide](native-dashboard-user-guide.md), [local quickstart](../QUICKSTART.md), [extension guide](../browser-extension/README.md), [reporting instructions](../CONTRIBUTING.md#reporting-issues) and [bug template](../.github/ISSUE_TEMPLATE/bug.md). |
| GV-02.01, GV-03.01 · discussion and contribution | Readers can discuss changes through [issues](https://github.com/sev7enITA/policywatcher/issues) and [pull requests](https://github.com/sev7enITA/policywatcher/pulls). The [contributing guide](../CONTRIBUTING.md) explains how to propose and review them. |
| LE-02.01, LE-02.02 · licence eligibility | The declared licence for project-authored code and documentation is [CC BY 4.0](../LICENSE). The [SPDX licence record](https://raw.githubusercontent.com/spdx/license-list-data/main/json/details/CC-BY-4.0.json) marks it FSF Libre and records OSI approval as false. Cite the FSF route for project-authored material. Review third-party terms separately for each distribution. |
| LE-03.01, LE-03.02 · including the licence | The [repository licence](../LICENSE) is at the root. The [v5.5.0 web ZIP](https://github.com/sev7enITA/policywatcher/releases/tag/v5.5.0) matched its published SHA-256 and contained a root LICENSE. The extension, renderer and VPS packaging scripts now include LICENSE and NOTICE. Check each release channel against its distributed archive. |
| QA-01.01, QA-01.02 · public sources and history | [Source repository](https://github.com/sev7enITA/policywatcher) and [commit history with authors and dates](https://github.com/sev7enITA/policywatcher/commits/main/). |
| QA-02.01 · dependency inventory | [Web](../package.json), [Android](../mobile/android-companion/package.json), [renderer](../renderer/package.json) and [VPS agent](../vps-agent/package.json) publish dependency manifests and lockfiles. |
| QA-04.01 · repository list | The [main repository](https://github.com/sev7enITA/policywatcher) contains the application codebases described in [runtime boundaries](runtime-boundaries.md). The separate [GitHub wiki](https://github.com/sev7enITA/policywatcher/wiki) holds documentation. |
| QA-05.01, QA-05.02 · generated executables and opaque binaries | At revision aee3b548, a signature check of 2,243 tracked paths and entries in ZIP containers found no ELF, PE, Java class, WebAssembly, DEX, 64-bit Mach-O or ar archives. The scan covers these formats only. The repository also contains published press and research assets. |
| VM-02.01 · security contact | The [security policy](../SECURITY.md) identifies the private reporting channel, supported versions and response procedure. |

## Best Practices Silver and Gold

| Form fields | Evidence or open requirement |
| --- | --- |
| governance, roles_responsibilities, code_of_conduct | [Decision ownership and release roles](repository-governance.md), [CODEOWNERS](../.github/CODEOWNERS) and [Code of Conduct](../CODE_OF_CONDUCT.md). The repository collaborator listing showed one administrator. |
| documentation_architecture, documentation_quick_start, external_dependencies | [Architecture and contracts](runtime-boundaries.md), [local quickstart](../QUICKSTART.md) and [dependency lockfile](../package-lock.json). |
| vulnerability_response_process, coding_standards, coding_standards_enforced, automated_integration_testing | [Security reporting process](../SECURITY.md), [coding standards](../CONTRIBUTING.md#code-style) and [CI runs on main](https://github.com/sev7enITA/policywatcher/actions/workflows/quality.yml?query=branch%3Amain). |
| small_tasks, code_review_standards | The [contributing guide](../CONTRIBUTING.md#reviewing-a-change) now gives first-task examples and specifies what reviewers check, record and accept. |
| build_repeatable, build_reproducible | For the browser extension, two clean checkouts on the same host, with different time zones, produced matching Chrome, Edge and Safari-source ZIP bytes. SHA-256 for each was `2164efd6d98e7c0e5b3503b895e7a0cb971ac3d69173e0929dbe2672e0b1bce7`. Reproduce with the [extension packaging instructions](../browser-extension/README.md#release-packages). Cross-builder and other release-channel evidence remains outstanding. |
| test_statement_coverage80, test_branch_coverage80 | Verify whole-project statement and branch coverage against the issuer’s 80% thresholds. The [Vitest report](../vitest.config.ts) covers selected modules. |
| signed_releases | The checked web ZIP has a matching published digest. Supply cryptographic release signature or provenance and public verification instructions. |
| bus_factor, contributors_unassociated, two_person_review | Gold requires two people who can sustain the project, two unaffiliated significant contributors, and independent human review on at least half of proposed modifications. Record actual contributions and reviews. The [repository history](https://github.com/sev7enITA/policywatcher/graphs/contributors) and branch rules alone do not establish these conditions. |
