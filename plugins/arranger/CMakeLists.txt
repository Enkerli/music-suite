cmake_minimum_required(VERSION 3.22)
project(Consort VERSION 0.2.0)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED YES)

# Consort (formerly the Arranger): the music-suite Consort page (apps/arranger)
# inside a JUCE MIDI effect, built on enkerli-juce like the suite's other plugins.
# Its identity is the Arranger's, kept on purpose: AU Enke/Arrg and bundle id
# com.enkerli.arranger, so saved sessions load it and an installed Arranger
# (Mac or iPad) is updated in place rather than duplicated.
#
# It lives in the monorepo for now, next to the app it embeds, and is laid
# out to move into a repo of its own (with enkerli-juce as a submodule)
# without changes. So enkerli-juce is looked for, in order:
#   -DENKERLI_JUCE_PATH=…, $ENKERLI_JUCE_PATH, ./enkerli-juce (a submodule,
#   once extracted), a checkout beside music-suite, then a fetch.
set(ENKERLI_JUCE_PATH "" CACHE PATH "Path to an enkerli-juce checkout")
set(_ej_candidates
    "${ENKERLI_JUCE_PATH}"
    "$ENV{ENKERLI_JUCE_PATH}"
    "${CMAKE_CURRENT_SOURCE_DIR}/enkerli-juce"
    "${CMAKE_CURRENT_SOURCE_DIR}/../../../enkerli-juce")
set(ENKERLI_JUCE_DIR "")
foreach(_c IN LISTS _ej_candidates)
    if(_c AND EXISTS "${_c}/cmake/EnkerliPlugin.cmake")
        get_filename_component(ENKERLI_JUCE_DIR "${_c}" ABSOLUTE)
        break()
    endif()
endforeach()
if(NOT ENKERLI_JUCE_DIR)
    message(STATUS "enkerli-juce not found locally — fetching Enkerli/enkerli-juce")
    include(FetchContent)
    FetchContent_Declare(enkerli_juce
        GIT_REPOSITORY https://github.com/Enkerli/enkerli-juce.git
        GIT_TAG main
        GIT_SHALLOW TRUE)
    FetchContent_MakeAvailable(enkerli_juce) # no CMakeLists.txt there: this only checks it out
    set(ENKERLI_JUCE_DIR "${enkerli_juce_SOURCE_DIR}")
endif()
message(STATUS "enkerli-juce: ${ENKERLI_JUCE_DIR}")

include("${ENKERLI_JUCE_DIR}/cmake/EnkerliPlugin.cmake")
enkerli_resolve_juce()

enkerli_add_midi_effect_plugin(Consort
    PRODUCT_NAME "Consort"
    PLUGIN_CODE  Arrg
    BUNDLE_ID    com.enkerli.arranger
    ICON_BIG     "${CMAKE_CURRENT_SOURCE_DIR}/Resources/icon.png"
    ICON_SMALL   "${CMAKE_CURRENT_SOURCE_DIR}/Resources/icon.png"
    VERSION      "${PROJECT_VERSION}"
    DESCRIPTION  "Chords, a melody, then a sax soli, a barbershop quartet, a choir or counterlines: host-synced MIDI, a channel per part, learns your taste"
)

target_sources(Consort PRIVATE Source/Plugin.cpp)
target_include_directories(Consort PRIVATE "${ENKERLI_JUCE_DIR}/src")
if(APPLE)
    # iOS share-sheet save and document-picker open (ObjC++; the headers carry
    # the desktop implementations inline).
    target_sources(Consort PRIVATE
        "${ENKERLI_JUCE_DIR}/src/FileExport.mm"
        "${ENKERLI_JUCE_DIR}/src/FileImport.mm")
endif()

# The web UI: one self-contained HTML file generated from apps/arranger (the
# Consort page; the folder keeps its old name, as does the site URL) by
# WebUI/build.mjs. It is committed, so the plugin builds without node;
# regenerate it after changing the app.
juce_add_binary_data(ConsortWebUI
    HEADER_NAME BinaryDataWebUI.h
    NAMESPACE   BinaryData
    SOURCES     WebUI/index.html)

target_link_libraries(Consort PRIVATE
    ConsortWebUI
    juce::juce_audio_utils
    juce::juce_gui_extra
    PUBLIC
    juce::juce_recommended_config_flags
    juce::juce_recommended_warning_flags)

# Headless checks of the processor (no WebView, no DAW): -DCONSORT_BUILD_TESTS=ON,
# then run ConsortProcessorTests.
option(CONSORT_BUILD_TESTS "Build the headless processor tests" OFF)
if(CONSORT_BUILD_TESTS)
    juce_add_console_app(ConsortProcessorTests PRODUCT_NAME "ConsortProcessorTests")
    target_sources(ConsortProcessorTests PRIVATE Tests/ProcessorTests.cpp)
    target_include_directories(ConsortProcessorTests PRIVATE "${ENKERLI_JUCE_DIR}/src")
    target_compile_definitions(ConsortProcessorTests PRIVATE JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0)
    target_link_libraries(ConsortProcessorTests PRIVATE
        juce::juce_audio_processors
        juce::juce_recommended_config_flags)
endif()
