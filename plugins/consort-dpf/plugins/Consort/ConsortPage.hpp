/*
 * Consort's page on Linux: DPF's web view, run by the plugin (Twirl's
 * TwirlPage.hpp, twirl-dpf, which proved the route).
 *
 * The plugin starts a page when its window opens and lets it go when it
 * closes, as the JUCE build's editor did; the clip plays on, being the
 * plugin's. The page runs in a window of its own, moved into the UI's window
 * (and back out before that closes). Its messages come straight here, not
 * through the host's UI-to-plugin channel: one string each way
 * (apps/arranger/src/bridge.js, the DPF wire).
 *
 * One thread does everything that touches the web view (create, idle,
 * evaluate, resize, destroy). Moving the window in and out happens on the
 * caller's thread, with its own X connection, so that the UI can be sure the
 * page has left its window before the host destroys it.
 */

#ifndef CONSORT_PAGE_HPP_INCLUDED
#define CONSORT_PAGE_HPP_INCLUDED

#ifdef __APPLE__
// WKWebView, the same class (ConsortPageApple.hpp, .mm).
#include "ConsortPageApple.hpp"
#else

#include "DistrhoUtils.hpp"
#include "extra/String.hpp"

#define DISTRHO_WEB_VIEW_HPP_INCLUDED
#define WEB_VIEW_NAMESPACE DISTRHO_NAMESPACE
#define WEB_VIEW_DISTRHO_NAMESPACE
START_NAMESPACE_DISTRHO
#include "extra/WebViewImpl.hpp"
END_NAMESPACE_DISTRHO

#include <X11/Xlib.h>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

START_NAMESPACE_DISTRHO

class ConsortPage
{
public:
    struct Listener {
        virtual ~Listener() {}
        /** A message from the page ("enkerli {…}"), on the page's thread. */
        virtual void pageMessage(char* msg) = 0;
        /** Every 10 ms on the page's thread, once the page is up. */
        virtual void pageIdle() = 0;
    };

    static constexpr uint kWidth = 980, kHeight = 760;

    ConsortPage(Listener& listener) : fListener(listener) {}

    ~ConsortPage()
    {
        fQuit = true;
        if (fThread.joinable())
            fThread.join();
    }

    /** Start the page (once): the web view gets 5 s to come up. `js` runs before the page's own. */
    void start(const char* const url, const std::string& js = std::string())
    {
        if (fThread.joinable() || std::getenv("DISPLAY") == nullptr)
            return;
        fUrl = url;
        fInitialJS = js;
        fThread = std::thread([this] { run(); });
    }

    bool ready() const noexcept { return fReady.load(); }

    /** Run some JavaScript in the page (any thread; run on the page's). */
    void evaluate(const std::string& js)
    {
        const std::lock_guard<std::mutex> lock(fJSMutex);
        fJS.push_back(js);
    }

    /** Show the page in `window` (the UI's, an X11 Window), at its size. */
    void attach(const uintptr_t window, const uint width, const uint height)
    {
        const std::lock_guard<std::mutex> lock(fXMutex);
        fTarget = window;
        fWidth = width;
        fHeight = height;
        fResize = true;
        if (const ::Window page = fPageWindow.load())
            moveTo(page, window);
    }

    /** Take the page back from the UI's window; done when this returns. */
    void detach()
    {
        const std::lock_guard<std::mutex> lock(fXMutex);
        if (const ::Window page = fPageWindow.load())
            if (fTarget != 0)
                moveTo(page, fHidden);
        fTarget = 0;
    }

    void resize(const uint width, const uint height)
    {
        fWidth = width;
        fHeight = height;
        fResize = true;
    }

    /** Save through a native dialog: zenity's or kdialog's when there is one, else into
        ~/Documents/Consort (the JUCE build used its own FileChooser). Returns at once. */
    void saveFile(const std::string& name, const std::vector<uint8_t>& bytes)
    {
        std::thread([name, bytes] {
            std::string path = ask("zenity --file-selection --save --confirm-overwrite --filename=" + quote(defaultDir() + "/" + name),
                                   "kdialog --getsavefilename " + quote(defaultDir() + "/" + name));
            if (path.empty() && ! hasDialog())
            {
                const std::string dir = defaultDir();
                std::system(("mkdir -p " + quote(dir)).c_str());
                path = dir + "/" + name;
            }
            if (path.empty())
                return;
            if (FILE* const f = std::fopen(path.c_str(), "wb"))
            {
                std::fwrite(bytes.data(), 1, bytes.size(), f);
                std::fclose(f);
            }
        }).detach();
    }

    /** Open through zenity's or kdialog's picker; `done` gets the file (on another thread), not called on cancel. */
    void openFile(const std::string& patterns, std::function<void(const std::string&, const std::vector<uint8_t>&)> done)
    {
        std::thread([patterns, done] {
            std::string filter = patterns;
            for (char& c : filter) if (c == ';' || c == ',') c = ' ';
            const std::string path = ask("zenity --file-selection --file-filter=" + quote(filter),
                                         "kdialog --getopenfilename " + quote(defaultDir()) + " " + quote(filter));
            if (path.empty())
                return;
            std::vector<uint8_t> bytes;
            if (FILE* const f = std::fopen(path.c_str(), "rb"))
            {
                uint8_t buf[65536];
                size_t n;
                while ((n = std::fread(buf, 1, sizeof buf, f)) > 0)
                    bytes.insert(bytes.end(), buf, buf + n);
                std::fclose(f);
            }
            const size_t slash = path.find_last_of('/');
            done(slash == std::string::npos ? path : path.substr(slash + 1), bytes);
        }).detach();
    }

private:
    static std::string quote(const std::string& s)
    {
        std::string q = "'";
        for (char c : s) { if (c == '\'') q += "'\\''"; else q += c; }
        return q + "'";
    }

    static std::string defaultDir()
    {
        const char* const home = std::getenv("HOME");
        return std::string(home != nullptr ? home : "/tmp") + "/Documents/Consort";
    }

    static bool hasDialog()
    {
        return std::system("command -v zenity >/dev/null 2>&1") == 0 || std::system("command -v kdialog >/dev/null 2>&1") == 0;
    }

    /** The first line a dialog prints (its chosen path), or "" (cancelled, or no dialog). */
    static std::string ask(const std::string& zenity, const std::string& kdialog)
    {
        const bool z = std::system("command -v zenity >/dev/null 2>&1") == 0;
        const bool k = ! z && std::system("command -v kdialog >/dev/null 2>&1") == 0;
        if (! z && ! k)
            return std::string();
        FILE* const p = popen(((z ? zenity : kdialog) + " 2>/dev/null").c_str(), "r");
        if (p == nullptr)
            return std::string();
        char line[4096] = {};
        std::string out = std::fgets(line, sizeof line, p) != nullptr ? line : "";
        pclose(p);
        while (! out.empty() && (out.back() == '\n' || out.back() == '\r'))
            out.pop_back();
        return out;
    }

    Listener& fListener;
    String fUrl;
    std::string fInitialJS;      // before the page's own
    std::thread fThread;
    std::atomic<bool> fQuit { false }, fReady { false }, fResize { false };
    std::atomic<uint> fWidth { kWidth }, fHeight { kHeight };

    std::mutex fJSMutex;
    std::vector<std::string> fJS;

    std::mutex fXMutex;               // around moving the page's window
    ::Window fHidden = 0;             // the window it lives in when no UI is open
    std::atomic<::Window> fPageWindow { 0 };
    uintptr_t fTarget = 0;            // the UI's window, while one is open

    /** An environment variable set (or added to) while in scope, then put back. */
    struct EnvFor {
        const char* const name;
        bool had;
        std::string was;

        EnvFor(const char* const n, const char* const value, const bool append) : name(n)
        {
            const char* const old = std::getenv(name);
            had = old != nullptr;
            was = had ? old : "";
            if (append && had && std::strstr(old, value) != nullptr)
                return;
            const std::string now = append && had ? was + " " + value : std::string(value);
            setenv(name, now.c_str(), 1);
        }

        ~EnvFor()
        {
            if (had)
                setenv(name, was.c_str(), 1);
            else
                unsetenv(name);
        }
    };

    static void messageCallback(void* const arg, char* const msg)
    {
        static_cast<ConsortPage*>(arg)->fListener.pageMessage(msg);
    }

    // On the caller's thread, with a connection of its own (Xlib connections
    // aren't shared between threads here).
    void moveTo(const ::Window page, const uintptr_t parent)
    {
        if (::Display* const display = XOpenDisplay(nullptr))
        {
            XReparentWindow(display, page, static_cast<::Window>(parent), 0, 0);
            XMapWindow(display, page);
            XSync(display, False);
            XCloseDisplay(display);
        }
    }

    void run()
    {
        ::Display* const display = XOpenDisplay(nullptr);
        if (display == nullptr)
            return;

        fHidden = XCreateSimpleWindow(display, DefaultRootWindow(display), 0, 0, kWidth, kHeight, 0, 0, 0);
        XSync(display, False);

        // The page's DPF backend (bridge.js), plus a press taking the keyboard
        // (DPF patch 0003).
        WebViewOptions options(messageCallback, this);
        const std::string initialJS = std::string()
            + "window.__ENKERLI__ = { framework: 'dpf', post: function(s){ postMessage(s) } };"
            + "addEventListener('pointerdown', function(){ postMessage('__dpf_focus') }, true);"
            + fInitialJS;
        options.initialJS = initialJS.c_str();

        // The web view's process inherits the environment, set for it alone and
        // put back as soon as it has started (as Twirl's):
        // - the page's previews may sound before a click;
        // - Qt draws the view without GL. With GL (Mesa, DRI3), a view that
        //   isn't on screen waits in its buffer swap for a frame to be shown,
        //   and the page's messages, which go through that thread, stop.
        const EnvFor chromium("QTWEBENGINE_CHROMIUM_FLAGS", "--autoplay-policy=no-user-gesture-required", true);
        const EnvFor gl("QT_XCB_GL_INTEGRATION", "none", false);
        const WebViewHandle webview = webViewCreate(fUrl, fHidden, kWidth, kHeight, 1.0, options);
        if (webview == nullptr)
        {
            d_stderr("consort: the page didn't start");
            XDestroyWindow(display, fHidden);
            XCloseDisplay(display);
            return;
        }

        // The web view's own window, inside the hidden one.
        for (int i = 0; i < 500 && fPageWindow.load() == 0 && ! fQuit; ++i)
        {
            ::Window root = 0, parent = 0, *children = nullptr;
            uint count = 0;
            if (XQueryTree(display, fHidden, &root, &parent, &children, &count) != 0 && count != 0)
            {
                const std::lock_guard<std::mutex> lock(fXMutex);
                fPageWindow = children[count - 1];
                if (fTarget != 0)
                    moveTo(fPageWindow.load(), fTarget); // a UI opened while it was starting
            }
            if (children != nullptr)
                XFree(children);
            if (fPageWindow.load() == 0)
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
        }
        fReady = true;

        while (! fQuit)
        {
            webViewIdle(webview);

            std::vector<std::string> js;
            {
                const std::lock_guard<std::mutex> lock(fJSMutex);
                js.swap(fJS);
            }
            for (const std::string& s : js)
                webViewEvaluateJS(webview, s.c_str());

            if (fResize.exchange(false))
                webViewResize(webview, fWidth, fHeight, 1.0);

            fListener.pageIdle();
            std::this_thread::sleep_for(std::chrono::milliseconds(10));
        }

        fReady = false;
        {
            const std::lock_guard<std::mutex> lock(fXMutex);
            fPageWindow = 0;
        }
        webViewDestroy(webview);
        XDestroyWindow(display, fHidden);
        XCloseDisplay(display);
    }
};

/** The process's resident memory in MB (from /proc), or -1. */
inline double consortMemoryMB()
{
    long pages = 0, resident = 0;
    if (FILE* const f = std::fopen("/proc/self/statm", "r"))
    {
        const int n = std::fscanf(f, "%ld %ld", &pages, &resident);
        std::fclose(f);
        if (n == 2)
            return resident * (double) sysconf(_SC_PAGESIZE) / (1024.0 * 1024.0);
    }
    return -1.0;
}

inline bool consortIsStandaloneApp() { return false; }

END_NAMESPACE_DISTRHO

#endif // __APPLE__

#endif // CONSORT_PAGE_HPP_INCLUDED
