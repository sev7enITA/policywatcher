# Maintaining PolicyWatcher

## Responsibility and triage

The repository owner, @sev7enITA, is accountable for web and client changes, evidence and schema changes, security reports, infrastructure and releases. Contributors propose changes and provide reproducible evidence. A reviewer checks the affected contract and records the result on the PR. A release operator records the artifact digest, staging outcome, approval and production receipt. Before granting write or administrative access, the owner verifies that the incoming collaborator has MFA enabled and required. A deputy becomes an owner after accepting the role and obtaining repository write access.

Triage targets are five business days to acknowledge a public issue and ten to classify it by surface, assign an owner and record an acceptance criterion or a reason for deferral. Use the Product, Engine, Database and Infrastructure milestones for the primary delivery surface. Security reports follow the private channel and targets in [SECURITY.md](../SECURITY.md). Reviewers should give schema migrations, model promotion, publication policy and security changes independent review. Two independent approvals on an author's change require two eligible people besides the author. The owner records any temporary coverage gap on the PR.

## Support and deprecation

The current web major receives fixes. A preview is qualified against its own source contracts and requires explicit promotion. Client releases carry their own versions. For a stable API or data contract, announce the replacement in the changelog and API guide, identify affected consumers, provide a migration example, and retain the old contract for at least one minor release and 90 days. An urgent security withdrawal can take effect sooner with a private incident decision and a public migration notice when disclosure is safe.

## Release evidence

Use the version in the root package, the public release register and the newest changelog entry together. CI runs the release consistency test and validates the dated evidence ledger. A release operator packages once, verifies that digest in staging, and attaches the receipt to the promotion decision. Record web, extension, mobile and experimental engine versions separately. [Promotion procedure](hostinger-staging-promotion.md) · [Year-ahead product direction](product-roadmap.md) · [Interactive roadmap](https://policywatcher.online/roadmap)

When the project receives public recognition, link the issuer’s result from the README within 48 hours. During release review, check the support matrix, installation instructions and public badges against the shipped revision. Track documentation defects in the issue tracker and correct them as part of the affected change.

## Verify a signed distribution

The owner can run the [distribution signing workflow](../.github/workflows/release-signing.yml) on protected main. The build job produces web, VPS and browser-extension source ZIPs. A separate job uses GitHub OIDC and public Sigstore signing infrastructure. No long-lived project signing key is stored on the download host. For public software releases, publish those exact verified bytes, attach the signature bundle and record the full source commit. Fetch the published downloads and verify them from the consumer side. Native Apple and Android packages require their own platform release process.

Download the published archive and its accompanying `release-provenance.jsonl`. Obtain the expected source commit from the release notes. With GitHub CLI installed, verify the archive before installation.

```sh
gh attestation verify "$archive" --repo sev7enITA/policywatcher \
  --bundle release-provenance.jsonl \
  --signer-workflow sev7enITA/policywatcher/.github/workflows/release-signing.yml \
  --source-ref refs/heads/main --source-digest "$expected_source_commit" \
  --deny-self-hosted-runners
```

The CLI verifies the artifact digest, certificate and transparency evidence against its trusted Sigstore roots. A checksum-only historical download will have no matching workflow attestation. [GitHub verifier documentation](https://cli.github.com/manual/gh_attestation_verify)

## Maintainer continuity exercise

The owner records an accepted alternate and the scope of their authority in the governance record, or documents an equivalent lawful recovery arrangement. Keep actual credentials, recovery codes and private contact details outside the repository. On confirmed loss of the owner, the alternate must be able to open and close an issue, accept a change through protected main, and issue a verifiable release within seven days. Include DNS and distribution rights if release availability depends on them.

Exercise the procedure using a test issue, a normal reviewed change and a disposable release candidate. Record the date, which steps the alternate completed independently, elapsed time and any remaining dependency on the owner. Record an explicit failure if an essential action still requires the unavailable person.
