#pragma once
// The suite library's App Group on iPadOS, for shells without JUCE (the DPF
// plugins through clap-wrapper). SuiteLibraryApple.mm is the code; a JUCE
// plugin uses enkerli::suitejuce::useAppGroup() (SuiteLibraryJuce.h) instead.

/**
 * On iPadOS, keeps the library in the suite's App Group folder, the one place
 * every suite app and AUv3 can all reach, and copies in the items this app
 * kept in its own folder before (none replaced). The group's id comes from
 * ENKERLI_APP_GROUP, defined when SuiteLibraryApple.mm is compiled; the app
 * and its AUv3 must have it in their entitlements. Call it when the plugin is
 * made, before the library is used. Returns whether the shared folder is in
 * use; on macOS, or without the group, it does nothing and returns false.
 */
#if defined(__APPLE__)
bool enkerliSuiteLibraryUseAppGroup();
#else
// Off Apple (the glue checks run the Mac code path on Linux): nothing to do.
inline bool enkerliSuiteLibraryUseAppGroup() { return false; }
#endif
