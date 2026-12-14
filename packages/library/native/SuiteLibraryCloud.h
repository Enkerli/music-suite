#pragma once
// The suite library's iCloud folder on iPadOS (docs/LIBRARY_SPEC.md §8).
// SuiteLibraryCloud.mm is the code. Every suite shell uses the same pair: the
// DPF plugins from here, the JUCE plugin repos from byte-identical copies in
// Source/ (tools/library-copies.test.mjs checks them).

/**
 * In an iPad app (not its AUv3), finds the suite's iCloud folder, off the
 * main thread, and keeps the library in step with it: now, and each time the
 * app comes back to the front. The container's id comes from
 * ENKERLI_ICLOUD_CONTAINER, defined when SuiteLibraryCloud.mm is compiled; the
 * app must have it in its entitlements. Call it once, after the App Group
 * call. Returns whether it started; in an AUv3, on a Mac (the plugins find the
 * folder themselves there), or without the container, it does nothing.
 */
#if defined(__APPLE__)
bool enkerliSuiteLibraryUseICloud();
#else
inline bool enkerliSuiteLibraryUseICloud() { return false; }
#endif
