# GloriArp on Apple platforms: DPF's CLAP (the MIDI and the state, without
# DPF's UI), a window of our own (GloriArpGlue.cpp on enkerli-dpf's glue,
# plugins/GloriArp/GloriArpPageApple.mm), and clap-wrapper for the formats, as Consort's
# apple/CMakeLists.txt does:
#   macOS:  CLAP, VST3, AUv2 (a MIDI processor, aumi), and GloriArp.app
#   iPadOS: the AUv3, in an app that is also a standalone GloriArp (-G Xcode)
#
#   cmake -S apple -B build-mac -DCMAKE_BUILD_TYPE=Release && cmake --build build-mac --config Release
#   cmake -S apple -B build-ios -G Xcode -DCMAKE_SYSTEM_NAME=iOS -DGLORIARP_IOS_TEAM=XXXXXXXXXX
#   cmake --build build-ios --config Release -- -allowProvisioningUpdates
#   (or apple/build.sh, apple/build.sh --ios)
#
# The page is WebUI/index.html (page/, built by WebUI/build.mjs), committed.
# DPF is Consort's (../consort-dpf/dpf, a submodule). clap-wrapper comes from
# a checkout beside music-suite, else is fetched (its `next`), as for Consort.

cmake_minimum_required(VERSION 3.21)

if(CMAKE_SYSTEM_NAME STREQUAL "iOS")
    set(CMAKE_OSX_DEPLOYMENT_TARGET "16.0" CACHE STRING "iPadOS version")
else()
    set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "macOS version")
endif()

project(GloriArp VERSION 0.1.0 LANGUAGES C CXX OBJC OBJCXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

get_filename_component(GLORIARP_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/.." ABSOLUTE)
get_filename_component(SUITE_ROOT "${GLORIARP_ROOT}/../.." ABSOLUTE)
set(CONSORT_ROOT "${SUITE_ROOT}/plugins/consort-dpf")
set(DPF "${CONSORT_ROOT}/dpf")
set(GLORIARP_SRC "${GLORIARP_ROOT}/plugins/GloriArp")

option(GLORIARP_INSTALL "Copy the macOS plug-ins into ~/Library/Audio/Plug-Ins" ON)
set(GLORIARP_IOS_TEAM "" CACHE STRING "Apple team that signs the iPad app")
set(GLORIARP_BUNDLE_ID "com.enkerli.gloriarp")

if(NOT EXISTS "${DPF}/distrho/DistrhoPluginMain.cpp")
    message(FATAL_ERROR "DPF not found at ${DPF}: git submodule update --init --recursive plugins/consort-dpf/dpf")
endif()

# ── enkerli-dpf: the glue, entry, scene and page helpers the DPF plugins share
include("${SUITE_ROOT}/plugins/enkerli-dpf/apple/EnkerliDpf.cmake")

# ── The suite library's App Group (iPadOS): the app and its AUv3 share the
# suite's library folder with the other suite apps (ENKERLI_APP_GROUP).
include("${SUITE_ROOT}/packages/library/native/SuiteAppGroup.cmake")

# ── clap-wrapper ─────────────────────────────────────────────────────────────
set(CLAP_WRAPPER_DOWNLOAD_DEPENDENCIES TRUE CACHE BOOL "")
if(EXISTS "${SUITE_ROOT}/../clap-wrapper/CMakeLists.txt")
    add_subdirectory("${SUITE_ROOT}/../clap-wrapper" clap-wrapper)
else()
    include(FetchContent)
    FetchContent_Declare(clap-wrapper GIT_REPOSITORY https://github.com/free-audio/clap-wrapper GIT_TAG next)
    FetchContent_MakeAvailable(clap-wrapper)
    # GloriArp has no audio ports on the Mac; this lets GloriArp.app open the output
    # device as its clock (see the script). A checkout beside music-suite is left as it is.
    execute_process(COMMAND "${CMAKE_COMMAND}" -DCW_SOURCE=${clap-wrapper_SOURCE_DIR}
        -P "${CMAKE_CURRENT_SOURCE_DIR}/clap-wrapper-note-effect.cmake")
    # GloriArp listens and plays: this keeps GloriArp.app from hearing a port it plays
    # to, unless its page's switch says to (the script, shared with Consort.app).
    execute_process(COMMAND "${CMAKE_COMMAND}" -DCW_SOURCE=${clap-wrapper_SOURCE_DIR}
        -P "${SUITE_ROOT}/plugins/consort-dpf/apple/clap-wrapper-no-feedback.cmake")
endif()

# ── The page, built in ───────────────────────────────────────────────────────
set(GLORIARP_PAGE "${GLORIARP_ROOT}/WebUI/index.html")
if(NOT EXISTS "${GLORIARP_PAGE}")
    message(FATAL_ERROR "GloriArp's page not found at ${GLORIARP_PAGE} (node plugins/gloriarp-dpf/WebUI/build.mjs makes it)")
endif()
enkerli_dpf_embed_page(gloriarp "${GLORIARP_PAGE}" GLORIARP_PAGE_C)   # gloriarp_page_html[]
enkerli_dpf_entry_source(gloriarp GLORIARP_ENTRY)                      # exports clap_entry

# ── The plugin: DPF's CLAP and the window ────────────────────────────────────
add_library(gloriarp-impl STATIC
    "${DPF}/distrho/DistrhoPluginMain.cpp"
    "${GLORIARP_SRC}/GloriArpPlugin.cpp"
    "${GLORIARP_SRC}/GloriArpPageApple.mm"
    GloriArpGlue.cpp
    "${GLORIARP_PAGE_C}")
# Consort's page class (ConsortPageApple.hpp) is included by its path, so no
# folder of Consort's is searched (its DistrhoPluginInfo.h must not be found).
target_include_directories(gloriarp-impl PRIVATE "${GLORIARP_SRC}" "${DPF}/distrho")
# DISTRHO_NAMESPACE: DPF's C++ under a name of GloriArp's own, so nothing of it
# can be taken for Consort's when both are loaded in one host.
target_compile_definitions(gloriarp-impl PRIVATE GLORIARP_APPLE=1 DISTRHO_PLUGIN_TARGET_CLAP=1
    DISTRHO_NAMESPACE=GloriArpDISTRHO)
# DPF's entry, renamed (gloriarp_dpf_clap_entry): GloriArpGlue.cpp wraps it, and
# the entry from enkerli_dpf_entry_source is the one exported.
enkerli_dpf_glue(gloriarp-impl gloriarp "${DPF}")
set_source_files_properties("${GLORIARP_SRC}/GloriArpPageApple.mm" PROPERTIES COMPILE_OPTIONS "-fobjc-arc")
target_link_libraries(gloriarp-impl PUBLIC clap clap-wrapper-extensions
    "-framework Foundation" "-framework WebKit" "-framework UniformTypeIdentifiers")
if(CMAKE_SYSTEM_NAME STREQUAL "iOS")
    target_link_libraries(gloriarp-impl PUBLIC "-framework UIKit")
    set(GLORIARP_FORMATS CLAP AUV3)
    set(GLORIARP_INSTALL OFF)   # the iPad gets the app (gloriarp_ios_host), not a Plug-Ins folder
else()
    target_link_libraries(gloriarp-impl PUBLIC "-framework AppKit")
    set(GLORIARP_FORMATS CLAP VST3 AUV2)
endif()

# ── The Mac app: GloriArp without a DAW ──────────────────────────────────────
# clap-wrapper's standalone (CoreAudio and CoreMIDI) around the same CLAP: a
# window with the page, MIDI in and out picked in its Audio/MIDI settings or its
# own virtual port. It gives no transport, so GloriArp runs its own clock there
# (GloriArpCore's setClock, the page's "Run its own clock"). Its icon
# is Resources/icon.png, made into an .icns here with macOS's own sips and
# iconutil, as for Consort.app.
set(GLORIARP_STANDALONE "")
set(GLORIARP_ICNS "")
if(NOT CMAKE_SYSTEM_NAME STREQUAL "iOS")
    set(GLORIARP_STANDALONE STANDALONE_CONFIGURATIONS standalone "GloriArp" "com.enkerli.gloriarp")
    set(_iconset "${CMAKE_CURRENT_BINARY_DIR}/GloriArp.iconset")
    set(GLORIARP_ICNS "${CMAKE_CURRENT_BINARY_DIR}/GloriArp.icns")
    file(MAKE_DIRECTORY "${_iconset}")
    foreach(_px 16 32 128 256 512)
        math(EXPR _px2 "${_px} * 2")
        execute_process(COMMAND sips -z ${_px} ${_px} "${GLORIARP_ROOT}/Resources/icon.png"
                        --out "${_iconset}/icon_${_px}x${_px}.png" OUTPUT_QUIET ERROR_QUIET)
        execute_process(COMMAND sips -z ${_px2} ${_px2} "${GLORIARP_ROOT}/Resources/icon.png"
                        --out "${_iconset}/icon_${_px}x${_px}@2x.png" OUTPUT_QUIET ERROR_QUIET)
    endforeach()
    execute_process(COMMAND iconutil -c icns "${_iconset}" -o "${GLORIARP_ICNS}" RESULT_VARIABLE _icns_failed)
    if(_icns_failed OR NOT EXISTS "${GLORIARP_ICNS}")
        message(WARNING "GloriArp.icns not made (sips or iconutil failed): the Mac app gets the default icon")
        set(GLORIARP_ICNS "")
    endif()
endif()

make_clapfirst_plugins(
    TARGET_NAME gloriarp
    IMPL_TARGET gloriarp-impl
    OUTPUT_NAME "GloriArp"
    ENTRY_SOURCE "${GLORIARP_ENTRY}"
    BUNDLE_IDENTIFIER "${GLORIARP_BUNDLE_ID}"
    BUNDLE_VERSION ${PROJECT_VERSION}
    COPY_AFTER_BUILD ${GLORIARP_INSTALL}
    PLUGIN_FORMATS ${GLORIARP_FORMATS}
    AUV2_MANUFACTURER_NAME "Enkerli"
    AUV2_MANUFACTURER_CODE "Enke"
    AUV2_SUBTYPE_CODE "GlAr"
    AUV2_INSTRUMENT_TYPE "aumi"
    STANDALONE_MACOS_ICON "${GLORIARP_ICNS}"
    STANDALONE_WINDOW_SIZE "620x460"   # the page's own size (GloriArpGlue.cpp)
    ${GLORIARP_STANDALONE})

# clap-wrapper copies the icon into the app as Resources/Icon.icns but leaves
# CFBundleIconFile empty, so Finder would show a blank app: name the icon, then
# sign the bundle again (ad hoc; the suite installer signs it properly).
if(TARGET gloriarp_standalone AND GLORIARP_ICNS)
    add_custom_command(TARGET gloriarp_standalone POST_BUILD
        COMMAND /usr/libexec/PlistBuddy -c "Set :CFBundleIconFile Icon" "$<TARGET_BUNDLE_DIR:gloriarp_standalone>/Contents/Info.plist"
        COMMAND codesign --force --sign - "$<TARGET_BUNDLE_DIR:gloriarp_standalone>"
        VERBATIM)
endif()

# ── The iPad's app: holds the AUv3, and is a standalone GloriArp ─────────────
# Consort's, with GloriArp's names. The app and its AUv3 each have a sandbox of
# their own, so each keeps its own suite library (packages/library/native/SuiteLibrary.hpp finds
# ~/Library/Application Support/MTILT/Library inside it) until an App Group
# lets them share one.
if(CMAKE_SYSTEM_NAME STREQUAL "iOS")
    add_executable(gloriarp_ios_host)
    # GloriArpSceneDelegate (enkerli-dpf): iPadOS 27 stops apps without a scene at launch.
    target_sources(gloriarp_ios_host PRIVATE "${GLORIARP_ENTRY}")
    enkerli_dpf_ios_scene(gloriarp_ios_host GloriArpSceneDelegate GLORIARP_SCENE_PLIST)
    target_link_libraries(gloriarp_ios_host PRIVATE gloriarp-impl)
    target_add_auv3_standalone_ios_wrapper(
        TARGET gloriarp_ios_host
        AUV3_TARGET gloriarp_auv3
        OUTPUT_NAME "GloriArp"
        BUNDLE_IDENTIFIER "${GLORIARP_BUNDLE_ID}"
        BUNDLE_VERSION ${PROJECT_VERSION}
        AU_TYPE "aumi"
        AU_SUBTYPE "GlAr"
        AU_MANUFACTURER "Enke"
        DEVELOPMENT_TEAM "${GLORIARP_IOS_TEAM}"
        ICON_ASSET_CATALOG "${CMAKE_CURRENT_SOURCE_DIR}/Assets.xcassets"   # Resources/icon.png
        EXTRA_INFO_PLIST_ENTRIES "${GLORIARP_SCENE_PLIST}${ENKERLI_SUITE_ICLOUD_PLIST}")
    # The AUv3 shows GloriArp's icon too (in AUM and other hosts), as the app does.
    target_sources(gloriarp_auv3 PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/Assets.xcassets")
    set_target_properties(gloriarp_auv3 PROPERTIES XCODE_ATTRIBUTE_ASSETCATALOG_COMPILER_APPICON_NAME "AppIcon")
endif()
# The library code is in every build; the App Group only on the iPad.
enkerli_suite_app_group(gloriarp-impl gloriarp_ios_host gloriarp_auv3)
