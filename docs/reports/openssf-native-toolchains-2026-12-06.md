# Native compiler and linker verification

On 6 December 2026 the review exercised the two native product build systems for the [Silver build standard variables criterion](https://www.bestpractices.dev/en/criteria/1#build_standard_variables). The web, Chromium extension, Office integration, renderer and VPS agent ship interpreted sources or packages. The Android companion builds native modules through Gradle and the Android NDK. The Safari app and extension build with Xcode. The repository also builds a macOS Swift handler test target and a simulator QA helper.

## Android companion

At the previous main revision, an NDK CMake probe accepted additional flags but silently selected its bundled clang and clang++ in place of caller-supplied compiler wrappers. The updated plugin explicitly forwards CC/CXX through the Android toolchain. It preserves ABI, API level and sysroot settings and passes caller flags to compiler and linker invocations.

Toolchain versions were Android NDK 27.1.12297006, CMake 3.22.1, Gradle 9.3.1 and JDK 17. The check used two logging wrappers that forwarded their arguments to the real NDK clang and clang++. They received distinct marker flags. The custom linker option introduced an absolute symbol that could be read from the finished ELF shared object.

| Check | Result |
|---|---|
| Android app with generated Expo project, debug, arm64-v8a | Gradle native build succeeded with 63 actionable tasks. The selected C++ driver compiled the app module and native dependencies. NDK llvm-nm read `0000000000000001 A PW_NATIVE_LINK` from the generated `libappmodules.so`. |
| Separate C and C++ source probe | Both logging drivers received their corresponding marker. Compiling required both markers. The linker symbol was present in the shared object for arm64-v8a, armeabi-v7a, x86 and x86_64. |
| Nested project configuration | The app's React Native build ran CMake's whole-project IPO check. The wrappers also participated in compiler detection and nested configuration. |
| Default configuration | The Gradle plugin installs the compiler override only when the caller provides CC or CXX. The Expo plugin's two existing configuration tests passed. |

To repeat the app check, generate the normal Expo Android project as described in the [companion guide](../../mobile/android-companion/README.md#native-compiler-and-linker-flags). Provide logging wrappers for both installed NDK compilers that record their arguments and invoke the corresponding target-compatible compiler with the same arguments. From the generated Android directory run the following with the wrapper paths filled in.

```sh
export CC=/absolute/path/to/logging-clang
export CXX=/absolute/path/to/logging-clang++
export CFLAGS=-DPW_NATIVE_C=1
export CXXFLAGS=-DPW_NATIVE_CXX=1
export LDFLAGS=-Wl,--defsym,PW_NATIVE_LINK=1
./gradlew ':app:buildCMakeDebug[arm64-v8a]' -PreactNativeArchitectures=arm64-v8a
find app/build -name libappmodules.so -path '*/arm64-v8a/*' -exec llvm-nm -D {} \; | grep -w PW_NATIVE_LINK
```

Check the C++ driver receipt for `--target=aarch64-none-linux-android24`, the NDK sysroot, the supplied C++ flag and the symbol definition on the link invocation. The C probe contained a compile-time error when PW_NATIVE_C was absent. The C++ probe did the same for PW_NATIVE_CXX.

A small stand-alone project can exercise the C driver even when a particular version of the React Native app contains only C++ translation units. With the same exported wrappers and flags, save these three files in an empty directory.

```cmake
# CMakeLists.txt
cmake_minimum_required(VERSION 3.22)
project(native_probe C CXX)
add_library(probe SHARED input.c input.cpp)
include(CheckIPOSupported)
check_ipo_supported(RESULT ipo_available OUTPUT ipo_details)
```

```c
/* input.c */
#ifndef PW_NATIVE_C
#error Missing caller C flag
#endif
int c_probe(void) { return 3; }
```

```cpp
// input.cpp
#ifndef PW_NATIVE_CXX
#error Missing caller C++ flag
#endif
extern "C" int c_probe(void);
extern "C" int probe(void) { return c_probe(); }
```

For each supported ABI, configure from that directory with the SDK's CMake and Ninja. Here PLUGINS points to the checked-out `mobile/android-companion/plugins` directory and ANDROID_NDK to the selected NDK.

```sh
for abi in arm64-v8a armeabi-v7a x86 x86_64; do
  cmake -S . -B "build-$abi" -G Ninja "-DANDROID_NDK=$ANDROID_NDK" \
    "-DANDROID_ABI=$abi" -DANDROID_PLATFORM=android-24 \
    "-DCMAKE_TOOLCHAIN_FILE=$PLUGINS/native-toolchain.cmake" \
    "-DCMAKE_PROJECT_INCLUDE=$PLUGINS/native-flags.cmake" \
    "-DPOLICYWATCHER_CC=$CC" "-DPOLICYWATCHER_CXX=$CXX" \
    "-DPOLICYWATCHER_CFLAGS=$CFLAGS" "-DPOLICYWATCHER_CXXFLAGS=$CXXFLAGS" \
    "-DPOLICYWATCHER_LDFLAGS=$LDFLAGS" &&
    cmake --build "build-$abi" --verbose &&
    llvm-nm -D "build-$abi/libprobe.so" | grep -w PW_NATIVE_LINK || exit 1
done
```

## Safari and Swift tooling

Xcode 27.2 (27B52) built the Release simulator app and archived the unsigned iOS device app. The simulator executable includes x86_64 and arm64. The device executable includes arm64. The app and embedded extension passed the packager's bundle-identity and runtime-file checks. Xcode's integrated Swift driver used the caller's toolchain path and `-D PW_SILVER_DRIVER`. The replacement linker driver logged `-Wl,-dead_strip` on all six link invocations.

The SwiftPM handler's four XCTest cases passed using the requested Swift compiler and flags. The same compiler and flags produced the local OCR executable for the simulator smoke tool. The [Apple guide](../../browser-extension/apple/README.md#compiler-and-linker-overrides) documents the entry points.

To repeat, select a compatible Swift toolchain, place a recording wrapper named `swiftc` alongside its `swift-frontend`, and supply a recording Clang linker driver through `LD`. Run the following in a clean checkout with an unused output path.

```sh
export SWIFT_EXEC=/absolute/path/to/toolchain/swiftc
export LD=/absolute/path/to/logging-apple-clang
export SWIFTFLAGS='-D PW_SILVER_DRIVER'
export LDFLAGS=-Wl,-dead_strip
python3 scripts/package-safari-ios.py --output /absolute/new/output --build all
python3 scripts/apple_native.py test --scratch-path /absolute/new/swift-build
```

The simulator and device logs under the chosen output contain the compiler path, compilation conditions and linker commands. The generated receipt separately records distribution and signing status.
