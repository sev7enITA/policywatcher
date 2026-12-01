#!/usr/bin/env bash
# Build and verify a clean, traceable Hostinger source artifact.

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUTPUT_INPUT="${1:-${APP_DIR}/artifacts/hostinger}"
if [[ "${OUTPUT_INPUT}" = /* ]]; then
  OUTPUT_DIR="${OUTPUT_INPUT}"
else
  OUTPUT_DIR="${APP_DIR}/${OUTPUT_INPUT}"
fi
VERSION="$(node -p "require('${APP_DIR}/package.json').version")"
LOCK_VERSION="$(node -p "require('${APP_DIR}/package-lock.json').version")"
RELEASE_NAME="$(sed -n "s/.*POLICYWATCHER_RELEASE_NAME = '\([^']*\)'.*/\1/p" "${APP_DIR}/src/lib/release.ts")"
RELEASE_VERSION="$(sed -n "s/.*POLICYWATCHER_VERSION = '\([^']*\)'.*/\1/p" "${APP_DIR}/src/lib/release.ts")"
SOURCE_REVISION="$(git -C "${APP_DIR}" rev-parse HEAD)"
SOURCE_STATE="clean"
SOURCE_STATE_DIGEST=""
DATE_STAMP="$(date +%Y-%m-%d)"
ARTIFACT_LABEL="${POLICYWATCHER_ARTIFACT_LABEL:-}"
ENGINE_DISTRIBUTION="${POLICYWATCHER_PACKAGE_DISTRIBUTION:-private-preview}"
case "${ENGINE_DISTRIBUTION}" in
  private-preview) ;;
  public-engine) ARTIFACT_LABEL="${ARTIFACT_LABEL:-engine6-public-candidate}" ;;
  *) echo "Unknown package distribution." >&2; exit 1 ;;
esac
if [[ -n "${ARTIFACT_LABEL}" ]] && [[ ! "${ARTIFACT_LABEL}" =~ ^[a-z0-9][a-z0-9.-]*$ ]]; then
  echo "POLICYWATCHER_ARTIFACT_LABEL must contain lowercase letters, numbers, dots or hyphens." >&2
  exit 1
fi
ARTIFACT_SUFFIX="${ARTIFACT_LABEL:+-${ARTIFACT_LABEL}}"
ARCHIVE_NAME="PolicyWatcher-${VERSION}-hostinger-${DATE_STAMP}${ARTIFACT_SUFFIX}.zip"
ARCHIVE="${OUTPUT_DIR}/${ARCHIVE_NAME}"
CHECKSUM="${ARCHIVE}.sha256"
STAGING_DIR="$(mktemp -d /tmp/policywatcher-package.XXXXXX)"
EXTRACT_DIR="$(mktemp -d /tmp/policywatcher-verify.XXXXXX)"

cleanup() {
  find "${STAGING_DIR}" "${EXTRACT_DIR}" -depth -delete 2>/dev/null || true
}
trap cleanup EXIT

if ! git -C "${APP_DIR}" diff --quiet || ! git -C "${APP_DIR}" diff --cached --quiet; then
  if [[ "${POLICYWATCHER_ALLOW_DIRTY_PACKAGE:-0}" != "1" ]]; then
    echo "Tracked source changes are not committed; set POLICYWATCHER_ALLOW_DIRTY_PACKAGE=1 only for an explicit workspace-snapshot artifact." >&2
    exit 1
  fi
  SOURCE_STATE="workspace-snapshot"
  SOURCE_STATE_DIGEST="$({ git -C "${APP_DIR}" diff --binary HEAD -- .; git -C "${APP_DIR}" ls-files --others --exclude-standard -- data docs/ai-evaluation-protocol-2026-08-14.md docs/communications docs/hostinger-staging-promotion.md docs/media/policywatcher-civic-global-campaign-2026-08-18 docs/media/policywatcher-civico-associations-2026-08-18 docs/media/policywatcher-release-evidence-pulse docs/media/policywatcher-v4-foundation-beta-2026-08-20 docs/press-brief-3.9.0-beta.42.md docs/press-release-3.9.0-beta.42-en.md docs/press-release-3.9.0-beta.42-it.md docs/press-release-4.0.0-beta.1-en.md docs/press-release-4.0.0-beta.1-it.md docs/releases/policywatcher-3.9.0-beta.42-github-release.md docs/reports/policywatcher-ai-bakeoff-baseline-2026-08-14.md docs/reports/policywatcher-civico-ui-ux-audit-2026-08-18.md docs/seo-canonical-realignment-2026-08-08.md evals prisma/migrations/20260814070000_ai_model_telemetry prisma/migrations/20260817090000_source_integrity_control prisma/migrations/20260819120000_investor_magic_links scripts/ai-bakeoff.ts scripts/create-staging-database.mjs scripts/generate-civic-campaign-infographics.ts scripts/generate-release-evidence-assets.mjs scripts/generate-sitemap-er.mjs scripts/hostinger-environment-gate.mjs scripts/hostinger-managed-build.mjs scripts/hostinger-normalize-sqlite-datetimes.mjs scripts/hostinger-promote-release.mjs scripts/hostinger-staging-smoke.mjs scripts/present-ui-ux-release.mjs scripts/validate-internal-study-config.cjs public/infographics public/press-kit/policywatcher-release-evidence-pulse-background-2026-08-15.png public/press-kit/policywatcher-release-evidence-pulse-en-2026-08-15.png public/press-kit/policywatcher-release-evidence-pulse-en-2026-08-15.webp public/press-kit/policywatcher-release-evidence-pulse-it-2026-08-15.png public/press-kit/policywatcher-release-evidence-pulse-it-2026-08-15.webp public/press-kit/policywatcher-v4-foundation-beta-en-2026-08-20.png public/press-kit/policywatcher-v4-foundation-beta-en-2026-08-20.webp public/press-kit/policywatcher-fact-sheet-en-2026-08-19.pdf public/press-kit/policywatcher-fact-sheet-en-2026-08-19.txt public/press-kit/policywatcher-fact-sheet-it-2026-08-19.pdf public/press-kit/policywatcher-fact-sheet-it-2026-08-19.txt src/app/admin/executive-study src/app/admin/InvestorAccessPanel.tsx src/app/admin/explainability/AiTelemetryPanel.tsx src/app/api/admin/ai-telemetry/route.ts src/app/api/admin/investor-access src/app/api/investor src/app/investor src/app/associazioni src/app/en/associations src/app/it/associazioni src/app/infographics/layout.tsx src/app/methodology/confidence/layout.tsx src/app/timeline/layout.tsx src/app/unsubscribe/layout.tsx src/components/ExperienceControlCenter.module.css src/components/ExperienceControlCenter.tsx src/components/GlobalContextControl.module.css src/components/GlobalContextControl.tsx src/lib/__tests__/executiveStudy.test.ts src/lib/__tests__/investorAccess.test.ts src/lib/aiEvaluation.ts src/lib/aiTelemetry.ts src/lib/changeConfirmation.ts src/lib/civicOrganizations.ts src/lib/dashboardWorkflow.ts src/lib/experiencePreferences.ts src/lib/geminiPolicySchema.ts src/lib/globalContext.ts src/lib/internalExecutiveStudyServer.ts src/lib/internalExecutiveStudyTypes.ts src/lib/investorAccess.ts src/lib/investorAccessService.ts src/lib/investorMutationBoundary.ts src/lib/siteOrigin.ts | while IFS= read -r snapshot_file; do shasum -a 256 "${APP_DIR}/${snapshot_file}"; done; } | shasum -a 256 | awk '{print $1}')"
  if [[ -f "${APP_DIR}/src/app/observatory/layout.tsx" ]] && ! git -C "${APP_DIR}" ls-files --error-unmatch -- src/app/observatory/layout.tsx >/dev/null 2>&1; then
    SOURCE_STATE_DIGEST="$({ printf '%s\n' "${SOURCE_STATE_DIGEST}"; shasum -a 256 "${APP_DIR}/src/app/observatory/layout.tsx"; } | shasum -a 256 | awk '{print $1}')"
  fi
  for portability_source in \
    prisma/postgresql/migrations/00000000000000_postgresql_baseline/migration.sql \
    prisma/postgresql/migrations/migration_lock.toml \
    scripts/database-provider.mjs scripts/prepare-database.sh \
    scripts/prisma-active-schema.mjs scripts/postgresql-contract-smoke.mjs \
    scripts/postgresql-rehearsal-lib.mjs scripts/postgresql-rehearsal.mjs \
    scripts/postgresql-rehearsal-target-preflight.mjs scripts/postgresql-rehearsal-worker.mjs \
    scripts/create-postgresql-rehearsal-fixture.mjs docs/postgresql-rehearsal.md \
    prisma/migrations/20260820100000_document_evidence_model/migration.sql \
    prisma/migrations/20260820130000_scan_run_lifecycle/migration.sql \
    prisma/migrations/20260820133000_subscriber_double_opt_in/migration.sql \
    docs/document-evidence-model.md docs/document-evidence-backfill-runbook.md \
    docs/audit-v4.0.0-beta.1-wave-1b.md \
    docs/audit-v4.0.0-beta.2-assessment-remediation.md \
    docs/client-compatibility-matrix-v4.md \
    docs/releases/policywatcher-4.0.0-beta.2-github-release.md \
    docs/media/policywatcher-v4-beta2-value-2026-08-20/README.md \
    docs/media/policywatcher-v4-beta2-value-2026-08-20/policywatcher-v4-beta2-value-infographic-en-2026-08-20.svg \
    docs/media/policywatcher-v4-beta2-value-2026-08-20/policywatcher-v4-beta2-value-background-ai-2026-08-20.png \
    scripts/backfill-document-evidence.ts scripts/reconcile-document-evidence.ts \
    scripts/smoke-document-evidence-dual-write.ts scripts/gate-document-evidence-activation.ts \
    src/lib/documentEvidenceSync.ts src/lib/documentEvidenceReconciliation.ts \
    src/lib/documentEvidenceMigration.ts src/app/api/v1/publication-readiness/route.ts \
    src/lib/encryptedBackup.ts src/app/api/live/route.ts \
    src/app/api/subscribers/confirm/route.ts src/app/confirm-subscription/layout.tsx \
    src/app/confirm-subscription/page.tsx src/app/error.tsx src/app/admin/loading.tsx \
    src/app/RouteStatus.module.css \
    public/press-kit/policywatcher-fact-sheet-en-2026-08-20.pdf \
    public/press-kit/policywatcher-fact-sheet-en-2026-08-20.txt \
    public/press-kit/policywatcher-fact-sheet-it-2026-08-20.pdf \
    public/press-kit/policywatcher-fact-sheet-it-2026-08-20.txt \
    public/press-kit/policywatcher-v4-beta2-value-infographic-en-2026-08-20.png \
    public/press-kit/policywatcher-v4-beta2-value-infographic-en-2026-08-20.webp \
    src/lib/publicEvidenceIds.ts src/lib/provisionTaxonomy.ts \
    src/lib/publicationReadinessServer.ts src/lib/databaseErrors.ts; do
    if [[ -f "${APP_DIR}/${portability_source}" ]] && ! git -C "${APP_DIR}" ls-files --error-unmatch -- "${portability_source}" >/dev/null 2>&1; then
      SOURCE_STATE_DIGEST="$({ printf '%s\n' "${SOURCE_STATE_DIGEST}"; shasum -a 256 "${APP_DIR}/${portability_source}"; } | shasum -a 256 | awk '{print $1}')"
    fi
  done
fi
if [[ "${VERSION}" != "${LOCK_VERSION}" || "${VERSION}" != "${RELEASE_VERSION}" ]]; then
  echo "Release version mismatch: package=${VERSION}, lock=${LOCK_VERSION}, UI=${RELEASE_VERSION}." >&2
  exit 1
fi
if [[ -z "${RELEASE_NAME}" ]]; then
  echo "Release name is missing from src/lib/release.ts." >&2
  exit 1
fi

mkdir -p "${OUTPUT_DIR}"
if [[ -e "${ARCHIVE}" || -e "${CHECKSUM}" ]]; then
  echo "Release output already exists; move it aside before rebuilding: ${ARCHIVE}" >&2
  exit 1
fi

required_sources=(
  package.json package-lock.json next.config.ts tsconfig.json server.js design-qa.md
  README.md HOSTINGER-DEPLOY.md CHANGELOG.md SECURITY.md LICENSE .env.example public src shared prisma scripts integrations evals data
  docs/citizen-experience.md docs/citizen-experience-validation.md
  docs/evidence-assurance-pilot.md docs/reports/eu-terms-reuse-2026-10-07
  docs/reports/evidence-assurance-release-2026-10-07
  docs/releases/policywatcher-5.0.0-github-release.md docs/releases/policywatcher-5.1.0-github-release.md
  docs/releases/policywatcher-5.2.0-github-release.md docs/releases/policywatcher-5.5.0-github-release.md
  docs/document-scope-2026-10-01.md
  docs/releases/policywatcher-4.0.0-beta.5-github-release.md
  docs/seo-visibility-implementation-2026-09-23.md
  docs/dataset-confidence-audit-2026-07-05.md docs/audit-v3.6.5.md
  docs/audit-v3.7.0.md docs/audit-v3.7.1.md docs/audit-v3.7.2.md docs/audit-v3.8.0.md docs/audit-v3.8.1.md docs/audit-v3.8.2.md docs/audit-v3.8.3.md docs/audit-v3.8.3-beta.2.md docs/audit-v3.8.3-beta.3.md docs/audit-v3.8.3-beta.4.md docs/beta-evidence-cycle-v3.8.3.md docs/platform-state-of-art-2026-07-05.md
  docs/audit-v3.9.0-beta.1.md docs/audit-v3.9.0-beta.2.md docs/audit-v3.9.0-beta.3.md docs/audit-v3.9.0-beta.4.md docs/audit-v3.9.0-beta.5.md docs/audit-v3.9.0-beta.6.md docs/audit-v3.9.0-beta.7.md docs/audit-v3.9.0-beta.8.md docs/audit-v3.9.0-beta.9.md docs/audit-v3.9.0-beta.10.md docs/audit-v3.9.0-beta.11.md docs/audit-v3.9.0-beta.12.md docs/audit-v3.9.0-beta.13.md docs/audit-v3.9.0-beta.14.md docs/audit-v3.9.0-beta.15.md docs/audit-v3.9.0-beta.16.md docs/audit-v3.9.0-beta.17.md docs/audit-v3.9.0-beta.18.md docs/audit-v3.9.0-beta.19.md docs/audit-v3.9.0-beta.20.md docs/audit-v3.9.0-beta.21.md docs/audit-v3.9.0-beta.22.md docs/audit-v3.9.0-beta.23.md docs/audit-v3.9.0-beta.24.md docs/audit-v3.9.0-beta.25.md docs/audit-v3.9.0-beta.26.md docs/audit-v3.9.0-beta.27.md docs/audit-v3.9.0-beta.28.md docs/audit-v3.9.0-beta.29.md docs/audit-v3.9.0-beta.30.md docs/audit-v3.9.0-beta.31.md docs/audit-v3.9.0-beta.32.md docs/audit-v3.9.0-beta.33.md docs/audit-v3.9.0-beta.34.md docs/audit-v3.9.0-beta.35.md docs/audit-v3.9.0-beta.36.md docs/audit-v3.9.0-beta.37.md docs/audit-v3.9.0-beta.38.md docs/audit-v3.9.0-beta.39.md docs/audit-v3.9.0-beta.40.md docs/audit-v3.9.0-beta.41.md docs/audit-v3.9.0-beta.42.md docs/audit-v4.0.0-beta.1.md docs/associations-vertical.md docs/crawlable-public-knowledge-layer.md docs/platform-state-of-art-2026-07-05.it.md docs/third-party-validation.md docs/public-api-v1.md docs/integrations.md docs/source-reliability.md docs/azure/enterprise-api-v2.md docs/azure/apim-policy.xml
  docs/architecture/native-dashboard-engine.md docs/architecture/native-dashboard-functional-implementation-report.md docs/architecture/vizro-patterns-knowledge-base.md
  docs/native-dashboard-user-guide.md docs/dashboard-workflow-and-global-civic-2026-08-06.md
  docs/global-consumer-association-research-2026-08-07.md
  docs/ux-research-august-2026.md docs/presentation-ui-ux-beta41-2026-08-07.md
  docs/communications docs/media/policywatcher-civic-global-campaign-2026-08-18
  docs/media/policywatcher-civico-associations-2026-08-18 docs/reports/policywatcher-civico-ui-ux-audit-2026-08-18.md
  docs/seo-canonical-realignment-2026-08-08.md
  docs/hostinger-staging-promotion.md
  docs/postgresql-readiness.md
  docs/postgresql-rehearsal.md
  docs/document-evidence-model.md
  docs/document-evidence-backfill-runbook.md
  docs/audit-v4.0.0-beta.1-wave-1b.md
  docs/audit-v4.0.0-beta.2-assessment-remediation.md
  docs/audit-v4.0.0-beta.3-ai-discoverability.md
  docs/client-compatibility-matrix-v4.md
  docs/reports/policywatcher-v4-vs-v3-2026-08-20.artifact.json
  docs/reports/policywatcher-v4-vs-v3-2026-08-20.html
  docs/reports/policywatcher-v4-vs-v3-2026-08-20.sql
  docs/ai-evaluation-protocol-2026-08-14.md docs/reports/policywatcher-ai-bakeoff-baseline-2026-08-14.md docs/reports/policywatcher-ai-bakeoff-observed-2026-08-14.md docs/reports/policywatcher-security-diff-beta42-2026-08-15.md
  docs/sitemap-er-2026-08-07.md docs/sitemap-er-2026-08-07.mmd docs/sitemap-er-2026-08-07.json
  docs/press-outreach-2026-07-27.md
  docs/press-newsroom-measurement.md
  docs/editorial-pulse.md
  docs/press-release-3.9.0-beta.13-it.md
  docs/press-release-3.9.0-beta.13-en.md
  docs/press-release-3.9.0-beta.42-it.md docs/press-release-3.9.0-beta.42-en.md
  docs/press-release-4.0.0-beta.1-it.md docs/press-release-4.0.0-beta.1-en.md
  docs/press-brief-3.9.0-beta.42.md docs/releases/policywatcher-3.9.0-beta.42-github-release.md
  docs/releases/policywatcher-4.0.0-beta.1-github-release.md
  docs/releases/policywatcher-4.0.0-beta.2-github-release.md
  docs/releases/policywatcher-4.0.0-beta.3-github-release.md
  docs/media/policywatcher-release-evidence-pulse
  docs/media/policywatcher-v4-foundation-beta-2026-08-20
  docs/media/policywatcher-v4-beta2-value-2026-08-20
)
for source in "${required_sources[@]}"; do
  if [[ ! -e "${APP_DIR}/${source}" ]]; then
    echo "Required release source is missing: ${source}" >&2
    exit 1
  fi
  mkdir -p "${STAGING_DIR}/$(dirname "${source}")"
  cp -R "${APP_DIR}/${source}" "${STAGING_DIR}/${source}"
done

# Directory sources are copied recursively for a self-contained deployment, but
# unrelated untracked files in those directories must never enter a release.
# New release assets are therefore packaged only after they have been committed.
while IFS= read -r untracked; do
  [[ -z "${untracked}" ]] && continue
  case "${untracked}" in
    src/app/observatory/layout.tsx)
      continue
      ;;
    scripts/hostinger-managed-build.mjs|scripts/validate-internal-study-config.cjs|src/app/admin/executive-study/ExecutiveStudyClient.tsx|src/app/admin/executive-study/ExecutiveStudyOutline.tsx|src/app/admin/executive-study/executiveStudy.module.css|src/app/admin/executive-study/page.tsx|src/lib/__tests__/executiveStudy.test.ts|src/lib/internalExecutiveStudyServer.ts|src/lib/internalExecutiveStudyTypes.ts)
      continue
      ;;
    prisma/migrations/20260819120000_investor_magic_links/migration.sql|src/app/admin/InvestorAccessPanel.tsx|src/app/admin/executive-study/ExecutiveStudyDocument.tsx|src/app/api/admin/investor-access/*|src/app/api/investor/*|src/app/investor/*|src/lib/__tests__/investorAccess.test.ts|src/lib/investorAccess.ts|src/lib/investorAccessService.ts|src/lib/investorMutationBoundary.ts)
      continue
      ;;
    prisma/postgresql/migrations/00000000000000_postgresql_baseline/migration.sql|prisma/postgresql/migrations/migration_lock.toml|scripts/database-provider.mjs|scripts/prepare-database.sh|scripts/prisma-active-schema.mjs|scripts/postgresql-contract-smoke.mjs|src/lib/databaseErrors.ts)
      continue
      ;;
    scripts/postgresql-rehearsal*.mjs|scripts/create-postgresql-rehearsal-fixture.mjs)
      continue
      ;;
    prisma/migrations/20260820100000_document_evidence_model/migration.sql|src/app/api/v1/publication-readiness/route.ts|src/lib/publicEvidenceIds.ts|src/lib/provisionTaxonomy.ts|src/lib/publicationReadinessServer.ts|src/lib/documentEvidenceSync.ts|src/lib/documentEvidenceReconciliation.ts|src/lib/documentEvidenceMigration.ts|src/lib/__tests__/documentEvidenceMigration.test.ts|scripts/backfill-document-evidence.ts|scripts/reconcile-document-evidence.ts|scripts/smoke-document-evidence-dual-write.ts|scripts/gate-document-evidence-activation.ts)
      continue
      ;;
    prisma/migrations/20260820130000_scan_run_lifecycle/migration.sql|prisma/migrations/20260820133000_subscriber_double_opt_in/migration.sql|src/lib/encryptedBackup.ts|src/app/api/live/route.ts|src/app/api/subscribers/confirm/route.ts|src/app/confirm-subscription/layout.tsx|src/app/confirm-subscription/page.tsx|src/app/error.tsx|src/app/admin/loading.tsx|src/app/RouteStatus.module.css)
      continue
      ;;
    public/press-kit/policywatcher-v4-foundation-beta-en-2026-08-20.png|public/press-kit/policywatcher-v4-foundation-beta-en-2026-08-20.webp|public/press-kit/policywatcher-v4-beta2-value-infographic-en-2026-08-20.png|public/press-kit/policywatcher-v4-beta2-value-infographic-en-2026-08-20.webp|public/press-kit/policywatcher-fact-sheet-en-2026-08-19.pdf|public/press-kit/policywatcher-fact-sheet-en-2026-08-19.txt|public/press-kit/policywatcher-fact-sheet-it-2026-08-19.pdf|public/press-kit/policywatcher-fact-sheet-it-2026-08-19.txt)
      continue
      ;;
    public/press-kit/policywatcher-fact-sheet-en-2026-08-20.pdf|public/press-kit/policywatcher-fact-sheet-en-2026-08-20.txt|public/press-kit/policywatcher-fact-sheet-it-2026-08-20.pdf|public/press-kit/policywatcher-fact-sheet-it-2026-08-20.txt)
      continue
      ;;
    prisma/migrations/20260814070000_ai_model_telemetry/migration.sql|prisma/migrations/20260817090000_source_integrity_control/migration.sql|public/infographics/policywatcher-experience-map-er-sitemap-2026-08.png|public/infographics/policywatcher-experience-map-er-sitemap-2026-08.webp|public/infographics/policywatcher-civic-5w-global-directory-2026-08-18-v3.png|public/infographics/policywatcher-civic-technical-coverage-2026-08-18-v3.png|public/infographics/policywatcher-civic-editorial-workflow-2026-08-18.png|public/infographics/policywatcher-civic-editorial-workflow-2026-08-18.svg|public/infographics/policywatcher-civic-world-coverage-map-2026-08-18.png|public/infographics/policywatcher-civic-world-coverage-map-2026-08-18.svg|public/infographics/policywatcher-civico-associazioni-globali-2026-08-18.png|scripts/ai-bakeoff.ts|scripts/create-staging-database.mjs|scripts/generate-civic-campaign-infographics.ts|scripts/generate-sitemap-er.mjs|scripts/hostinger-environment-gate.mjs|scripts/hostinger-normalize-sqlite-datetimes.mjs|scripts/hostinger-promote-release.mjs|scripts/hostinger-staging-smoke.mjs|scripts/present-ui-ux-release.mjs|src/app/admin/explainability/AiTelemetryPanel.tsx|src/app/api/admin/ai-telemetry/route.ts|src/app/associazioni/CivicDirectory.module.css|src/app/associazioni/CivicDirectory.tsx|src/app/associazioni/LocalizedAssociationsPage.tsx|src/app/en/associations/page.tsx|src/app/it/associazioni/page.tsx|src/app/infographics/layout.tsx|src/app/methodology/confidence/layout.tsx|src/app/timeline/layout.tsx|src/app/unsubscribe/layout.tsx|src/components/ExperienceControlCenter.module.css|src/components/ExperienceControlCenter.tsx|src/components/GlobalContextControl.module.css|src/components/GlobalContextControl.tsx|src/lib/aiEvaluation.ts|src/lib/aiTelemetry.ts|src/lib/changeConfirmation.ts|src/lib/civicOrganizations.ts|src/lib/dashboardWorkflow.ts|src/lib/experiencePreferences.ts|src/lib/geminiPolicySchema.ts|src/lib/globalContext.ts|src/lib/siteOrigin.ts)
      continue
      ;;
  esac
  if [[ -e "${STAGING_DIR}/${untracked}" ]]; then
    find "${STAGING_DIR}/${untracked}" -depth -delete
  fi
done < <(git -C "${APP_DIR}" ls-files --others --exclude-standard -- public src shared prisma scripts integrations)

# Confidential study payloads are provisioned separately on the server and
# must never enter the source ZIP, even when an ignored file exists below src.
if [[ -d "${STAGING_DIR}/src/private" ]]; then
  find "${STAGING_DIR}/src/private" -depth -delete
fi

# Full editorial Press Kit ZIPs are committed and checksum-listed in Git, but
# are downloaded from GitHub by the public site. Do not nest those already
# compressed release assets inside the Hostinger application artifact.
find "${STAGING_DIR}/public/press-kit" -maxdepth 1 -type f -name 'policywatcher-press-package-*.zip' -delete

find "${STAGING_DIR}" -depth \( \
  -path '*/__tests__/*' -o -name __tests__ -o \
  -path '*/__pycache__/*' -o -name __pycache__ \
\) -delete
find "${STAGING_DIR}" -type f \( -name '*.db' -o -name '*.sqlite' -o -name '*.sqlite3' -o -name '*.pyc' -o -name '.DS_Store' \) -delete
# Hostinger installs production dependencies only. Keep replay fixtures and CLIs,
# but exclude development-only evaluation runners from Next's TypeScript graph.
find "${STAGING_DIR}/evals" -type f \( -name '*vitest.config.ts' -o -name '*.rehearsal.ts' \) -delete
# The provider-specific schema is generated deterministically during install;
# never package a workspace materialization that could be stale.
find "${STAGING_DIR}/prisma/postgresql" -maxdepth 1 -type f -name 'schema.prisma' -delete 2>/dev/null || true

if [[ "${ENGINE_DISTRIBUTION}" = "public-engine" ]]; then
  if [[ "${SOURCE_STATE}" != "clean" ]]; then
    echo "The public Engine 6 candidate must come from a clean commit." >&2
    exit 1
  fi
  node "${APP_DIR}/scripts/engine-implementation-manifest.mjs" --check
  # Every staged engine input must still match the source commit before the
  # one intentional packaging change is made.
  git -C "${APP_DIR}" show "${SOURCE_REVISION}:src/lib/engineImplementation.generated.json" | cmp - "${STAGING_DIR}/src/lib/engineImplementation.generated.json"
  node "${APP_DIR}/scripts/engine-implementation-manifest.mjs" --root "${STAGING_DIR}" --check
  node -e '
    const fs = require("node:fs");
    const path = process.argv[1];
    if (JSON.parse(fs.readFileSync(path)).channel !== "private-preview") throw Error("unexpected_source_distribution");
    fs.writeFileSync(path, JSON.stringify({ channel: "public-engine" }) + "\n");
  ' "${STAGING_DIR}/src/lib/distribution.json"
  node "${APP_DIR}/scripts/engine-implementation-manifest.mjs" --root "${STAGING_DIR}"
fi

node -e '
  const fs = require("fs");
  const [target, version, releaseName, revision, artifactLabel, sourceState, sourceStateDigest] = process.argv.slice(1);
  const root = require("node:path").dirname(target);
  const channel = JSON.parse(fs.readFileSync(root + "/src/lib/distribution.json")).channel;
  const implementationHash = JSON.parse(fs.readFileSync(root + "/src/lib/engineImplementation.generated.json")).hash;
  fs.writeFileSync(target, JSON.stringify({
    product: "PolicyWatcher",
    version,
    releaseName,
    sourceRevision: revision,
    distributionChannel: channel,
    engineImplementationHash: implementationHash,
    sourceState,
    sourceStateDigest: sourceStateDigest || null,
    builtAt: new Date().toISOString(),
    target: "Hostinger Next.js source deployment",
    startupCommand: "npm start",
    startupFile: "server.js",
    databaseIncluded: false,
    artifactLabel: artifactLabel || null
  }, null, 2) + "\n");
' "${STAGING_DIR}/release-manifest.json" "${VERSION}" "${RELEASE_NAME}" "${SOURCE_REVISION}" "${ARTIFACT_LABEL}" "${SOURCE_STATE}" "${SOURCE_STATE_DIGEST}"

(cd "${STAGING_DIR}" && zip -q -r "${ARCHIVE}" .)

archive_entries="$(zipinfo -1 "${ARCHIVE}")"
if printf '%s\n' "${archive_entries}" | grep -E '(^/|(^|/)\.\.(/|$))' >/dev/null; then
  echo "Archive contains an absolute or traversal path." >&2
  exit 1
fi
if printf '%s\n' "${archive_entries}" | grep -E '^evals/.*(vitest\.config|\.rehearsal)\.ts$' >/dev/null; then
  echo "Archive contains a development-only evaluation runner." >&2
  exit 1
fi
if printf '%s\n' "${archive_entries}" | grep -E '(^|/)(node_modules|\.next|\.git|artifacts|__tests__|__pycache__)(/|$)|\.(db|sqlite|sqlite3|pyc|pem|p12|pfx|key)$|-(wal|shm|journal)$' >/dev/null; then
  echo "Archive contains a forbidden runtime, database, test, cache, or secret-key path." >&2
  exit 1
fi
if printf '%s\n' "${archive_entries}" | grep -E '^public/press-kit/policywatcher-press-package-.*\.zip$' >/dev/null; then
  echo "Archive contains a Press Kit package that must be served from GitHub." >&2
  exit 1
fi
while IFS= read -r entry; do
  case "${entry}" in
    .env.example) ;;
    .env|.env.*|*/.env|*/.env.*)
      echo "Archive contains an environment secret file: ${entry}" >&2
      exit 1
      ;;
  esac
done <<< "${archive_entries}"
if printf '%s\n' "${archive_entries}" | grep -E '(^|/)src/private(/|$)|(^|/)internal-previews(/|$)|(^|/)reports/policywatcher-executive-mba(/|$)' >/dev/null; then
  echo "Archive contains confidential Executive Study material." >&2
  exit 1
fi

required_entries=(
  package.json package-lock.json release-manifest.json HOSTINGER-DEPLOY.md server.js src/lib/release.ts
  shared/citizen.ts shared/citizenGuides.ts src/lib/citizenData.ts
  src/app/per-te/page.tsx src/app/per-te/CitizenClient.tsx src/app/api/v1/citizen-feed/route.ts
  scripts/validate-internal-study-config.cjs
  src/app/admin/executive-study/page.tsx src/app/admin/executive-study/ExecutiveStudyClient.tsx
  src/app/admin/executive-study/ExecutiveStudyOutline.tsx src/app/admin/executive-study/ExecutiveStudyDocument.tsx src/app/admin/executive-study/executiveStudy.module.css
  src/lib/internalExecutiveStudyServer.ts src/lib/internalExecutiveStudyTypes.ts
  src/app/admin/InvestorAccessPanel.tsx src/app/api/admin/investor-access/route.ts
  src/app/api/admin/investor-access/[grantId]/route.ts src/app/api/investor/redeem/route.ts src/app/api/investor/logout/route.ts
  src/app/investor/access/page.tsx src/app/investor/access/InvestorAccessClient.tsx src/app/investor/access/investorAccess.module.css
  src/app/investor/executive-study/page.tsx src/app/investor/executive-study/InvestorEndSessionButton.tsx
  src/lib/investorAccess.ts src/lib/investorAccessService.ts src/lib/investorMutationBoundary.ts
  src/app/api/admin/database-readiness/route.ts src/lib/databaseReadiness.ts
  src/app/integrations/page.tsx src/app/api/v2/openapi.json/route.ts
  src/app/api/v1/agent/openapi.json/route.ts src/app/api/v1/agent/change-brief/route.ts
  src/app/api/v1/agent/observatory-brief/route.ts src/app/api/v1/agent/capabilities/route.ts
  src/lib/agentGateway.ts src/lib/contractEvidence.ts
  src/app/office-addin/contract-review/page.tsx src/app/office-addin/contract-review/ContractReviewClient.tsx
  integrations/microsoft-copilot/policywatcher-evidence-agent/manifest.json
  integrations/google-agent-builder/policywatcher-evidence-tool/openapi.json
  integrations/amazon-quick/policywatcher-evidence-connector/openapi.json
  integrations/amazon-q-business/policywatcher-evidence-plugin/openapi.json
  integrations/office-word/policywatcher-contract-evidence-review/manifest.xml
  src/app/collections/page.tsx src/app/api/v1/evidence-collections/route.ts src/lib/evidenceCollection.ts
  src/app/associazioni/page.tsx src/app/associazioni/AssociationsClient.tsx
  src/app/associazioni/LocalizedAssociationsPage.tsx src/app/en/associations/page.tsx src/app/it/associazioni/page.tsx
  src/app/associazioni/CivicDirectory.tsx src/app/associazioni/CivicDirectory.module.css
  src/app/associazioni/associazioni.module.css src/lib/associationVertical.ts src/lib/civicOrganizations.ts
  src/components/GlobalContextControl.tsx src/components/GlobalContextControl.module.css src/lib/globalContext.ts
  src/app/DashboardClient.tsx src/app/Dashboard.module.css src/lib/dashboardWorkflow.ts
  src/components/ExperienceControlCenter.tsx src/components/ExperienceControlCenter.module.css src/lib/experiencePreferences.ts
  src/app/infographics/page.tsx src/app/infographics/infographics.module.css
  public/infographics/policywatcher-experience-map-er-sitemap-2026-08.webp
  public/infographics/policywatcher-experience-map-er-sitemap-2026-08.png
  public/infographics/policywatcher-civic-5w-global-directory-2026-08-18-v3.png
  public/infographics/policywatcher-civic-technical-coverage-2026-08-18-v3.png
  public/infographics/policywatcher-civic-editorial-workflow-2026-08-18.png
  public/infographics/policywatcher-civic-editorial-workflow-2026-08-18.svg
  public/infographics/policywatcher-civic-world-coverage-map-2026-08-18.png
  public/infographics/policywatcher-civic-world-coverage-map-2026-08-18.svg
  public/infographics/policywatcher-civico-associazioni-globali-2026-08-18.png
  scripts/generate-civic-campaign-infographics.ts scripts/generate-sitemap-er.mjs scripts/present-ui-ux-release.mjs
  src/components/HomeKnowledgeSnapshot.tsx src/components/HomeKnowledgeSnapshot.module.css
  design-qa.md docs/dashboard-workflow-and-global-civic-2026-08-06.md docs/global-consumer-association-research-2026-08-07.md
  docs/audit-v3.9.0-beta.41.md docs/audit-v3.9.0-beta.42.md docs/audit-v4.0.0-beta.1.md docs/ux-research-august-2026.md docs/presentation-ui-ux-beta41-2026-08-07.md
  docs/seo-canonical-realignment-2026-08-08.md
  docs/sitemap-er-2026-08-07.md docs/sitemap-er-2026-08-07.mmd docs/sitemap-er-2026-08-07.json
  src/app/api/v1/change-events/route.ts src/lib/publicChangeEvents.ts src/lib/publicChangeEventData.ts
  src/app/developers/event-continuity/page.tsx src/app/developers/event-continuity/EventContinuityClient.tsx
  src/app/developers/event-continuity/event-continuity.module.css src/lib/eventContinuity.ts
  src/app/api/v1/webhook-verification-kit/route.ts src/lib/webhookVerification.ts
  src/app/api/v1/webhook-conformance-suite/route.ts
  src/app/developers/webhook-readiness/page.tsx src/app/developers/webhook-readiness/WebhookReadinessClient.tsx
  src/app/developers/webhook-readiness/webhook-readiness.module.css
  src/app/pulse/page.tsx src/app/pulse/[slug]/page.tsx
  src/app/api/pulse/story-pack/[slug]/route.ts src/app/embed/pulse/[slug]/page.tsx
  src/app/layout.tsx src/app/page.tsx src/app/HomePage.module.css src/proxy.ts src/lib/siteOrigin.ts src/lib/homeSeo.ts
  src/app/api/og/home/route.tsx
  src/app/infographics/layout.tsx src/app/methodology/confidence/layout.tsx src/app/observatory/layout.tsx
  src/app/timeline/layout.tsx src/app/unsubscribe/layout.tsx
  src/app/change/[id]/page.tsx src/app/evidence/[changeId]/page.tsx src/app/share/[id]/page.tsx
  src/app/knowledge/page.tsx src/app/knowledge/companies/[slug]/page.tsx
  src/app/knowledge/companies/[slug]/policies/[id]/page.tsx
  src/app/llms.txt/route.ts src/app/robots.ts src/app/sitemap.ts public/.well-known/security.txt
  src/components/HomeKnowledgeSnapshot.tsx src/lib/publicKnowledge.ts
  docs/integrations.md docs/azure/enterprise-api-v2.md docs/azure/apim-policy.xml
  docs/audit-v3.9.0-beta.21.md docs/audit-v3.9.0-beta.22.md docs/audit-v3.9.0-beta.23.md docs/audit-v3.9.0-beta.24.md docs/audit-v3.9.0-beta.25.md docs/audit-v3.9.0-beta.26.md docs/audit-v3.9.0-beta.27.md docs/audit-v3.9.0-beta.28.md docs/audit-v3.9.0-beta.29.md docs/audit-v3.9.0-beta.30.md docs/audit-v3.9.0-beta.31.md docs/audit-v3.9.0-beta.32.md docs/audit-v3.9.0-beta.33.md docs/audit-v3.9.0-beta.34.md docs/audit-v3.9.0-beta.35.md docs/audit-v3.9.0-beta.36.md docs/audit-v3.9.0-beta.37.md docs/audit-v3.9.0-beta.38.md docs/audit-v3.9.0-beta.39.md docs/audit-v3.9.0-beta.40.md docs/associations-vertical.md docs/crawlable-public-knowledge-layer.md docs/source-reliability.md docs/public-api-v1.md
  integrations/power-platform/policywatcher-v2/apiDefinition.swagger.template.json
  prisma/schema.prisma prisma/migrations/20260721150000_policy_inquiry/migration.sql
  prisma/postgresql/migrations/migration_lock.toml
  prisma/postgresql/migrations/00000000000000_postgresql_baseline/migration.sql
  prisma/migrations/20260729153000_public_change_publication_time/migration.sql
  prisma/migrations/20260730043000_source_reliability/migration.sql
  prisma/migrations/20260730162000_webhook_delivery_pilot/migration.sql
  prisma/migrations/20260801090000_admin_dashboard_telemetry/migration.sql
  prisma/migrations/20260814070000_ai_model_telemetry/migration.sql
  prisma/migrations/20260817090000_source_integrity_control/migration.sql
  prisma/migrations/20260819120000_investor_magic_links/migration.sql
  prisma/migrations/20260820100000_document_evidence_model/migration.sql
  prisma/migrations/20260820130000_scan_run_lifecycle/migration.sql
  prisma/migrations/20260820133000_subscriber_double_opt_in/migration.sql
  scripts/create-staging-database.mjs scripts/hostinger-environment-gate.mjs
  scripts/hostinger-managed-build.mjs
  scripts/hostinger-staging-smoke.mjs scripts/hostinger-promote-release.mjs scripts/reconciliation/diary-navigation.mjs
  docs/hostinger-staging-promotion.md
  src/app/admin/AdminDashboardTelemetryClient.tsx src/app/admin/DashboardMeasurement.tsx
  src/app/admin/LiveStatusCards.tsx src/app/admin/OperationalActionCenter.tsx
  src/app/admin/PublicationReadinessFunnel.tsx src/app/admin/database/DatabaseRecoveryTools.tsx
  src/app/api/admin/dashboard-telemetry/route.ts src/app/api/admin/metrics/route.ts
  src/lib/adminActionCenter.ts src/lib/adminDashboardTelemetry.ts
  src/lib/adminDashboardTelemetryStorage.ts src/lib/adminLiveStatus.ts
  src/lib/adminRolePresentation.ts src/lib/publicationReadiness.ts src/lib/publicationReadinessServer.ts
  src/lib/publicEvidenceIds.ts src/lib/provisionTaxonomy.ts
  src/lib/documentEvidenceSync.ts src/lib/documentEvidenceReconciliation.ts src/lib/documentEvidenceMigration.ts
  scripts/backfill-document-evidence.ts scripts/reconcile-document-evidence.ts scripts/smoke-document-evidence-dual-write.ts scripts/gate-document-evidence-activation.ts
  src/app/api/v1/publication-readiness/route.ts docs/document-evidence-model.md
  docs/document-evidence-backfill-runbook.md docs/audit-v4.0.0-beta.1-wave-1b.md
  docs/audit-v4.0.0-beta.2-assessment-remediation.md docs/audit-v4.0.0-beta.3-ai-discoverability.md docs/client-compatibility-matrix-v4.md
  scripts/seo-public-smoke.mjs docs/seo-visibility-implementation-2026-09-23.md
  src/lib/seo.ts src/lib/policyGuides.ts src/app/guides/page.tsx src/app/guides/'[slug]'/page.tsx
  src/components/PublicBreadcrumbs.tsx src/components/CaptureFreshness.tsx src/components/DocumentLanguage.tsx
  src/app/error.tsx src/app/admin/loading.tsx src/app/RouteStatus.module.css
  src/components/Footer.tsx src/components/Footer.module.css
  src/app/api/cron/check-all/route.ts src/lib/sourceReliability.ts
  src/lib/gemini.ts src/lib/geminiPolicySchema.ts src/app/admin/explainability/page.tsx
  src/lib/aiTelemetry.ts src/lib/aiEvaluation.ts
  src/lib/aiModelRegistry.ts src/lib/releasePulse.ts src/lib/releasePulseValidation.ts
  src/components/ReleaseEvidencePulse.tsx src/components/ReleaseEvidencePulse.module.css
  src/components/pulse/PulseEvidenceVisual.tsx src/components/pulse/PulseIndexClient.tsx src/lib/editorialPulse.ts
  src/app/api/admin/ai-telemetry/route.ts src/app/admin/explainability/AiTelemetryPanel.tsx
  evals/policy-analysis/golden-set.v1.json evals/ai-model-registry.v1.json evals/schemas/ai-model-registry.v1.schema.json
  data/releases/release-evidence-ledger.v1.json scripts/ai-bakeoff.ts scripts/ai-model-promotion-gate.ts scripts/verify-release-evidence-ledger.ts
  scripts/generate-release-evidence-assets.mjs
  src/app/api/v1/release-evidence/route.ts
  public/press-kit/policywatcher-release-evidence-pulse-background-2026-08-15.png
  public/press-kit/policywatcher-release-evidence-pulse-en-2026-08-15.png public/press-kit/policywatcher-release-evidence-pulse-en-2026-08-15.webp
  public/press-kit/policywatcher-release-evidence-pulse-it-2026-08-15.png public/press-kit/policywatcher-release-evidence-pulse-it-2026-08-15.webp
  public/press-kit/policywatcher-v4-foundation-beta-en-2026-08-20.png public/press-kit/policywatcher-v4-foundation-beta-en-2026-08-20.webp
  public/press-kit/policywatcher-v4-beta2-value-infographic-en-2026-08-20.png public/press-kit/policywatcher-v4-beta2-value-infographic-en-2026-08-20.webp
  public/press-kit/policywatcher-fact-sheet-en-2026-08-19.pdf public/press-kit/policywatcher-fact-sheet-en-2026-08-19.txt
  public/press-kit/policywatcher-fact-sheet-it-2026-08-19.pdf public/press-kit/policywatcher-fact-sheet-it-2026-08-19.txt
  public/press-kit/policywatcher-fact-sheet-en-2026-08-20.pdf public/press-kit/policywatcher-fact-sheet-en-2026-08-20.txt
  public/press-kit/policywatcher-fact-sheet-it-2026-08-20.pdf public/press-kit/policywatcher-fact-sheet-it-2026-08-20.txt
  docs/press-release-3.9.0-beta.42-it.md docs/press-release-3.9.0-beta.42-en.md docs/press-brief-3.9.0-beta.42.md
  docs/press-release-4.0.0-beta.1-it.md docs/press-release-4.0.0-beta.1-en.md
  docs/communications/policywatcher-v4-foundation-beta-follow-up-2026-08-20-it.md docs/communications/policywatcher-v4-foundation-beta-follow-up-2026-08-20-en.md
  docs/communications/policywatcher-v4-beta2-assessment-remediation-2026-08-20-it.md docs/communications/policywatcher-v4-beta2-assessment-remediation-2026-08-20-en.md
  docs/media/policywatcher-v4-foundation-beta-2026-08-20/README.md
  docs/media/policywatcher-v4-foundation-beta-2026-08-20/policywatcher-v4-foundation-beta-en-2026-08-20.svg
  docs/media/policywatcher-v4-foundation-beta-2026-08-20/policywatcher-v4-foundation-background-ai-2026-08-20.png
  docs/media/policywatcher-v4-beta2-value-2026-08-20/README.md
  docs/media/policywatcher-v4-beta2-value-2026-08-20/policywatcher-v4-beta2-value-infographic-en-2026-08-20.svg
  docs/media/policywatcher-v4-beta2-value-2026-08-20/policywatcher-v4-beta2-value-background-ai-2026-08-20.png
  docs/releases/policywatcher-3.9.0-beta.42-github-release.md docs/releases/policywatcher-4.0.0-beta.1-github-release.md
  docs/releases/policywatcher-4.0.0-beta.2-github-release.md docs/releases/policywatcher-4.0.0-beta.3-github-release.md
  docs/ai-evaluation-protocol-2026-08-14.md docs/reports/policywatcher-ai-bakeoff-baseline-2026-08-14.md docs/reports/policywatcher-ai-bakeoff-observed-2026-08-14.md docs/reports/policywatcher-security-diff-beta42-2026-08-15.md
  scripts/hostinger-init-db.sh scripts/hostinger-init-db.mjs
  scripts/database-provider.mjs scripts/prisma-active-schema.mjs scripts/prepare-database.sh
  scripts/postgresql-rehearsal-lib.mjs scripts/postgresql-rehearsal.mjs
  scripts/postgresql-rehearsal-target-preflight.mjs scripts/postgresql-rehearsal-worker.mjs
  scripts/hostinger-init-db.py scripts/hostinger-detect-materialized-migrations.mjs
  scripts/hostinger-normalize-sqlite-datetimes.mjs
  scripts/hostinger-postinstall-db.mjs scripts/hostinger-audit-source-inventory.mjs
  scripts/hostinger-repair-public-baselines.mjs src/lib/sourceReliability.ts
  src/app/api/admin/source-reliability/route.ts src/app/admin/source-reliability/page.tsx
  src/app/admin/source-reliability/source-reliability.module.css
  src/app/api/cron/webhook-delivery/route.ts src/app/api/admin/webhook-delivery/route.ts
  src/app/admin/webhook-delivery/page.tsx src/app/admin/webhook-delivery/webhook-delivery.module.css
  src/lib/webhookDelivery.ts src/lib/webhookDeliveryData.ts
  src/app/admin/vps-services/page.tsx src/app/api/admin/vps-services/route.ts
  src/lib/vpsPackageContract.ts src/lib/vpsPackageUpload.ts src/lib/adminMutationBoundary.ts
  src/lib/encryptedBackup.ts src/app/api/live/route.ts src/app/api/subscribers/confirm/route.ts
  src/app/confirm-subscription/layout.tsx src/app/confirm-subscription/page.tsx
)
for entry in "${required_entries[@]}"; do
  if ! printf '%s\n' "${archive_entries}" | grep -Fx "${entry}" >/dev/null; then
    echo "Archive is missing required entry: ${entry}" >&2
    exit 1
  fi
done

unzip -q "${ARCHIVE}" -d "${EXTRACT_DIR}"
if find "${EXTRACT_DIR}" -type l -print -quit | grep -q .; then
  echo "Archive contains a symbolic link." >&2
  exit 1
fi
node -e '
  const fs = require("fs");
  const path = process.argv[1];
  const pkg = require(path + "/package.json");
  const lock = require(path + "/package-lock.json");
  const manifest = require(path + "/release-manifest.json");
  const release = fs.readFileSync(path + "/src/lib/release.ts", "utf8");
  const versionPattern = new RegExp(`POLICYWATCHER_VERSION\\s*=\\s*["\x27]${pkg.version.replaceAll(".", "\\.")}["\x27]`);
  if (pkg.version !== lock.version || pkg.version !== manifest.version || !versionPattern.test(release)) {
    throw new Error("Extracted release metadata is inconsistent");
  }
' "${EXTRACT_DIR}"

(cd "${OUTPUT_DIR}" && shasum -a 256 "${ARCHIVE_NAME}" > "${ARCHIVE_NAME}.sha256")
echo "Hostinger artifact: ${ARCHIVE}"
echo "Checksum: ${CHECKSUM}"
echo "Source revision: ${SOURCE_REVISION}"
echo "Source state: ${SOURCE_STATE}${SOURCE_STATE_DIGEST:+ (${SOURCE_STATE_DIGEST})}"
echo "Entries: $(printf '%s\n' "${archive_entries}" | wc -l | tr -d ' ')"
