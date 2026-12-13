# The suite library's App Group and iCloud folder for a DPF plugin's iPad
# build (clap-wrapper's app with its AUv3). JUCE plugins get the same from
# enkerli-juce's EnkerliPlugin.cmake. Include this file, then call
#
#   enkerli_suite_app_group(<impl-library> <app-target> <auv3-target>)
#
# after target_add_auv3_standalone_ios_wrapper, and add
# ${ENKERLI_SUITE_ICLOUD_PLIST} to the app's EXTRA_INFO_PLIST_ENTRIES. It adds
# SuiteLibraryApple.mm and SuiteLibraryCloud.mm to the plugin's code, with the
# ids, puts the group in the entitlements of the app and of the AUv3, and the
# iCloud folder in the app's (docs/LIBRARY_SPEC.md §8). The plugin's glue calls
# enkerliSuiteLibraryUseAppGroup() and enkerliSuiteLibraryUseICloud() before
# each plugin is made.
#
# The group and the container have to be registered for the signing team
# (Apple developer account, Identifiers: App Groups, iCloud Containers).
# -DENKERLI_APP_GROUP= (empty) builds without the group: each app keeps its own
# folder, as before. -DENKERLI_ICLOUD_CONTAINER= builds without iCloud.

set(ENKERLI_APP_GROUP "group.com.enkerli.mtilt" CACHE STRING "App Group the suite's iPad apps share (empty: none)")
set(ENKERLI_ICLOUD_CONTAINER "iCloud.com.enkerli.mtilt" CACHE STRING "iCloud container the suite's iPad apps keep the library in step with (empty: none)")
set(_enkerli_suite_native "${CMAKE_CURRENT_LIST_DIR}")

# The app's Info.plist entries that show the iCloud folder in Files and Finder as "MTILT Suite".
set(ENKERLI_SUITE_ICLOUD_PLIST "")
if(CMAKE_SYSTEM_NAME STREQUAL "iOS" AND ENKERLI_ICLOUD_CONTAINER)
    set(ENKERLI_SUITE_ICLOUD_PLIST "<key>NSUbiquitousContainers</key><dict><key>${ENKERLI_ICLOUD_CONTAINER}</key><dict><key>NSUbiquitousContainerIsDocumentScopePublic</key><true/><key>NSUbiquitousContainerName</key><string>MTILT Suite</string><key>NSUbiquitousContainerSupportedFolderLevels</key><string>Any</string></dict></dict>")
endif()

function(enkerli_suite_app_group impl app auv3)
    # The code is always there (it does nothing off the iPad, or without the ids).
    foreach(src SuiteLibraryApple.mm SuiteLibraryCloud.mm)
        target_sources(${impl} PRIVATE "${_enkerli_suite_native}/${src}")
        set_source_files_properties("${_enkerli_suite_native}/${src}"
            TARGET_DIRECTORY ${impl} PROPERTIES COMPILE_OPTIONS "-fobjc-arc")
    endforeach()
    target_include_directories(${impl} PRIVATE "${_enkerli_suite_native}")
    if(NOT CMAKE_SYSTEM_NAME STREQUAL "iOS")
        return()
    endif()
    if(ENKERLI_APP_GROUP)
        set_property(SOURCE "${_enkerli_suite_native}/SuiteLibraryApple.mm" TARGET_DIRECTORY ${impl}
            APPEND PROPERTY COMPILE_DEFINITIONS "ENKERLI_APP_GROUP=\"${ENKERLI_APP_GROUP}\"")
        set(ENKERLI_SUITE_GROUP_ENTITLEMENTS "<key>com.apple.security.application-groups</key>\n\t<array>\n\t\t<string>${ENKERLI_APP_GROUP}</string>\n\t</array>")
    else()
        set(ENKERLI_SUITE_GROUP_ENTITLEMENTS "")
    endif()
    if(ENKERLI_ICLOUD_CONTAINER)
        set_property(SOURCE "${_enkerli_suite_native}/SuiteLibraryCloud.mm" TARGET_DIRECTORY ${impl}
            APPEND PROPERTY COMPILE_DEFINITIONS "ENKERLI_ICLOUD_CONTAINER=\"${ENKERLI_ICLOUD_CONTAINER}\"")
        set(ENKERLI_SUITE_ICLOUD_ENTITLEMENTS "<key>com.apple.developer.icloud-container-identifiers</key>\n\t<array>\n\t\t<string>${ENKERLI_ICLOUD_CONTAINER}</string>\n\t</array>\n\t<key>com.apple.developer.icloud-services</key>\n\t<array>\n\t\t<string>CloudDocuments</string>\n\t</array>\n\t<key>com.apple.developer.ubiquity-container-identifiers</key>\n\t<array>\n\t\t<string>${ENKERLI_ICLOUD_CONTAINER}</string>\n\t</array>")
    else()
        set(ENKERLI_SUITE_ICLOUD_ENTITLEMENTS "")
    endif()
    # The app: the group and the iCloud folder. The AUv3: the group only (the app mirrors).
    set(_app_ent "${CMAKE_CURRENT_BINARY_DIR}/SuiteApp.entitlements")
    set(_auv3_ent "${CMAKE_CURRENT_BINARY_DIR}/SuiteAUv3.entitlements")
    set(ENKERLI_SUITE_ENTITLEMENTS "${ENKERLI_SUITE_GROUP_ENTITLEMENTS}\n\t${ENKERLI_SUITE_ICLOUD_ENTITLEMENTS}")
    configure_file("${_enkerli_suite_native}/SuiteAppGroup.entitlements.in" "${_app_ent}" @ONLY)
    set(ENKERLI_SUITE_ENTITLEMENTS "${ENKERLI_SUITE_GROUP_ENTITLEMENTS}")
    configure_file("${_enkerli_suite_native}/SuiteAppGroup.entitlements.in" "${_auv3_ent}" @ONLY)
    if(TARGET ${app} AND (ENKERLI_APP_GROUP OR ENKERLI_ICLOUD_CONTAINER))
        set_target_properties(${app} PROPERTIES XCODE_ATTRIBUTE_CODE_SIGN_ENTITLEMENTS "${_app_ent}")
    endif()
    if(TARGET ${auv3} AND ENKERLI_APP_GROUP)
        set_target_properties(${auv3} PROPERTIES XCODE_ATTRIBUTE_CODE_SIGN_ENTITLEMENTS "${_auv3_ent}")
    endif()
endfunction()
