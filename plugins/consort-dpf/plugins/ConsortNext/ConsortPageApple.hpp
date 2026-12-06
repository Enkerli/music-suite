/*
 * Consort's page on Apple platforms (macOS, iPadOS): the same class as the
 * Linux one in ConsortPage.hpp, on WKWebView (ConsortPageApple.mm). From
 * Twirl's (twirl-dpf), which proved the route.
 *
 * A page lives while the plugin's window is open: opening the window makes
 * one and adds its view to the host's (an NSView, or a UIView on the iPad);
 * closing takes the view out and lets the page go, as the JUCE build's editor
 * did. The clip plays on regardless: it is the plugin's, not the page's.
 * Everything that touches the web view, the page's messages and the 10 ms
 * idle happen on the main thread.
 *
 * The page is built into the binary (apple/CMakeLists.txt): an iPad
 * extension has no plug-in folder to find it in.
 */

#ifndef CONSORT_PAGE_APPLE_HPP_INCLUDED
#define CONSORT_PAGE_APPLE_HPP_INCLUDED

#include "DistrhoUtils.hpp"

#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <vector>

START_NAMESPACE_DISTRHO

class ConsortPage
{
public:
    struct Listener {
        virtual ~Listener() {}
        /** A message from the page ("enkerli {…}", bridge.js's DPF wire), on the main thread. */
        virtual void pageMessage(char* msg) = 0;
        /** Every 10 ms on the main thread, once the page is up. */
        virtual void pageIdle() = 0;
    };

    static constexpr unsigned kWidth = 980, kHeight = 760;

    explicit ConsortPage(Listener& listener);
    ~ConsortPage();

    /** Start the page (once). The URL is ignored: the page is built in. `js` runs before the page's own. */
    void start(const char* url, const std::string& js = std::string());

    bool ready() const noexcept;

    /** Run some JavaScript in the page (any thread; run on the main one). */
    void evaluate(const std::string& js);

    /** Show the page in `view` (the host's NSView or UIView), at its size. On the main thread. */
    void attach(uintptr_t view, unsigned width, unsigned height);

    /** Take the page back out of the host's view; done when this returns. On the main thread. */
    void detach();

    void resize(unsigned width, unsigned height);

    /** Save through the native dialog (Mac) or the share sheet (iPad). Main thread. */
    void saveFile(const std::string& name, const std::vector<uint8_t>& bytes);

    /** Open through the native panel (Mac) or the document picker (iPad); `done` gets the file, not called on cancel. Main thread. */
    void openFile(const std::string& patterns, std::function<void(const std::string& name, const std::vector<uint8_t>& bytes)> done);

    struct Impl;

private:
    // Shared with every block queued for the main thread: one that runs after the page
    // is gone finds Impl still there, closed, and does nothing (not a freed mutex).
    const std::shared_ptr<Impl> fImpl;
};

/** The process's memory footprint in MB as the OS counts it (iPadOS's extension limit), or -1. */
double consortMemoryMB();

/** True in Consort's own iPad app (no host: its own clock), false in a host. */
bool consortIsStandaloneApp();

END_NAMESPACE_DISTRHO

#endif // CONSORT_PAGE_APPLE_HPP_INCLUDED
