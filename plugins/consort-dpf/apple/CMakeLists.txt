# Consort on Apple platforms: DPF's CLAP (the MIDI and the state, without
# DPF's UI), a window of our own (ConsortGlue.cpp, ConsortPageApple.mm), and
# clap-wrapper for the formats, as Twirl (twirl-dpf) does:
#   macOS:  CLAP, VST3, AUv2 (a MIDI processor, aumi), and Consort.app
#   iPadOS: the AUv3, in an app that is also a standalone Consort (-G Xcode)
#
#   cmake -S apple -B build-mac && cmake --build build-mac --config Release
#   cmake -S apple -B build-ios -G Xcode -DCMAKE_SYSTEM_NAME=iOS -DCONSORT_IOS_TEAM=XXXXXXXXXX
#   cmake --build build-ios --config Release -- -allowProvisioningUpdates
#
# The page is WebUI/index.html (apps/arranger, built by WebUI/build.mjs).
#
# The identity is the JUCE Consort's, which this build replaced (README:
# "Identity"): the name, the bundle id com.enkerli.arranger, the AU codes
# aumi Arrg Enke, JUCE's VST3 class id and its AU state key, so sessions saved
# with the JUCE build open here. The CLAP id is in DistrhoPluginInfo.h.
# clap-wrapper from a checkout beside music-suite, else fetched (its `next`).

cmake_minimum_required(VERSION 3.21)

if(CMAKE_SYSTEM_NAME STREQUAL "iOS")
    set(CMAKE_OSX_DEPLOYMENT_TARGET "16.0" CACHE STRING "iPadOS version")
else()
    set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "macOS version")
endif()

project(Consort VERSION 0.3.0 LANGUAGES C CXX OBJC OBJCXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

get_filename_component(CONSORT_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/.." ABSOLUTE)
get_filename_component(SUITE_ROOT "${CONSORT_ROOT}/../.." ABSOLUTE)
set(DPF "${CONSORT_ROOT}/dpf")
set(CONSORT_SRC "${CONSORT_ROOT}/plugins/Consort")

option(CONSORT_INSTALL "Copy the macOS plug-ins into ~/Library/Audio/Plug-Ins" ON)
set(CONSORT_IOS_TEAM "" CACHE STRING "Apple team that signs the iPad app")
set(CONSORT_BUNDLE_ID "com.enkerli.arranger")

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
    # Consort has no audio ports; this lets Consort.app open the output device as its
    # clock (see the script). A checkout beside music-suite is left as it is.
    execute_process(COMMAND "${CMAKE_COMMAND}" -DCW_SOURCE=${clap-wrapper_SOURCE_DIR}
        -P "${CMAKE_CURRENT_SOURCE_DIR}/clap-wrapper-note-effect.cmake")
    # Consort listens and plays: this keeps Consort.app from hearing a port it plays
    # to, so recording from MIDI in never takes in its own playback (the script, shared
    # with GloriArp.app).
    execute_process(COMMAND "${CMAKE_COMMAND}" -DCW_SOURCE=${clap-wrapper_SOURCE_DIR}
        -P "${CMAKE_CURRENT_SOURCE_DIR}/clap-wrapper-no-feedback.cmake")
endif()

# ── The page, built in ───────────────────────────────────────────────────────
set(CONSORT_PAGE "${CONSORT_ROOT}/WebUI/index.html")
if(NOT EXISTS "${CONSORT_PAGE}")
    message(FATAL_ERROR "Consort's page not found at ${CONSORT_PAGE} (node plugins/consort-dpf/WebUI/build.mjs makes it)")
endif()
enkerli_dpf_embed_page(consort "${CONSORT_PAGE}" CONSORT_PAGE_C)   # consort_page_html[]
enkerli_dpf_entry_source(consort CONSORT_ENTRY)                     # exports clap_entry

# ── The plugin: DPF's CLAP and the window ────────────────────────────────────
add_library(consort-impl STATIC
    "${DPF}/distrho/DistrhoPluginMain.cpp"
    "${CONSORT_SRC}/ConsortPlugin.cpp"
    "${CONSORT_SRC}/ConsortPageApple.mm"
    ConsortGlue.cpp
    ConsortJuceAUv3.mm
    "${CONSORT_PAGE_C}")
target_include_directories(consort-impl PRIVATE "${CONSORT_SRC}" "${DPF}/distrho")
target_compile_definitions(consort-impl PRIVATE CONSORT_APPLE=1 DISTRHO_PLUGIN_TARGET_CLAP=1)
# DPF's entry, renamed (consort_dpf_clap_entry): ConsortGlue.cpp wraps it, and
# the entry from enkerli_dpf_entry_source is the one exported.
enkerli_dpf_glue(consort-impl consort "${DPF}")
set_source_files_properties(ConsortJuceAUv3.mm PROPERTIES COMPILE_OPTIONS "-fobjc-arc")
set_source_files_properties("${CONSORT_SRC}/ConsortPageApple.mm" PROPERTIES COMPILE_OPTIONS "-fobjc-arc"
    COMPILE_DEFINITIONS "CONSORT_APP_BUNDLE_ID=\"${CONSORT_BUNDLE_ID}\"")   # the iPad app's (below)
target_link_libraries(consort-impl PUBLIC clap clap-wrapper-extensions
    "-framework Foundation" "-framework WebKit" "-framework UniformTypeIdentifiers")
if(CMAKE_SYSTEM_NAME STREQUAL "iOS")
    target_link_libraries(consort-impl PUBLIC "-framework UIKit")
    set(CONSORT_FORMATS CLAP AUV3)
    set(CONSORT_INSTALL OFF)   # the iPad gets the app (consort_ios_host), not a Plug-Ins folder
else()
    target_link_libraries(consort-impl PUBLIC "-framework AppKit")
    set(CONSORT_FORMATS CLAP VST3 AUV2)
endif()

# ── The Mac app: Consort without a DAW ───────────────────────────────────────
# clap-wrapper's standalone (CoreAudio and CoreMIDI) around the same CLAP: a
# window with the page, MIDI in and out picked in its Audio/MIDI settings, and
# Consort's own clock (consortFreeRun) in place of a host's transport. Its icon
# is Resources/icon.png, made into an .icns here with macOS's own sips and
# iconutil. The iPad's app is further down.
set(CONSORT_STANDALONE "")
set(CONSORT_ICNS "")
if(NOT CMAKE_SYSTEM_NAME STREQUAL "iOS")
    set(CONSORT_STANDALONE STANDALONE_CONFIGURATIONS standalone "Consort" "com.enkerli.arranger")
    set(_iconset "${CMAKE_CURRENT_BINARY_DIR}/Consort.iconset")
    set(CONSORT_ICNS "${CMAKE_CURRENT_BINARY_DIR}/Consort.icns")
    file(MAKE_DIRECTORY "${_iconset}")
    foreach(_px 16 32 128 256 512)
        math(EXPR _px2 "${_px} * 2")
        execute_process(COMMAND sips -z ${_px} ${_px} "${CONSORT_ROOT}/Resources/icon.png"
                        --out "${_iconset}/icon_${_px}x${_px}.png" OUTPUT_QUIET ERROR_QUIET)
        execute_process(COMMAND sips -z ${_px2} ${_px2} "${CONSORT_ROOT}/Resources/icon.png"
                        --out "${_iconset}/icon_${_px}x${_px}@2x.png" OUTPUT_QUIET ERROR_QUIET)
    endforeach()
    execute_process(COMMAND iconutil -c icns "${_iconset}" -o "${CONSORT_ICNS}" RESULT_VARIABLE _icns_failed)
    if(_icns_failed OR NOT EXISTS "${CONSORT_ICNS}")
        message(WARNING "Consort.icns not made (sips or iconutil failed): the Mac app gets the default icon")
        set(CONSORT_ICNS "")
    endif()
endif()

make_clapfirst_plugins(
    TARGET_NAME consort
    IMPL_TARGET consort-impl
    OUTPUT_NAME "Consort"
    ENTRY_SOURCE "${CONSORT_ENTRY}"
    BUNDLE_IDENTIFIER "${CONSORT_BUNDLE_ID}"
    BUNDLE_VERSION ${PROJECT_VERSION}
    COPY_AFTER_BUILD ${CONSORT_INSTALL}
    PLUGIN_FORMATS ${CONSORT_FORMATS}
    AUV2_MANUFACTURER_NAME "Enkerli"
    AUV2_MANUFACTURER_CODE "Enke"
    AUV2_SUBTYPE_CODE "Arrg"
    AUV2_INSTRUMENT_TYPE "aumi"
    STANDALONE_MACOS_ICON "${CONSORT_ICNS}"
    STANDALONE_WINDOW_SIZE "980x760"   # the page's own size (ConsortPageApple.hpp)
    ${CONSORT_STANDALONE})

# clap-wrapper copies the icon into the app as Resources/Icon.icns but leaves
# CFBundleIconFile empty, so Finder would show a blank app: name the icon, then
# sign the bundle again (ad hoc; the suite installer signs it properly).
if(TARGET consort_standalone AND CONSORT_ICNS)
    add_custom_command(TARGET consort_standalone POST_BUILD
        COMMAND /usr/libexec/PlistBuddy -c "Set :CFBundleIconFile Icon" "$<TARGET_BUNDLE_DIR:consort_standalone>/Contents/Info.plist"
        COMMAND codesign --force --sign - "$<TARGET_BUNDLE_DIR:consort_standalone>"
        VERBATIM)
endif()

# Sessions the JUCE build saved. The AU keeps its state where JUCE did, under
# "jucePluginState" (clap-wrapper's JUCE format), and reads it from there. The
# VST3 has JUCE's class id for Enke/Arrg (its moduleinfo.json said
# ABCDEF019182FAEB456E6B6541727267). What either hands over is the JUCE
# session, which ConsortGlue.cpp gives DPF as its own stream.
# (The iPad's AUv3 reads "jucePluginState" too: ConsortJuceAUv3.mm.)
if(NOT CMAKE_SYSTEM_NAME STREQUAL "iOS")
    target_compile_definitions(consort_auv2 PRIVATE DICTIONARY_STREAM_FORMAT_JUCE=1)
    target_compile_options(consort_vst3-clap-wrapper-vst3-lib PRIVATE
        -DCLAP_VST3_TUID_STRING="ABCDEF019182FAEB456E6B6541727267")
endif()

# ── The iPad's app: holds the AUv3, and is a standalone Consort ──────────────
if(CMAKE_SYSTEM_NAME STREQUAL "iOS")
    add_executable(consort_ios_host)
    # ConsortSceneDelegate (enkerli-dpf): iPadOS 27 stops apps without a scene at launch.
    target_sources(consort_ios_host PRIVATE "${CONSORT_ENTRY}")
    enkerli_dpf_ios_scene(consort_ios_host ConsortSceneDelegate CONSORT_SCENE_PLIST)
    target_link_libraries(consort_ios_host PRIVATE consort-impl)
    target_add_auv3_standalone_ios_wrapper(
        TARGET consort_ios_host
        AUV3_TARGET consort_auv3
        OUTPUT_NAME "Consort"
        BUNDLE_IDENTIFIER "${CONSORT_BUNDLE_ID}"
        BUNDLE_VERSION ${PROJECT_VERSION}
        AU_TYPE "aumi"
        AU_SUBTYPE "Arrg"
        AU_MANUFACTURER "Enke"
        DEVELOPMENT_TEAM "${CONSORT_IOS_TEAM}"
        ICON_ASSET_CATALOG "${CMAKE_CURRENT_SOURCE_DIR}/Assets.xcassets"   # Resources/icon.png
        EXTRA_INFO_PLIST_ENTRIES "${CONSORT_SCENE_PLIST}${ENKERLI_SUITE_ICLOUD_PLIST}")
    # The AUv3 shows Consort's icon too (in AUM and other hosts), as the app does.
    target_sources(consort_auv3 PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/Assets.xcassets")
    set_target_properties(consort_auv3 PROPERTIES XCODE_ATTRIBUTE_ASSETCATALOG_COMPILER_APPICON_NAME "AppIcon")
endif()
# The library code is in every build; the App Group only on the iPad.
enkerli_suite_app_group(consort-impl consort_ios_host consort_auv3)
