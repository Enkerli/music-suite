# The suite library's App Group for a DPF plugin's iPad build (clap-wrapper's
# app with its AUv3). JUCE plugins get the same from enkerli-juce's
# EnkerliPlugin.cmake. Include this file, then call
#
#   enkerli_suite_app_group(<impl-library> <app-target> <auv3-target>)
#
# after target_add_auv3_standalone_ios_wrapper. It adds SuiteLibraryApple.mm
# to the plugin's code, with the group's id, and puts the group in the
# entitlements of the app and of the AUv3. The plugin's glue calls
# enkerliSuiteLibraryUseAppGroup() before each plugin is made.
#
# The group has to be registered for the signing team (Apple developer
# account, Identifiers, App Groups). -DENKERLI_APP_GROUP= (empty) builds
# without it: each app keeps its own folder, as before.

set(ENKERLI_APP_GROUP "group.com.enkerli.suite" CACHE STRING "App Group the suite's iPad apps share (empty: none)")
set(_enkerli_suite_native "${CMAKE_CURRENT_LIST_DIR}")

function(enkerli_suite_app_group impl app auv3)
    # The code is always there (it does nothing off the iPad, or without a group).
    target_sources(${impl} PRIVATE "${_enkerli_suite_native}/SuiteLibraryApple.mm")
    set_source_files_properties("${_enkerli_suite_native}/SuiteLibraryApple.mm"
        TARGET_DIRECTORY ${impl} PROPERTIES COMPILE_OPTIONS "-fobjc-arc")
    target_include_directories(${impl} PRIVATE "${_enkerli_suite_native}")
    if(NOT CMAKE_SYSTEM_NAME STREQUAL "iOS" OR NOT ENKERLI_APP_GROUP)
        return()
    endif()
    set_property(SOURCE "${_enkerli_suite_native}/SuiteLibraryApple.mm" TARGET_DIRECTORY ${impl}
        APPEND PROPERTY COMPILE_DEFINITIONS "ENKERLI_APP_GROUP=\"${ENKERLI_APP_GROUP}\"")
    set(_ent "${CMAKE_CURRENT_BINARY_DIR}/SuiteAppGroup.entitlements")
    configure_file("${_enkerli_suite_native}/SuiteAppGroup.entitlements.in" "${_ent}" @ONLY)
    foreach(t ${app} ${auv3})
        if(TARGET ${t})
            set_target_properties(${t} PROPERTIES XCODE_ATTRIBUTE_CODE_SIGN_ENTITLEMENTS "${_ent}")
        endif()
    endforeach()
endfunction()
