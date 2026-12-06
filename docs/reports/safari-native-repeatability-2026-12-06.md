# Safari native build comparison, 6 December 2026

Two clean checkouts built the Safari wrapper 0.1.0, build 1, with Xcode 27.2 (27B52) and the iOS 27.2 simulator and device SDKs on one Apple Silicon Mac. The checkout and output paths differed in length. One output path contained spaces. The first process used UTC, and the second used Australia/Brisbane on the following local calendar day. Both ran the normal packager with `--build all`.

| Product compared | SHA-256 observed in both builds |
| --- | --- |
| Safari generated source ZIP | `0a1e511f5071f52720b09e507e4f2fd560c2b872a6a313380aac07737e97a646` |
| Simulator app executable, arm64 and x86_64 | `c09aab54e03570cb4f66825cc9770deebc6024d27c05f7f8c661f542fde22756` |
| Simulator extension executable, arm64 and x86_64 | `5fd4d1f8d305188460486b31effc53249532e9681c262eb04e250a13c72248bd` |
| Device app executable, arm64 | `30bf26b7b32767e51333e5ce59bd8bcc6769309f2a49a11be93efc3a2c0ae539` |
| Device extension executable, arm64 | `3a5858a15be1d9d048664790aa36f59764f8f7466f4afc621dd0a0cd46194755` |

The previous build embedded absolute source, object and Swift module paths in the Mach-O debug symbol table. Changing the length of those paths could also change the UUID calculated by the linker. The build now maps these paths during compilation and linking. Xcode emits dSYMs before its Release install step. Both runs passed `dwarfdump --verify` for the four dSYM bundles. The UUIDs matched their executables on each architecture, and the debug information contained the app and extension Swift classes. The ARM64 simulator slices retained their linker-generated ad hoc signatures. The checks verified those signatures on byte-identical copies of the executables. The device build produced unsigned archives.

**Whole-bundle result.** For both the simulator and device app, 27 of 28 regular files had identical paths, permissions and contents. The compiled asset catalog `Assets.car` differed in each pair. The catalog metadata reported a one-second timestamp difference. Six isolated runs of Apple's asset compiler on the same asset input also produced multiple SHA-256 digests, including runs with a fixed source date, UTC and deterministic Swift hashing. Whole-app byte repeatability remains open.

A third clean simulator build set `LD` to an instrumented executable that forwarded its arguments to Apple clang. It completed successfully and recorded exactly four link invocations, one per architecture for the container and one per architecture for the extension.

## Repeating the measurement

Run the following command separately in two clean checkouts. Give each run a fresh output directory and set its time zone. The receipt includes separate hashes for the generated source archive, app executable and extension executable.

```sh
python3 scripts/package-safari-ios.py --output "$OUTPUT" --build all
jq '{sourceRevision, sourceProjectZip, bundleChecks}' "$OUTPUT/receipt.json"
```

The measured packager had SHA-256 `49386f3e474e1773e782f608266cd183774b874b7ef3202f4c13d5fede50d244`, and the linker helper had SHA-256 `2db738a11144bc4995debfacb99dc6fd251e04b43a5033d1b56da6837c6b7c78`. [Packaging script](../../scripts/package-safari-ios.py) and [Swift linker helper](../../scripts/safari-swift-link.py).
