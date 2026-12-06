#!/usr/bin/env bash
# Create traceable Chrome, Edge and Safari-source browser extension packages.

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXTENSION_DIR="${APP_DIR}/browser-extension"
OUTPUT_INPUT="${1:-${APP_DIR}/artifacts/extensions}"
mkdir -p "${OUTPUT_INPUT}"
OUTPUT_DIR="$(cd "${OUTPUT_INPUT}" && pwd)"
VERSION="$(sed -n "s/.*POLICYWATCHER_BROWSER_EXTENSION_VERSION = '\([^']*\)'.*/\1/p" "${APP_DIR}/src/lib/release.ts")"
EXTENSION_VERSION="$(node -p "require('${EXTENSION_DIR}/manifest.json').version")"
EXTENSION_DISPLAY_VERSION="$(node -p "require('${EXTENSION_DIR}/manifest.json').version_name")"
EXPECTED_DISPLAY_VERSION="$(sed -n "s/.*POLICYWATCHER_BROWSER_EXTENSION_DISPLAY_VERSION = '\([^']*\)'.*/\1/p" "${APP_DIR}/src/lib/release.ts")"
SOURCE_REVISION="$(git -C "${APP_DIR}" rev-parse HEAD)"
DATE_STAMP="$(date +%Y-%m-%d)"
STAGING_DIR="$(mktemp -d /tmp/policywatcher-extension-package.XXXXXX)"

cleanup() {
  find "${STAGING_DIR}" -depth -delete 2>/dev/null || true
}
trap cleanup EXIT

if ! git -C "${APP_DIR}" diff --quiet || ! git -C "${APP_DIR}" diff --cached --quiet; then
  echo "Tracked source changes are not committed; refusing to package an untraceable extension." >&2
  exit 1
fi
if [[ -z "${VERSION}" || -z "${EXPECTED_DISPLAY_VERSION}" || "${EXPECTED_DISPLAY_VERSION}" != "${EXTENSION_DISPLAY_VERSION}" ]]; then
  echo "Extension release mismatch: release=${VERSION}, expected display=${EXPECTED_DISPLAY_VERSION}, manifest display=${EXTENSION_DISPLAY_VERSION}." >&2
  exit 1
fi

(cd "${APP_DIR}" && node scripts/validate-browser-extension.mjs)

runtime_sources=(manifest.json popup.html popup.css popup.js service-worker.js _locales icons)
git -C "${APP_DIR}" archive --format=tar "${SOURCE_REVISION}:browser-extension" "${runtime_sources[@]}" |
  tar -xf - -C "${STAGING_DIR}"
cp "${APP_DIR}/LICENSE" "${APP_DIR}/NOTICE" "${STAGING_DIR}/"

if find "${STAGING_DIR}" -type l -print -quit | grep -q .; then
  echo "Extension staging contains a symbolic link." >&2
  exit 1
fi
# Runtime origins are checked by validate-browser-extension.mjs above.
# Do not add a separate www-only grep: the reviewed API uses the canonical apex host.

mkdir -p "${OUTPUT_DIR}"
chrome_name="PolicyWatcher-Browser-Extension-${VERSION}-chrome-${DATE_STAMP}.zip"
edge_name="PolicyWatcher-Browser-Extension-${VERSION}-edge-${DATE_STAMP}.zip"
safari_name="PolicyWatcher-Browser-Extension-${VERSION}-safari-source-${DATE_STAMP}.zip"

# ZIP_STORED keeps the bytes independent of the installed compression library.
canonical_archive="${STAGING_DIR}/runtime.zip"
python3 - "${STAGING_DIR}" "${canonical_archive}" <<'PYZIP'
from pathlib import Path
import sys
import zipfile

root, output = map(Path, sys.argv[1:])
files = sorted(path for path in root.rglob("*") if path.is_file())
with zipfile.ZipFile(output, "x") as archive:
    for path in files:
        entry = zipfile.ZipInfo(path.relative_to(root).as_posix(), (1980, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, path.read_bytes())
PYZIP

for archive_name in "${chrome_name}" "${edge_name}" "${safari_name}"; do
  archive="${OUTPUT_DIR}/${archive_name}"
  if [[ -e "${archive}" || -e "${archive}.sha256" ]]; then
    echo "Extension output already exists: ${archive}" >&2
    exit 1
  fi
  cp "${canonical_archive}" "${archive}"
  entries="$(zipinfo -1 "${archive}")"
  if printf '%s\n' "${entries}" | grep -E '(^/|(^|/)\.\.(/|$)|(^|/)(node_modules|\.git|__tests__|docs)(/|$)|\.(pem|p12|pfx|key)$)' >/dev/null; then
    echo "Extension archive contains a forbidden path: ${archive_name}" >&2
    exit 1
  fi
  (cd "${OUTPUT_DIR}" && shasum -a 256 "${archive_name}" > "${archive_name}.sha256")
done

node -e '
  const fs = require("fs");
  const [target, version, extensionVersion, revision, chrome, edge, safari] = process.argv.slice(1);
  fs.writeFileSync(target, JSON.stringify({
    product: "PolicyWatcher Browser Evidence Companion",
    version,
    extensionVersion,
    channel: "beta.3",
    sourceRevision: revision,
    builtAt: new Date().toISOString(),
    packages: { chrome, edge, safariSource: safari },
    safariSigningIncluded: false,
    databaseIncluded: false
  }, null, 2) + "\n");
' "${OUTPUT_DIR}/PolicyWatcher-Browser-Extension-${VERSION}-release.json" "${VERSION}" "${EXTENSION_VERSION}" "${SOURCE_REVISION}" "${chrome_name}" "${edge_name}" "${safari_name}"

echo "Chrome: ${OUTPUT_DIR}/${chrome_name}"
echo "Edge: ${OUTPUT_DIR}/${edge_name}"
echo "Safari source: ${OUTPUT_DIR}/${safari_name}"
echo "Source revision: ${SOURCE_REVISION}"
