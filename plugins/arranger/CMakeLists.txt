cmake_minimum_required(VERSION 3.22)
project(Arranger VERSION 0.1.0)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED YES)

# The Arranger plugin: the music-suite Arranger page (apps/arranger) inside a
# JUCE MIDI effect, built on enkerli-juce like the suite's other plugins.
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

enkerli_add_midi_effect_plugin(Arranger
    PRODUCT_NAME "Arranger"
    PLUGIN_CODE  Arrg
    VERSION      "${PROJECT_VERSION}"
    DESCRIPTION  "Chords, a melody, then a sax soli, a barbershop quartet, a choir or counterlines: host-synced MIDI, a channel per part, learns your taste"
)

target_sources(Arranger PRIVATE Source/Plugin.cpp)
target_include_directories(Arranger PRIVATE "${ENKERLI_JUCE_DIR}/src")
if(APPLE)
    # iOS share-sheet save and document-picker open (ObjC++; the headers carry
    # the desktop implementations inline).
    target_sources(Arranger PRIVATE
        "${ENKERLI_JUCE_DIR}/src/FileExport.mm"
        "${ENKERLI_JUCE_DIR}/src/FileImport.mm")
endif()

# The web UI: one self-contained HTML file generated from apps/arranger by
# WebUI/build.mjs. It is committed, so the plugin builds without node;
# regenerate it after changing the app.
juce_add_binary_data(ArrangerWebUI
    HEADER_NAME BinaryDataWebUI.h
    NAMESPACE   BinaryData
    SOURCES     WebUI/index.html)

target_link_libraries(Arranger PRIVATE
    ArrangerWebUI
    juce::juce_audio_utils
    juce::juce_gui_extra
    PUBLIC
    juce::juce_recommended_config_flags
    juce::juce_recommended_warning_flags)

# Headless checks of the processor (no WebView, no DAW): -DARRANGER_BUILD_TESTS=ON,
# then run ArrangerProcessorTests.
option(ARRANGER_BUILD_TESTS "Build the headless processor tests" OFF)
if(ARRANGER_BUILD_TESTS)
    juce_add_console_app(ArrangerProcessorTests PRODUCT_NAME "ArrangerProcessorTests")
    target_sources(ArrangerProcessorTests PRIVATE Tests/ProcessorTests.cpp)
    target_include_directories(ArrangerProcessorTests PRIVATE "${ENKERLI_JUCE_DIR}/src")
    target_compile_definitions(ArrangerProcessorTests PRIVATE JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0)
    target_link_libraries(ArrangerProcessorTests PRIVATE
        juce::juce_audio_processors
        juce::juce_recommended_config_flags)
endif()
