# Learner on the Mac: DPF's CLAP (the MIDI and the state, without DPF's UI),
# a window of our own (LearnerGlue.cpp, plugins/Learner/LearnerPageApple.mm),
# and clap-wrapper for the formats: CLAP, VST3 and AUv2 (a MIDI processor,
# aumi). Consort's apple/CMakeLists.txt, for the Mac only (the iPad can follow
# the same way, as Consort's does).
#
#   cmake -S apple -B build-mac -DCMAKE_BUILD_TYPE=Release && cmake --build build-mac --config Release
#   (or apple/build.sh)
#
# The page is WebUI/index.html (page/, built by WebUI/build.mjs), committed.
# DPF is Consort's (../consort-dpf/dpf, a submodule). clap-wrapper comes from
# a checkout beside music-suite, else is fetched (its `next`), as for Consort.

cmake_minimum_required(VERSION 3.21)
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "macOS version")
project(Learner VERSION 0.1.0 LANGUAGES C CXX OBJC OBJCXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(CMAKE_SYSTEM_NAME STREQUAL "iOS")
    message(FATAL_ERROR "Learner builds for the Mac only so far (Consort's apple/ shows the iPad's way)")
endif()

get_filename_component(LEARNER_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/.." ABSOLUTE)
get_filename_component(SUITE_ROOT "${LEARNER_ROOT}/../.." ABSOLUTE)
set(CONSORT_ROOT "${SUITE_ROOT}/plugins/consort-dpf")
set(DPF "${CONSORT_ROOT}/dpf")
set(LEARNER_SRC "${LEARNER_ROOT}/plugins/Learner")

option(LEARNER_INSTALL "Copy the plug-ins into ~/Library/Audio/Plug-Ins" ON)
set(LEARNER_BUNDLE_ID "com.enkerli.learner")

if(NOT EXISTS "${DPF}/distrho/DistrhoPluginMain.cpp")
    message(FATAL_ERROR "DPF not found at ${DPF}: git submodule update --init --recursive plugins/consort-dpf/dpf")
endif()

# ── clap-wrapper ─────────────────────────────────────────────────────────────
set(CLAP_WRAPPER_DOWNLOAD_DEPENDENCIES TRUE CACHE BOOL "")
if(EXISTS "${SUITE_ROOT}/../clap-wrapper/CMakeLists.txt")
    add_subdirectory("${SUITE_ROOT}/../clap-wrapper" clap-wrapper)
else()
    include(FetchContent)
    FetchContent_Declare(clap-wrapper GIT_REPOSITORY https://github.com/free-audio/clap-wrapper GIT_TAG next)
    FetchContent_MakeAvailable(clap-wrapper)
endif()

# ── The page, built in ───────────────────────────────────────────────────────
set(LEARNER_PAGE "${LEARNER_ROOT}/WebUI/index.html")
if(NOT EXISTS "${LEARNER_PAGE}")
    message(FATAL_ERROR "Learner's page not found at ${LEARNER_PAGE} (node plugins/learner-dpf/WebUI/build.mjs makes it)")
endif()
add_custom_command(
    OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/learner_page.c"
    COMMAND "${CMAKE_COMMAND}" -DIN=${LEARNER_PAGE} -DOUT=${CMAKE_CURRENT_BINARY_DIR}/learner_page.c
            -P "${CMAKE_CURRENT_SOURCE_DIR}/embed.cmake"
    DEPENDS "${LEARNER_PAGE}" "${CMAKE_CURRENT_SOURCE_DIR}/embed.cmake"
    COMMENT "Building Learner's page in")

# ── The plugin: DPF's CLAP and the window ────────────────────────────────────
add_library(learner-impl STATIC
    "${DPF}/distrho/DistrhoPluginMain.cpp"
    "${LEARNER_SRC}/LearnerPlugin.cpp"
    "${LEARNER_SRC}/LearnerPageApple.mm"
    LearnerGlue.cpp
    "${CMAKE_CURRENT_BINARY_DIR}/learner_page.c")
# Consort's page class (ConsortPageApple.hpp) is included by its path, so no
# folder of Consort's is searched (its DistrhoPluginInfo.h must not be found).
target_include_directories(learner-impl PRIVATE "${LEARNER_SRC}" "${DPF}/distrho")
# DISTRHO_NAMESPACE: DPF's C++ under a name of Learner's own, so nothing of it
# can be taken for Consort's when both are loaded in one host.
target_compile_definitions(learner-impl PRIVATE LEARNER_APPLE=1 DISTRHO_PLUGIN_TARGET_CLAP=1
    DISTRHO_NAMESPACE=LearnerDISTRHO)
# DPF's entry, renamed: LearnerGlue.cpp wraps it, and LearnerEntry.cpp is the one exported.
set_source_files_properties("${DPF}/distrho/DistrhoPluginMain.cpp" PROPERTIES
    COMPILE_DEFINITIONS "clap_entry=learner_dpf_clap_entry")
set_source_files_properties("${LEARNER_SRC}/LearnerPageApple.mm" PROPERTIES COMPILE_OPTIONS "-fobjc-arc")
target_link_libraries(learner-impl PUBLIC clap clap-wrapper-extensions
    "-framework Foundation" "-framework WebKit" "-framework UniformTypeIdentifiers" "-framework AppKit")

make_clapfirst_plugins(
    TARGET_NAME learner
    IMPL_TARGET learner-impl
    OUTPUT_NAME "Learner"
    ENTRY_SOURCE LearnerEntry.cpp
    BUNDLE_IDENTIFIER "${LEARNER_BUNDLE_ID}"
    BUNDLE_VERSION ${PROJECT_VERSION}
    COPY_AFTER_BUILD ${LEARNER_INSTALL}
    PLUGIN_FORMATS CLAP VST3 AUV2
    AUV2_MANUFACTURER_NAME "Enkerli"
    AUV2_MANUFACTURER_CODE "Enke"
    AUV2_SUBTYPE_CODE "Lrnr"
    AUV2_INSTRUMENT_TYPE "aumi")
