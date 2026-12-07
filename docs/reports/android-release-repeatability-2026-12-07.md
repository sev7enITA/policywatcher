# Android release build comparison, 7 December 2026

Two independent checkouts, installed and prebuilt at different absolute paths on one Apple Silicon Mac, built the companion `online.policywatcher.companion` 0.1.0, version code 1. Both started with the Android sources and lockfile from [de4693e](https://github.com/sev7enITA/policywatcher/tree/de4693e861f4ca1aea6fe13147c2723aa60334a2). The build used Node 22.22.3, npm 10.9.8, JDK 17.0.17, Gradle 9.3.1, Android SDK 36, Build Tools 36.0.0, NDK 27.1.12297006 and CMake 3.22.1. Every APK contained arm64-v8a, armeabi-v7a, x86 and x86_64. Gradle used the Expo template's development signing certificate. All four APKs passed `apksigner verify` with APK Signature Scheme v2 and certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. These were unpublished release-variant builds.

| Configuration | SHA-256 of first APK | SHA-256 of second APK | Byte-identical entries |
| --- | --- | --- | ---: |
| Baseline | `cd2d7ec7695f6c95ed65b11c19eca9178ba4b82f5430eb8b24a3826763d2e04f` | `66d4f3110b3d070c756982929d6fcca635824f910f893dab7940dc867534dd62` | 1,240 / 1,276 |
| With native path mapping | `2f35a923e80f8e4827a55f218c9355e828a0b22071f03f11cbdff5d60d78323a` | `4cfdccf7d7c8b60b6ea7c41baba22a09402801a8a05d0dbf106e047cc3475324` | 1,272 / 1,276 |

Each baseline executed 531 Gradle tasks. After applying the same native configuration in both trees, 95 tasks ran and 436 were up to date in each. The native graphs used fresh CMake build directories. Each checkout retained only its own previous build outputs. The two APKs in the second pair have the same size (106,680,109 bytes), ZIP entry order, timestamps, file attributes and compression methods. The manifest, resources, all four DEX files and Hermes bytecode match. The Hermes bundle has SHA-256 `ab7c9257bbbe59c93c255d050adf269f7355fd68be23457caff5422ba44fbf9d`.

Before the change, 32 packaged native libraries differed only in their GNU build IDs. Four more, the `libreact_codegen_rnscreens.so` binaries, also differed in code and data sections. Clang now maps both the absolute and canonical checkout paths and the CMake build directory during compilation. As one check on the symbol-bearing outputs, the two unstripped arm64 `libworklets.so` libraries matched at SHA-256 `318f03ff9353cf75a8af73faf794c300b43fd81b0df40cdc9ec3bad7efbb0eed`. The compiler and linker override probe also passed on all four ABIs with distinct C and C++ compile-time markers and a linker-defined symbol.

**Four entries still differ.** Each architecture's `libreanimated.so` differs in the packaged ELF's `.note.gnu.build-id`. Its unstripped arm64 binaries also differ in `.symtab` and `.strtab`, where LLVM assigned different `.llvm.<hash>` suffixes to local symbols. The locked `react-native-reanimated` 4.5.1 compiles with ThinLTO. Inspecting its `cubicBezier.cpp.o` with LLVM revealed the original absolute checkout path in the bitcode `source_filename`, even though the DWARF source references were mapped. The separate native debug-symbol ZIPs have 48 of 52 entries identical. The four differing entries belong to this same library. Both APKs retain their generated build IDs, debug companions and valid signatures. Whole-APK byte repeatability across different checkout paths remains open.

## Repeating the check

In each checkout, from `mobile/android-companion`, use the same compatible JDK, SDK, NDK and locked dependencies. Compare the signed outputs before extracting entries for diagnosis.

```sh
npm ci --include=dev --ignore-scripts --no-audit --no-fund
npm run prebuild:android
cd android
NODE_ENV=production ./gradlew --no-build-cache --max-workers=3 :app:assembleRelease
APK=app/build/outputs/apk/release/app-release.apk
shasum -a 256 "$APK"
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --verbose --print-certs "$APK"
```

Pass both APK paths as arguments to this read-only comparison. The same command works on the two `app/build/outputs/native-debug-symbols/release/native-debug-symbols.zip` files.

```sh
python3 - "$FIRST_APK" "$SECOND_APK" <<'PY'
import sys
from zipfile import ZipFile

with ZipFile(sys.argv[1]) as first, ZipFile(sys.argv[2]) as second:
    left, right = set(first.namelist()), set(second.namelist())
    print('Paths present in only one archive:', sorted(left ^ right))
    different = [name for name in sorted(left & right) if first.read(name) != second.read(name)]
    print('Identical entries:', len(left & right) - len(different), '/', len(left | right))
    for name in different:
        print(name)
PY
```

The tested [CMake hook](../../mobile/android-companion/plugins/native-flags.cmake) had SHA-256 `74f5d1773da2ee15ff5863d34d16e7dde44c027d46b5d98d2da4aecee1c6a9d7`. Its [Gradle integration](../../mobile/android-companion/plugins/native-flags.gradle) had SHA-256 `5770951067812ecbeeceb08ead349a1dfa0c4b65a0900d0ec575327b36d4a06d`.

## Fixed-path native and APK signature checks

Two fresh builds of [59c2b8b](https://github.com/sev7enITA/policywatcher/tree/59c2b8b93d700373a53e2aba94dceebc307457e5) used macOS 27.3 (26C5056a), the toolchain versions above, UTC and `/tmp/policywatcher-android-repro-v1/source` for each extraction. Each build started from a new `git archive` of the full tree, including `shared`, and a fresh npm installation. The Android SDK, Gradle user home and downloaded dependencies were reused. The two independent Gradle invocations ran all 531 tasks with the build cache disabled.

All 1,276 APK entries matched, including the four ThinLTO `libreanimated.so` files. The complete 52-entry debug-symbol ZIP also matched with SHA-256 `efb81dd2caf9aee2e423e0e8e4edb03b25e9718f78f858605217f7494ddca9ca`. Every symbol file's GNU build ID matched its corresponding packaged ELF.

The standard signed APKs had different SHA-256 digests, `8c60db44c167817eb5f34419a3b203c704318f743d9712ac943af7d90200b14e` and `aed453b76d365a684afd975cf89ec6c76fa10528e278a33b21f44b250b1d627c`. Their ZIP bytes before and after the signing block matched. Inside it, the full APK v2 signature (`0x7109871a`) and padding were identical. The only differing field was `0x504b4453`, the 10,382-byte encrypted SDK dependency metadata for Google Play. Both APK signatures verified. Android documents the purpose of that metadata and the separate DSL options for direct APKs and Play bundles. [Android dependency information](https://developer.android.com/build/dependencies#dependency_info)

A third clean build confirmed the same result. Its APK had SHA-256 `56b8e13ff6d1e602fca98af530dc99df5b66ade96ffba2e6d162039ef4ba59ca`. Both ZIP byte ranges outside the signing block, the entire v2 signature, padding and the symbol archive matched the first build. Only the encrypted SDK metadata changed again.

## Direct-distribution APK profile

The [build script](../../scripts/build-android-release-repeatable.sh) accepts a source revision, a stable working directory and a fresh evidence directory. Its [Gradle profile](../../scripts/android-direct-apk.init.gradle) uses the Android Gradle Plugin's documented `includeInApk` setting before assembly. The script archives the unencrypted SDK dependency inventory (`sdk-dependencies.pb`) and captures the readable `releaseRuntimeClasspath` dependency graph, recipe checksums and signing certificate details. A separate Gradle configuration probe observed `includeInApk=true, includeInBundle=true` for a standard build and `includeInApk=false, includeInBundle=true` when the direct profile was explicitly requested. Play bundles continue to use their normal metadata configuration.

Two clean invocations of the direct build script against the same `59c2b8b` source each executed all 531 Gradle tasks. `cmp` confirmed exact agreement of the three files below. Both APKs passed v2 signature verification with the Expo development certificate. Comparing the direct APK with the standard APK from the same commit also confirmed identical contents for all 1,276 ZIP entries and the v2 signature field itself.

| Direct-distribution output | Size (bytes) | SHA-256 from both builds |
| --- | ---: | --- |
| Complete signed APK | 106,671,941 | `152d3ee0af2b6f1515891d0fe97149cf30357618c9ef08928ed2126ed800afc4` |
| Complete native debug-symbol ZIP | 24,212,207 | `efb81dd2caf9aee2e423e0e8e4edb03b25e9718f78f858605217f7494ddca9ca` |
| Android Gradle Plugin SDK dependency inventory | 18,373 | `1bb1d96a46028a734d8ee91a343ca64a3b62101fa7bed4c9525ca6a17d02889d` |

The tested script had SHA-256 `8a55725c2f17a2667e900a748b36c2a695fea906eaeee430973b9f18a4ca7c40`. The Gradle profile had SHA-256 `8e816e5834afe8fccb22376ba285093c2d344df0b30408c927220584b289a5e0`. The comparison covers one host, the fixed build path, four ABIs and the development signer. See the [companion instructions](../../mobile/android-companion/README.md#repeating-a-release-variant-apk-build) to run the pair.
