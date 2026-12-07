# Safari native build comparison, 6 December 2026

Two clean checkouts built the Safari wrapper 0.1.0, build 1, with Xcode 27.2 (27B52) and the iOS 27.2 simulator and device SDKs on one Apple Silicon Mac. The checkout and output paths differed in length. One output path contained spaces. The first process used UTC, and the second used Australia/Brisbane on the following local calendar day. Both ran the normal packager with `--build all`.

| Product compared | SHA-256 observed in both builds |
| --- | --- |
| Safari generated source ZIP | `0a1e511f5071f52720b09e507e4f2fd560c2b872a6a313380aac07737e97a646` |
| Simulator app executable, arm64 and x86_64 | `c09aab54e03570cb4f66825cc9770deebc6024d27c05f7f8c661f542fde22756` |
| Simulator extension executable, arm64 and x86_64 | `5fd4d1f8d305188460486b31effc53249532e9681c262eb04e250a13c72248bd` |
| Device app executable, arm64 | `30bf26b7b32767e51333e5ce59bd8bcc6769309f2a49a11be93efc3a2c0ae539` |
| Device extension executable, arm64 | `3a5858a15be1d9d048664790aa36f59764f8f7466f4afc621dd0a0cd46194755` |

The previous build embedded absolute source, object and Swift module paths in the Mach-O debug symbol table. Changing the length of those paths could also change the UUID calculated by the linker. The packager now sets Xcode’s per-architecture Swift module directory relative to the project. Its two executable targets retain the compiled modules and dSYMs without installing a public Swift library module. Build logs showed Apple clang receiving an existing, relative Swift module path on every default link. Xcode emits dSYMs before its Release install step. Both runs passed `dwarfdump --verify` for the four dSYM bundles. The UUIDs matched their executables on each architecture, and the debug information contained the app and extension Swift classes. The ARM64 simulator slices retained their linker-generated ad hoc signatures. The checks verified those signatures on byte-identical copies of the executables. The device build produced unsigned archives.

**Whole-bundle result.** For both the simulator and device app, 27 of 28 regular files had identical paths, permissions and contents. The compiled asset catalog `Assets.car` differed in each pair. Apple’s asset inspector reported identical catalog metadata in this pair. The inspector’s timestamp can change with the file modification time, so it cannot identify the cause of the byte difference. Six isolated runs of Apple's asset compiler on the same asset input also produced multiple SHA-256 digests, including runs with a fixed source date, UTC and deterministic Swift hashing. Whole-app byte repeatability remains open.

A third clean simulator build set `LD` to an instrumented executable that forwarded its arguments to Apple clang. It completed successfully and recorded exactly four link invocations, one per architecture for the container and one per architecture for the extension.

## Independent asset catalog check, 7 December 2026

A second comparison of the two preserved device apps and the two simulator apps confirmed that only `Assets.car` differed among the 28 regular files in each pair. The generated asset catalog inputs had matching relative paths and file contents.

The device archive’s asset compiler command was replayed three times per setting against those same inputs using Xcode 27.2's `actool` (bundle 25408). Each run used a fresh output directory, UTC, the same source date and deterministic Swift hashing. The primary icon remained `AppIcon`. Every compiled catalog was 3,524,136 bytes. Apple’s inspector returned nine matching rendition records in every run after excluding the file timestamp.

| Additional compiler option | Loose icon PNGs | Distinct catalog SHA-256 values across three runs |
| --- | ---: | ---: |
| `--include-all-app-icons` | 2 | 3 |
| `--standalone-icon-behavior all` | 3 | 3 |
| `--standalone-icon-behavior none` | 0 | 3 |

Apple documents the standalone option as controlling additional icon files alongside the compiled catalog. The installed `actool(1)` manual and `AssetCatalogCompiler.xcspec` expose no deterministic catalog serialization switch. These results leave whole-app byte repeatability unverified on this toolchain. The shipping icon configuration is unchanged. [Apple build settings reference](https://developer.apple.com/documentation/xcode/build-settings-reference)

## Repeating the measurement

Run the following command separately in two clean checkouts. Give each run a fresh output directory and set its time zone. The receipt includes separate hashes for the generated source archive, app executable and extension executable.

```sh
python3 scripts/package-safari-ios.py --output "$OUTPUT" --build all
jq '{sourceRevision, sourceProjectZip, bundleChecks}' "$OUTPUT/receipt.json"
```

The measured packager had SHA-256 `663c8c19d0bceb5f88a7440f806076fe074a9972af09517a1574b56887f398df`. [Packaging script](../../scripts/package-safari-ios.py).

## Asset compiler follow-up, 7 December 2026

The simulator and device `actool` commands from the two build logs were repeated with the original generated catalogs, fresh output directories, UTC and `SOURCE_DATE_EPOCH=1796500000`. The three app icon appearances (default, dark and tinted) all referenced the project's official image.

| Asset compilation option | Runs | Distinct `Assets.car` SHA-256 values |
| --- | ---: | ---: |
| Simulator, `--optimization time` | 3 | 2 |
| Simulator, `--compress-pngs` omitted | 3 | 3 |
| Simulator, `--optimization space`, alternating the two source locations | 12 | 4 |
| Device, `--optimization space`, alternating the two source locations | 12 | 6 |

For one simulator `space` pair, the two 3,186,792-byte catalogs differed at 52 byte positions. The BOMStore stored the `ISAppearanceTintable` and `UIAppearanceDark` records in a different order with corresponding differences in their indices and offsets. `assetutil --info` returned the same complete inventory for the pair. A further control copied one catalog unchanged and adjusted the copy's filesystem modification time. The timestamp shown by `assetutil` followed that filesystem change. The timestamp alone therefore does not identify a difference in the compiled bytes. The two example SHA-256 digests are `336ecb0e711bfd2113b00581bead72fcd6cee2c125ef5bda836c4578e1670938` and `5e8bcc4979e209f676f5c804729d0be464088d637fcacd19bf7d070fed712dd9`.

## Fixed-path and equivalent-source trials

On macOS 27.3 (26C5056a), Xcode 27.2 (27B52) compiled the same source and destination paths repeatedly. Each trial started with an empty product directory. The environment used a fixed locale, UTC, `ZERO_AR_DATE=1` and `SOURCE_DATE_EPOCH=1796500000`. Each row includes six simulator and six device compiles. The two middle columns count distinct SHA-256 values of the complete catalog.

| Configuration | Simulator digests / 6 | Device digests / 6 | Renditions per catalog |
| --- | ---: | ---: | ---: |
| Original catalog, default settings | 4 | 5 | 9 |
| Lightweight asset runtime disabled | 4 | 3 | 9 |
| Lightweight asset runtime enabled | 3 | 4 | 9 |
| Separate, byte-identical PNGs for dark and tinted icons | 6 | 5 | 9 |
| Incremental distill enabled, fresh outputs | 5 | 5 | 9 |
| Universal appearance alone, experimental control | 1 | 1 | 5 |

Across the first five rows, `assetutil --info` identified the standard, dark and tinted icons for both iPhone and iPad. The universal-only control omitted the four explicit dark and tinted renditions. The app retains the original nine renditions. Apple documents automatic and explicitly supplied appearances in its [app icon guide](https://developer.apple.com/documentation/xcode/configuring-your-app-icon).

These 72 compiles found no whole-catalog match that could be reproduced consistently while preserving the explicit appearance inventory. Updating the bitmap index using Apple's `assetutil --update-bitmap` on four temporary copies with different digests also produced four different outputs.
