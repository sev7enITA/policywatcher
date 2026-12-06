# Contributing to PolicyWatcher

Thank you for your interest in contributing to PolicyWatcher. This document explains how to get involved.

## How to Contribute

### Reporting Issues

- Use GitHub Issues to report bugs or suggest features.
- Include steps to reproduce, expected behavior, and actual behavior.
- Attach screenshots or error logs when relevant.

### Pull Requests

1. Fork the repository and create a feature branch from `main`.
2. Follow the existing code style (TypeScript strict mode, CSS Modules).
3. Add JSDoc comments to all new exported functions and interfaces.
4. Add or update focused tests when changing shared logic, parsing, security,
   data-quality, or API behavior. Every major new feature must include automated
   tests of its new behavior in the same change. Identify those tests in the PR.
5. Test your changes locally with the quality commands below.
6. Write a clear PR description explaining what changed and why.

### Reviewing a change

Read the diff against the problem in the PR and check the affected public contracts, permissions and data handling. Verify the reported test or reproduce the change. Review the CI results for that revision. For release changes, compare artifact contents and recovery instructions. Request changes for unresolved regressions or missing evidence. Record the scope and outcome in the GitHub review. The owner makes the merge decision under the active branch rules.

A first contribution can be small. For example, exercise one step in the [local quickstart](QUICKSTART.md) on a clean checkout and correct an instruction that differs from the observed result. A bilingual contributor can check one section of the [dashboard guide](docs/native-dashboard-user-guide.md) against both interface languages and propose a focused correction.

### Development setup and checks

Start with the [local quickstart](QUICKSTART.md). Run `npm run check` for focused changes. Run `npm test` and `npm run lint:web` for web changes. The companion has its own lockfile and requires `npm ci --prefix mobile/android-companion` before mobile lint and tests. CI also verifies coverage, the production build and database portability.

Use the [maintenance guide](docs/repository-governance.md) for triage targets, review, deprecation and release responsibilities.

### Code Style

- **Language**: TypeScript (strict mode enabled).
- **Components**: React functional components with CSS Modules.
- **Comments**: English only. JSDoc on all exports.
- **Naming**: camelCase for variables/functions, PascalCase for components/interfaces.
- **Imports**: Group by: external packages, internal modules, styles, types.

### Areas Where Help Is Welcome

- Adding new companies to the monitored portfolio (edit `prisma/seed.ts`).
- Improving scraper resilience against new anti-bot patterns.
- Adding support for additional languages beyond EN/IT.
- Writing automated tests (unit, integration, e2e).
- Accessibility improvements (ARIA, keyboard navigation).
- Documentation translations.

## Code of Conduct

See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Security Reports

Do not open public issues for vulnerabilities or leaked secrets. See
[SECURITY.md](SECURITY.md) and report privately to security@policywatcher.online.

## License

By contributing, you agree that your contributions will be licensed under the [CC BY 4.0](LICENSE) license.
