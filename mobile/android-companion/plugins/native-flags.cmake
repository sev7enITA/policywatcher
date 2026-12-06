# A nested project inherits its enclosing directory's flag values.
get_property(pw_flags_applied DIRECTORY PROPERTY PW_NATIVE_FLAGS_APPLIED)
if(NOT pw_flags_applied)
  string(APPEND CMAKE_C_FLAGS " ${POLICYWATCHER_CFLAGS}")
  string(APPEND CMAKE_CXX_FLAGS " ${POLICYWATCHER_CXXFLAGS}")
  foreach(kind IN ITEMS EXE MODULE SHARED)
    string(APPEND CMAKE_${kind}_LINKER_FLAGS " ${POLICYWATCHER_LDFLAGS}")
  endforeach()
  define_property(DIRECTORY PROPERTY PW_NATIVE_FLAGS_APPLIED INHERITED
    BRIEF_DOCS "Caller flags were applied" FULL_DOCS "Inherited by nested CMake projects")
  set_property(DIRECTORY PROPERTY PW_NATIVE_FLAGS_APPLIED TRUE)
endif()
