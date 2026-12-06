# Let the NDK select the target ABI, API level, sysroot and runtime first.
include("${ANDROID_NDK}/build/cmake/android.toolchain.cmake")
foreach(language IN ITEMS C CXX)
  if(language STREQUAL "C")
    set(driver "${POLICYWATCHER_CC}")
  else()
    set(driver "${POLICYWATCHER_CXX}")
  endif()
  if(driver)
    # CMake accepts a compiler executable followed by required arguments.
    separate_arguments(driver NATIVE_COMMAND "${driver}")
    set(CMAKE_${language}_COMPILER "${driver}")
  endif()
endforeach()
# Nested compiler probes must see the same NDK and compiler choices.
list(APPEND CMAKE_TRY_COMPILE_PLATFORM_VARIABLES ANDROID_NDK POLICYWATCHER_CC POLICYWATCHER_CXX)
