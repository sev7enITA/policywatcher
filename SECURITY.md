# Security Policy

## Supported Versions

The current 5.x public web line receives security fixes. Report vulnerabilities in the separately versioned clients and the private Engine 6 preview with the affected version and deployment context. The 1.x through 4.x web releases are historical.

## Reporting a Vulnerability

Use [GitHub private vulnerability reporting](https://github.com/sev7enITA/policywatcher/security/advisories/new) or email security@policywatcher.online.

Include as much detail as possible:

- affected URL, route, API endpoint, or source file;
- steps to reproduce;
- expected impact;
- screenshots, logs, or proof-of-concept details when safe to share;
- whether the issue appears exploitable in production.

Please do not disclose the issue publicly before it has been triaged.

## Response Targets

These are operational targets, not contractual service-level commitments:

- Initial acknowledgement: within 5 business days.
- Initial triage: within 10 business days.
- Remediation plan for validated high-impact findings: as soon as practical.

## Scope

In scope:

- PolicyWatcher web application routes.
- Public API routes exposed by the application.
- Admin authentication and authorization logic.
- Scraper egress and source-handling controls.
- Dataset QA and evidence telemetry logic.
- Public repository workflows and supply-chain configuration.

Out of scope:

- Denial-of-service testing.
- Social engineering.
- Physical attacks.
- Attacks against third-party services not controlled by PolicyWatcher.
- Automated high-volume scanning of the production site without prior consent.

## Security Evidence Boundary

PolicyWatcher publishes automated quality and security checks as operational
evidence. These checks do not certify that the platform is free from
vulnerabilities and do not constitute legal, regulatory, or compliance
certification.

See the [security requirements, threat model and supporting controls](docs/openssf-silver.md#security-requirements-and-assurance-case) for the protections users rely on and the responsibilities of the deployment operator.

## Security Warning Assessments

Dependency warning triage, reachability decisions, remediation status, and
verification evidence are recorded in
[docs/security-warning-assessments.md](docs/security-warning-assessments.md).

## Secrets

Do not open public issues or pull requests containing secrets, tokens, database
files, session keys, API keys, or production credentials. If a secret is exposed,
report it privately so it can be rotated.

### Named account password verifiers

Generate a distinct verifier for each named admin or auditor with `python3 scripts/create-password-verifier.py` in a private terminal. The generator prompts without echo, generates a fresh 128-bit salt and derives a 256-bit verifier with PBKDF2-HMAC-SHA-256 and 600,000 iterations. Store the output in the deployment secret manager under `ADMIN_PASSWORD_HASH` or `AUDITOR_PASSWORD_HASH`. Keep one identity per account and assign distinct usernames.

Migrate one role at a time in staging. Configure its verifier and remove its legacy plaintext password in the same configuration change, restart, and verify login with the original password through the normal route. Check that the other role still has its expected permissions. Apply the same process separately in production with that environment's credentials. The deployment check rejects malformed verifiers and simultaneous plaintext and hash settings. The application still supports existing plaintext-only deployments during migration. A smoke-test client's password belongs in its own secret store. Record completion by environment without publishing secrets or verifiers.

### Credential rotation

Track the owner, environment, key identifier, last rotation and next review in the deployment secret manager. Keep values out of the rotation record. Generate separate high-entropy credentials for each purpose and environment.

For a renderer rotation, install the new primary with the old value in `RENDERER_SECRET_PREVIOUS`, restart the renderer and verify authenticated readiness. Update both the web renderer client and the agent's smoke credential. Run the fixed smoke, remove the previous value, restart, and confirm the old credential is rejected. For admin sessions, rotate the signing secret and increment `ADMIN_SESSION_VERSION` during the approved window. Coordinate single-key operations tokens with all callers. For managed provider keys, issue the replacement, verify the consumer, then revoke the old key. Record completion and the verification outcome. Unattended rotation needs the hosting secret store, consumer restart integration and a recovery owner.

For a systemd deployment, keep ordinary settings in the service configuration and add a separate root-owned, mode-0600 credentials file with an additional `EnvironmentFile=` entry in the service drop-in. Store only secret assignments there, outside the checkout and database. On managed hosting, inject the same variable names from the deployment secret store. Restart the affected process after changing a value and use the checks above. No build is required to rotate runtime credentials.

### Reporter credit

During triage, ask how the reporter wishes to be credited and record any request for anonymity in the private case. At resolution, credit the reporter in the advisory or release notice using their chosen public identifier, unless they requested anonymity. Confirm the wording privately before disclosing identifying information. Review resolved cases across both GitHub and the security mailbox over the preceding twelve months. The public evidence may record aggregate counts and links to already-public credits while private reports and correspondence stay with the case owner.
