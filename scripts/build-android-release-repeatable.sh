#!/usr/bin/env bash
# Build the committed companion from fresh sources at a stable absolute path.
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 || $1 != /* || $2 != /* ]]; then
  echo 'Usage: build-android-release-repeatable.sh ABSOLUTE_WORK_DIRECTORY NEW_ABSOLUTE_EVIDENCE_DIRECTORY [REVISION]' >&2
  exit 2
fi
: "${JAVA_HOME:?Set JAVA_HOME to the JDK 17 home}"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK home}"
signer="$ANDROID_HOME/build-tools/36.0.0/apksigner"
if [[ ! -x "$signer" ]]; then
  echo 'Android SDK Build Tools 36.0.0 are required for APK signature verification.' >&2
  exit 1
fi

repo=$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
revision=$(git -C "$repo" rev-parse --verify --end-of-options "${3:-HEAD}^{commit}")
mkdir -p "$1"
work=$(cd "$1" && pwd -P)
stage="$work/source"
# The evidence directory stays outside the disposable source tree.
evidence_parent=$(cd "$(dirname "$2")" && pwd -P)
evidence="$evidence_parent/$(basename "$2")"
if [[ "$evidence" == "$stage" || "$evidence" == "$stage/"* ]]; then
  echo 'Select an evidence directory outside the temporary source tree.' >&2
  exit 2
fi
# Atomic creation prevents concurrent builds or reuse of stale project outputs.
mkdir -m 700 "$stage"
if ! mkdir -m 700 "$evidence"; then
  rmdir "$stage"
  exit 1
fi
printf '%s\n' "$revision" > "$evidence/source-revision.txt"
(cd "$repo" && shasum -a 256 scripts/build-android-release-repeatable.sh scripts/android-direct-apk.init.gradle > "$evidence/recipe.sha256")
git -C "$repo" archive "$revision" | tar -xf - -C "$stage"
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 NODE_ENV=production TZ=UTC
(
  cd "$stage/mobile/android-companion"
  npm ci --include=dev --ignore-scripts --no-audit --no-fund > "$evidence/dependencies.log" 2>&1
  npm run prebuild:android > "$evidence/prebuild.log" 2>&1
  cd android
  ./gradlew --no-daemon --no-build-cache --max-workers=5 --console=plain \
    --init-script "$repo/scripts/android-direct-apk.init.gradle" \
    :app:assembleRelease :app:collectReleaseDependencies \
    :app:dependencies --configuration releaseRuntimeClasspath > "$evidence/gradle.log" 2>&1
  cp app/build/outputs/apk/release/{app-release.apk,output-metadata.json} "$evidence/"
  cp app/build/outputs/native-debug-symbols/release/native-debug-symbols.zip "$evidence/"
  cp app/build/intermediates/metadata_library_dependencies_report/release/collectReleaseDependencies/dependencies.pb \
    "$evidence/sdk-dependencies.pb"
)
"$signer" verify --verbose --print-certs "$evidence/app-release.apk" > "$evidence/signature.txt"
(cd "$evidence" && shasum -a 256 app-release.apk native-debug-symbols.zip sdk-dependencies.pb > SHA256SUMS)
rm -rf "$stage"
cat "$evidence/SHA256SUMS"
