# PolicyWatcher Android Companion

An Expo SDK 57 / React Native companion for reading already-published PolicyWatcher evidence on Android, following services, reviewing changes, recording personal choices and preparing support drafts on the device.

## Requirements

- Node.js 22+
- npm 10+
- Android Studio with an Android emulator or a connected device
- A JDK compatible with Gradle (local Android validation used Java 21)

No private credentials are required. The public origin defaults to `https://policywatcher.online`. To point a development build at another endpoint, set `EXPO_PUBLIC_POLICYWATCHER_ORIGIN`. Production-like values must use HTTPS; only `localhost`, `127.0.0.1` and the Android emulator host `10.0.2.2` may use HTTP during development.

## Run

```bash
npm install
npm run android
```

For a native development build:

```bash
npm run prebuild:android
npx expo run:android
```

The generated `android/` directory is intentionally ignored. Regenerate it from `app.json` rather than treating it as source.

## Validate

```bash
npm test
npm run typecheck
npm run lint
npm run export:web
```

The static design-evaluation build is written to `dist/index.html`. It uses browser local storage instead of SQLite KV; Android uses `expo-sqlite/kv-store`.

## Deep links

- Public record: `policywatcher://change/<change-uuid>`
- Collection: `policywatcher://collection?changes=<uuid>,<uuid>`

Inputs fail closed: change identifiers must be canonical UUID v4 values and collections are capped at 12 unique identifiers. Shared web URLs contain identifiers only; local titles and review status never enter the query string.

## Product boundary

This is a polling companion for public publication events. It is not background source monitoring, remote push delivery, an authenticated admin client, or a legal/compliance verdict. When the public feed cannot be reached, the app labels the last good device cache as needing a fresh check; without a cache it shows an unavailable state. It never inserts demonstration records into the operational journey.

## Citizen journey (2026-10-06)

The first tab now opens the citizen journey. Select services from the bounded public
catalog, add an optional country and plan locally, read a change and its official
source, listen to its public summary, record a personal review or reported action,
and prepare a support draft. Saved evidence collections and existing deep links
remain available from Settings.

- `GET /api/v1/citizen-feed` is a separate bounded public feed with source retrieval
  dates and an explicit older-history cursor. No service choices, country, plan,
  pasted notices or user notes are sent in feed requests.
- Preferences migrate from versions 1/2 to version 3 without dropping the 200-item
  watchlist or the existing evidence collection. Newly recorded actions remain
  user statements; the companion cannot verify their effect on a remote account.
- If saved preferences cannot be read, the original bytes are preserved. The
  Choices screen offers an explicit backup export and confirmed full reset; the
  reset explains that it also clears the legacy evidence collection.
- A later public event reopens a choice. Missing, dated or cached evidence leaves
  its current status unknown. Source retrieval dates are distinct from the date
  when the feed was downloaded. API failure never inserts demonstration records.
- Notice matching uses the downloaded metadata only. Input is not stored or sent
  and is cleared on leaving the screen. A match is not authentication of a notice.
- Guide review dates describe editorial review of public official instructions,
  not a test in the user's account. Guides are shared with the website.
- Speech starts only on request and stops when leaving the detail screen.
- Support text is previewed before export. Web downloads a file; Android opens the
  system share sheet for an explicitly requested temporary local `.txt` file.
  Nothing is sent automatically. Account credentials are never requested.
- Android automatic app backup is disabled in `app.json` (`android.allowBackup`),
  consistent with the companion’s lack of preference synchronization.
- There are no push notifications, background monitoring, account connections or
  cross-device synchronization. “Revisit next time” is a local list state.

### Validation

Run `npm ci --ignore-scripts`, `npm run test`, `npm run typecheck`, `npm run lint`,
and `npm run export:web` from this directory. The focused citizen tests cover
legacy migration, retained service names/plans, public-only requests, validation,
page deduplication and withdrawn catalog entries. Core rule tests live alongside
the shared website implementation.

The browser integration fixture exercises the actual Expo web export at a 390px
viewport: service follow, plan persistence, review, later-event reopening, offline
uncertainty, support download and paste privacy. It does not establish native
screen-reader, device speech, Android sharing or app-store delivery behavior.
Native builds require the Android SDK and a compatible JDK. Never infer an
installed release from a successful export or a generated native project.

Local validation on 2026-10-06 passed 18 unit tests, TypeScript, ESLint, Expo web
export, Android Hermes export and Gradle `:app:assembleDebug` (353 tasks). The
resulting APK is a development build and was not installed on a device. Browser
checks also covered 200% text, keyboard focus and recovery from corrupt local
preferences. Native speech, sharing and screen-reader behavior still need device
verification; no store distribution or backend deployment was performed.

## Router and build dependency compatibility

Expo SDK 57 uses query-string 7, which calls its decoder as a CommonJS function. The local adapter in `compat/query-decoder` exposes that function from the upstream MIT-licensed `decode-uri-component` 0.5.1 ES module. Its dependency is an npm alias for the original package. The lockfile records the upstream tarball and integrity digest. The router regression test resolves the actual installed query-string package and round-trips a bilingual link. Remove the adapter when the supported Expo Router version consumes the fixed decoder directly or replaces this parser.

The scoped minimatch overrides apply to TypeScript ESLint and Expo fingerprint generation. Review them when either upstream accepts the fixed major. The client workflow checks lint through the Quality Gate, public-client behavior on Linux and macOS, and the Android bundle.

## Native compiler and linker flags

After Expo prebuild, Gradle forwards CFLAGS, CXXFLAGS and LDFLAGS to the native CMake projects for the app and its Android libraries. Set them in the environment that runs Gradle. Flag values extend the Android NDK defaults. Use options compatible with the selected ABI and NDK. Clear the variables for a normal build. To inspect what the compiler and linker received, inspect the ABI's generated build.ninja and the resulting native library.

Set `CC` and `CXX` to NDK-compatible compiler drivers to override the selected C or C++ compiler. The Gradle plugin passes these choices to each native CMake build, including compiler probes. It retains the NDK target, API level and sysroot. Supply executable paths or compiler commands with shell-quoted arguments. Gradle tracks the selected commands as CMake arguments, so different choices get distinct configure inputs.

For Android `Release` and `RelWithDebInfo`, Clang writes checkout-relative source references under `/policywatcher/mobile/android-companion` and CMake-generated references under `/policywatcher/.build/android-native`. This keeps machine paths out of compiled C/C++ objects. To step through the source with LLDB, use `settings set target.source-map /policywatcher/mobile/android-companion /absolute/path/to/mobile/android-companion`. Custom CMake project hooks take precedence when no caller toolchain flags are set.

With the Android project generated, run the native task from its `android` directory. For example, `./gradlew ':app:buildCMakeDebug[arm64-v8a]' -PreactNativeArchitectures=arm64-v8a` exercises the application and its native dependencies. The [native toolchain receipt](../../docs/reports/openssf-native-toolchains-2026-12-06.md) gives marker values and verification steps.

## Repeating a release-variant APK build

Use the same macOS toolchain, JDK, Android SDK/NDK installation, Gradle user home and absolute working directory for each run. This direct-distribution profile uses the development signing certificate shipped by the Expo template. It exports Android Gradle Plugin’s dependency inventory alongside the APK and records the readable dependency graph in `gradle.log`. For Play submissions, use the standard Gradle configuration with its embedded encrypted dependency metadata. Run them from the repository root with `JAVA_HOME` and `ANDROID_HOME` set. Set `WORK` to a dedicated absolute build path and `EVIDENCE` to an existing absolute directory outside `WORK/source`.

```sh
revision=$(git rev-parse HEAD)
scripts/build-android-release-repeatable.sh "$WORK" "$EVIDENCE/run-a" "$revision"
scripts/build-android-release-repeatable.sh "$WORK" "$EVIDENCE/run-b" "$revision"
cmp "$EVIDENCE/run-a/app-release.apk" "$EVIDENCE/run-b/app-release.apk"
cmp "$EVIDENCE/run-a/native-debug-symbols.zip" "$EVIDENCE/run-b/native-debug-symbols.zip"
cmp "$EVIDENCE/run-a/sdk-dependencies.pb" "$EVIDENCE/run-b/sdk-dependencies.pb"
```

Each invocation extracts the full committed tree, installs locked npm dependencies, runs Expo prebuild and assembles all four ABIs with the Gradle build cache disabled. It saves the APK, native symbols, SHA-256 digests, signing certificate details and logs in the new evidence directory. A successful build removes the extracted tree. If a build fails, inspect the logs and move or remove its `WORK/source` directory before retrying. [Measured toolchain and comparison results](../../docs/reports/android-release-repeatability-2026-12-07.md)
