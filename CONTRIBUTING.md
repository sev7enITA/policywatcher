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
   data-quality, or API behavior.
5. Test your changes locally with the quality commands below.
6. Write a clear PR description explaining what changed and why.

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
