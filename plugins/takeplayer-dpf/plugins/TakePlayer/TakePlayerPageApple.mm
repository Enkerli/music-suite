/*
 * The Take Player's page on WKWebView (macOS and iPadOS), behind Consort's
 * ConsortPage class (ConsortPageApple.hpp), which TakePlayerPlugin.cpp uses on
 * every platform. Built with ARC.
 *
 * GloriArp's GloriArpPageApple.mm (itself Consort's ConsortPageApple.mm), with what must differ when both plug-ins are
 * loaded in one host renamed: the Objective-C classes (one namespace per
 * process: two classes of one name and the host uses either), the message
 * handler, the built-in page's symbol and the page's origin (each plug-in
 * keeps its own local storage). Apple builds also give DPF its own C++
 * namespace for TakePlayer (apple/CMakeLists.txt). Anything else changed in
 * Consort's file belongs here too.
 */

#include "../../../consort-dpf/plugins/Consort/ConsortPageApple.hpp"

#import <Foundation/Foundation.h>
#import <WebKit/WebKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <TargetConditionals.h>
#if TARGET_OS_IPHONE
#import <UIKit/UIKit.h>
typedef UIView TakePlayerNativeView;
#else
#import <AppKit/AppKit.h>
typedef NSView TakePlayerNativeView;
#endif

#include <mach/mach.h>

#include <atomic>
#include <cstring>
#include <mutex>
#include <vector>

// The page, built in (apple/CMakeLists.txt makes this from WebUI/index.html).
extern "C" const unsigned char takeplayer_page_html[];
extern "C" const unsigned int takeplayer_page_html_len;

namespace {
void onMain(void (^block)(void))
{
    if ([NSThread isMainThread])
        block();
    else
        dispatch_async(dispatch_get_main_queue(), block);
}
void onMainNow(void (^block)(void))
{
    if ([NSThread isMainThread])
        block();
    else
        dispatch_sync(dispatch_get_main_queue(), block);
}

/** "*.musicxml;*.xml;*.mxl" → content types; none (anything) for "*" or nothing known. */
NSArray<UTType*>* typesFor(const std::string& patterns)
{
    NSMutableArray<UTType*>* types = [NSMutableArray new];
    NSString* const all = [NSString stringWithUTF8String:patterns.c_str()];
    for (NSString* p in [all componentsSeparatedByCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@";, "]])
    {
        const NSRange dot = [p rangeOfString:@"." options:NSBackwardsSearch];
        if (dot.location == NSNotFound)
            continue;
        NSString* const ext = [p substringFromIndex:dot.location + 1];
        if (ext.length == 0 || [ext isEqualToString:@"*"])
            continue;
        if (UTType* const t = [UTType typeWithFilenameExtension:ext])
            [types addObject:t];
    }
    return types;
}
}

@interface TakePlayerPageBridge : NSObject <WKScriptMessageHandler>
@property (nonatomic, assign) DISTRHO_NAMESPACE::ConsortPage::Listener* listener;
@end

@implementation TakePlayerPageBridge
- (void)userContentController:(WKUserContentController*)controller didReceiveScriptMessage:(WKScriptMessage*)message
{
    (void)controller;
    if (_listener == nullptr || ! [message.body isKindOfClass:[NSString class]])
        return;
    const char* const utf8 = [(NSString*)message.body UTF8String];
    if (utf8 == nullptr)
        return;
    std::vector<char> msg(utf8, utf8 + std::strlen(utf8) + 1);
    _listener->pageMessage(msg.data());
}
@end

#if TARGET_OS_IPHONE
@interface TakePlayerDocPickerDelegate : NSObject <UIDocumentPickerDelegate>
@property (nonatomic, copy) void (^handler)(NSURL* url);
@end

// The picker doesn't retain its delegate; live ones are parked here until done.
static NSMutableSet<TakePlayerDocPickerDelegate*>* takeplayerLiveDelegates()
{
    static NSMutableSet* set = [NSMutableSet new];
    return set;
}

@implementation TakePlayerDocPickerDelegate
- (void)documentPicker:(UIDocumentPickerViewController*)picker didPickDocumentsAtURLs:(NSArray<NSURL*>*)urls
{
    (void)picker;
    if (self.handler)
        self.handler(urls.firstObject);
    [takeplayerLiveDelegates() removeObject:self];
}
- (void)documentPickerWasCancelled:(UIDocumentPickerViewController*)picker
{
    (void)picker;
    [takeplayerLiveDelegates() removeObject:self];
}
@end

/** The nearest view controller up the responder chain: an AUv3 can't use UIApplication. */
static UIViewController* takeplayerHostController(UIView* view)
{
    for (UIResponder* r = view; r != nil; r = [r nextResponder])
        if ([r isKindOfClass:[UIViewController class]])
            return (UIViewController*)r;
    return nil;
}
#endif

START_NAMESPACE_DISTRHO

struct ConsortPage::Impl {
    Listener& listener;
    WKWebView* web = nil;
    TakePlayerPageBridge* bridge = nil;
    dispatch_source_t idle = nil;
    __weak TakePlayerNativeView* parent = nil;
    unsigned width = kWidth, height = kHeight;
    std::atomic<bool> ready { false }, started { false }, flushQueued { false }, closed { false };
    std::mutex jsMutex;
    std::vector<std::string> js;

    explicit Impl(Listener& l) : listener(l) {}

    void create(const std::string& initialJS)
    {
        if (closed)
            return;
        bridge = [TakePlayerPageBridge new];
        bridge.listener = &listener;

        WKWebViewConfiguration* const config = [WKWebViewConfiguration new];
        // The page's DPF backend (page/main.ts): one string each way.
        const std::string js = std::string()
            + "window.__ENKERLI__ = { framework: 'dpf', post: function(s){ webkit.messageHandlers.takeplayer.postMessage(s) } };"
            + initialJS;
        NSString* const bridgeJS = [NSString stringWithUTF8String:js.c_str()];
        [config.userContentController addScriptMessageHandler:bridge name:@"takeplayer"];
        [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:bridgeJS
                                                                           injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                                                                        forMainFrameOnly:YES]];
        config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;

        web = [[WKWebView alloc] initWithFrame:CGRectMake(0, 0, width, height) configuration:config];
        if (@available(macOS 13.3, iOS 16.4, *))
            web.inspectable = YES; // Safari's Develop menu, for debugging
#if TARGET_OS_IPHONE
        web.scrollView.bounces = NO;
#endif
        NSString* const html = [[NSString alloc] initWithBytes:takeplayer_page_html
                                                        length:takeplayer_page_html_len
                                                      encoding:NSUTF8StringEncoding];
        // One origin for every TakePlayer page, so what the page keeps on the
        // device (nothing yet: the session holds the models) is found again in the next window.
        [web loadHTMLString:html baseURL:[NSURL URLWithString:@"https://takeplayer.plugin/"]];
        ready = true;

        if (TakePlayerNativeView* const p = parent)
            show(p);

        idle = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_main_queue());
        dispatch_source_set_timer(idle, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_MSEC), 10 * NSEC_PER_MSEC, NSEC_PER_MSEC);
        Listener* const l = &listener;
        dispatch_source_set_event_handler(idle, ^{ l->pageIdle(); });
        dispatch_resume(idle);
        flush();
    }

    void show(TakePlayerNativeView* const p)
    {
        if (closed || web == nil)
            return;
        [web removeFromSuperview];
        web.frame = p.bounds;
#if TARGET_OS_IPHONE
        web.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
#else
        web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
#endif
        [p addSubview:web];
    }

    void flush()
    {
        flushQueued = false;
        if (closed || web == nil)
            return;
        std::vector<std::string> todo;
        {
            const std::lock_guard<std::mutex> lock(jsMutex);
            todo.swap(js);
        }
        for (const std::string& s : todo)
            [web evaluateJavaScript:[NSString stringWithUTF8String:s.c_str()] completionHandler:nil];
    }
};

ConsortPage::ConsortPage(Listener& listener) : fImpl(std::make_shared<Impl>(listener)) {}

ConsortPage::~ConsortPage()
{
    const std::shared_ptr<Impl> impl = fImpl;
    impl->closed = true;
    impl->bridge.listener = nullptr;
    onMainNow(^{
        if (impl->idle != nil)
            dispatch_source_cancel(impl->idle);
        [impl->web.configuration.userContentController removeScriptMessageHandlerForName:@"takeplayer"];
        [impl->web stopLoading];
        [impl->web removeFromSuperview];
        impl->web = nil;
        impl->idle = nil;
    });   // Impl itself goes with the last block that holds it
}

void ConsortPage::start(const char*, const std::string& js)
{
    if (fImpl->started.exchange(true))
        return;
    const std::shared_ptr<Impl> impl = fImpl;
    const std::string initialJS = js;
    onMain(^{ impl->create(initialJS); });
}

bool ConsortPage::ready() const noexcept { return fImpl->ready.load(); }

void ConsortPage::evaluate(const std::string& js)
{
    {
        const std::lock_guard<std::mutex> lock(fImpl->jsMutex);
        fImpl->js.push_back(js);
    }
    if (! fImpl->flushQueued.exchange(true))
    {
        const std::shared_ptr<Impl> impl = fImpl;
        dispatch_async(dispatch_get_main_queue(), ^{ impl->flush(); });
    }
}

void ConsortPage::attach(const uintptr_t view, const unsigned width, const unsigned height)
{
    const std::shared_ptr<Impl> impl = fImpl;
    onMainNow(^{
        impl->width = width;
        impl->height = height;
        TakePlayerNativeView* const p = (__bridge TakePlayerNativeView*)reinterpret_cast<void*>(view);
        impl->parent = p;
        impl->show(p);
    });
}

void ConsortPage::detach()
{
    const std::shared_ptr<Impl> impl = fImpl;
    onMainNow(^{
        impl->parent = nil;
        [impl->web removeFromSuperview];
    });
}

void ConsortPage::resize(const unsigned width, const unsigned height)
{
    const std::shared_ptr<Impl> impl = fImpl;
    onMain(^{
        impl->width = width;
        impl->height = height;
        if (impl->web != nil && impl->parent == nil)
            impl->web.frame = CGRectMake(0, 0, width, height);
    });
}

void ConsortPage::saveFile(const std::string& name, const std::vector<uint8_t>& bytes)
{
    NSData* const data = [NSData dataWithBytes:bytes.data() length:bytes.size()];
    NSString* const fileName = [NSString stringWithUTF8String:name.c_str()];
    const std::shared_ptr<Impl> impl = fImpl;
    onMain(^{
#if TARGET_OS_IPHONE
        // Share sheets need a real file URL; the temporary folder is extension-safe.
        NSURL* const url = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:fileName]];
        if (! [data writeToURL:url atomically:YES])
            return;
        UIView* const view = impl->web;
        UIViewController* const host = view != nil ? takeplayerHostController(view) : nil;
        if (host == nil)
            return;
        UIActivityViewController* const sheet = [[UIActivityViewController alloc] initWithActivityItems:@[url] applicationActivities:nil];
        // The iPad presents it as a popover, which needs an anchor or UIKit throws.
        if (UIPopoverPresentationController* const pop = sheet.popoverPresentationController)
        {
            pop.sourceView = view;
            pop.sourceRect = CGRectMake(view.bounds.size.width / 2.0, view.bounds.size.height / 2.0, 1.0, 1.0);
        }
        [host presentViewController:sheet animated:YES completion:nil];
#else
        NSSavePanel* const panel = [NSSavePanel savePanel];
        panel.nameFieldStringValue = fileName;
        panel.canCreateDirectories = YES;
        void (^done)(NSModalResponse) = ^(NSModalResponse r) {
            if (r == NSModalResponseOK && panel.URL != nil)
                [data writeToURL:panel.URL atomically:YES];
        };
        if (NSWindow* const w = impl->web.window)
            [panel beginSheetModalForWindow:w completionHandler:done];
        else
            [panel beginWithCompletionHandler:done];
#endif
    });
}

void ConsortPage::openFile(const std::string& patterns,
                           std::function<void(const std::string&, const std::vector<uint8_t>&)> done)
{
    NSArray<UTType*>* const types = typesFor(patterns);
    const std::shared_ptr<Impl> impl = fImpl;
    auto deliver = [done](NSURL* url) {
        if (url == nil)
            return;
        NSData* const data = [NSData dataWithContentsOfURL:url];
        if (data == nil)
            return;
        const uint8_t* const p = static_cast<const uint8_t*>(data.bytes);
        done(std::string(url.lastPathComponent.UTF8String), std::vector<uint8_t>(p, p + data.length));
    };
    onMain(^{
#if TARGET_OS_IPHONE
        UIView* const view = impl->web;
        UIViewController* const host = view != nil ? takeplayerHostController(view) : nil;
        if (host == nil)
            return;
        // asCopy: a readable local copy, without security-scoped access (which
        // matters inside an app extension).
        UIDocumentPickerViewController* const picker = [[UIDocumentPickerViewController alloc]
            initForOpeningContentTypes:(types.count > 0 ? types : @[ UTTypeData ]) asCopy:YES];
        TakePlayerDocPickerDelegate* const delegate = [TakePlayerDocPickerDelegate new];
        delegate.handler = ^(NSURL* url) { deliver(url); };
        [takeplayerLiveDelegates() addObject:delegate];
        picker.delegate = delegate;
        [host presentViewController:picker animated:YES completion:nil];
#else
        NSOpenPanel* const panel = [NSOpenPanel openPanel];
        panel.canChooseFiles = YES;
        panel.canChooseDirectories = NO;
        panel.allowsMultipleSelection = NO;
        if (types.count > 0)
            panel.allowedContentTypes = types;
        void (^finished)(NSModalResponse) = ^(NSModalResponse r) {
            if (r == NSModalResponseOK)
                deliver(panel.URL);
        };
        if (NSWindow* const w = impl->web.window)
            [panel beginSheetModalForWindow:w completionHandler:finished];
        else
            [panel beginWithCompletionHandler:finished];
#endif
    });
}

END_NAMESPACE_DISTRHO
