# Maintaining PolicyWatcher

## Responsibility and triage

The repository owner, @sev7enITA, is accountable for web and client changes, evidence and schema changes, security reports, infrastructure and releases. Contributors propose changes and provide reproducible evidence. A reviewer checks the affected contract and records the result on the PR. A release operator records the artifact digest, staging outcome, approval and production receipt. Before granting write or administrative access, the owner verifies that the incoming collaborator has MFA enabled and required. A deputy becomes an owner after accepting the role and obtaining repository write access.

Triage targets are five business days to acknowledge a public issue and ten to classify it by surface, assign an owner and record an acceptance criterion or a reason for deferral. Use the Product, Engine, Database and Infrastructure milestones for the primary delivery surface. Security reports follow the private channel and targets in [SECURITY.md](../SECURITY.md). Reviewers should give schema migrations, model promotion, publication policy and security changes independent review. Two independent approvals on an author's change require two eligible people besides the author. The owner records any temporary coverage gap on the PR.

## Support and deprecation

The current web major receives fixes. A preview is qualified against its own source contracts and requires explicit promotion. Client releases carry their own versions. For a stable API or data contract, announce the replacement in the changelog and API guide, identify affected consumers, provide a migration example, and retain the old contract for at least one minor release and 90 days. An urgent security withdrawal can take effect sooner with a private incident decision and a public migration notice when disclosure is safe.

## Release evidence

Use the version in the root package, the public release register and the newest changelog entry together. CI runs the release consistency test and validates the dated evidence ledger. A release operator packages once, verifies that digest in staging, and attaches the receipt to the promotion decision. Record web, extension, mobile and experimental engine versions separately. [Promotion procedure](hostinger-staging-promotion.md) · [Roadmap](https://policywatcher.online/roadmap)

When the project receives public recognition, link the issuer’s result from the README within 48 hours. During release review, check the support matrix, installation instructions and public badges against the shipped revision. Track documentation defects in the issue tracker and correct them as part of the affected change.
