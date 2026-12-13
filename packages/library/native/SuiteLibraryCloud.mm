// See SuiteLibraryCloud.h. Compile with -fobjc-arc.
#include "SuiteLibraryCloud.h"
#include "SuiteLibrary.hpp"

#import <Foundation/Foundation.h>
#include <TargetConditionals.h>

#if TARGET_OS_IPHONE && defined(ENKERLI_ICLOUD_CONTAINER)
namespace
{
dispatch_queue_t cloudQueue()
{
    static dispatch_queue_t queue = dispatch_queue_create("com.enkerli.mtilt.library-icloud", DISPATCH_QUEUE_SERIAL);
    return queue;
}

// Asks iCloud for the items it shows only as placeholders (.name.json.icloud),
// so the next mirror finds them on the iPad.
void fetchPlaceholders(NSURL* items)
{
    NSFileManager* const files = [NSFileManager defaultManager];
    for (NSString* name in [files contentsOfDirectoryAtPath:items.path error:nil])
    {
        if (! [name hasPrefix:@"."] || ! [name hasSuffix:@".icloud"])
            continue;
        NSString* const real = [[name substringFromIndex:1] stringByDeletingPathExtension];
        [files startDownloadingUbiquitousItemAtURL:[items URLByAppendingPathComponent:real] error:nil];
    }
}

// Finds the container (it can take a while: never on the main thread), then mirrors.
void mirror()
{
    dispatch_async(cloudQueue(), ^{
        @autoreleasepool {
            NSFileManager* const files = [NSFileManager defaultManager];
            if (files.ubiquityIdentityToken == nil)
                return;   // iCloud is off, or not signed in: the library stays on the iPad
            NSURL* const container = [files URLForUbiquityContainerIdentifier:@ENKERLI_ICLOUD_CONTAINER];
            if (container == nil)
                return;
            NSURL* const library = [[container URLByAppendingPathComponent:@"Documents"] URLByAppendingPathComponent:@"Library"];
            namespace lib = enkerli::suitelib;
            lib::setMirrorDir(lib::fs::path(library.fileSystemRepresentation));
            fetchPlaceholders([library URLByAppendingPathComponent:@"items"]);
            lib::mirrorNow();
        }
    });
}
} // namespace
#endif

bool enkerliSuiteLibraryUseICloud()
{
#if TARGET_OS_IPHONE && defined(ENKERLI_ICLOUD_CONTAINER)
    static const bool started = [] {
        @autoreleasepool {
            if ([[[NSBundle mainBundle] bundlePath] hasSuffix:@".appex"])
                return false;   // an AUv3: the App Group folder only, the app does the mirroring
            mirror();
            // Again each time the app comes back to the front (the name, so no UIKit is needed here).
            [[NSNotificationCenter defaultCenter] addObserverForName:@"UIApplicationWillEnterForegroundNotification"
                                                              object:nil
                                                               queue:nil
                                                          usingBlock:^(NSNotification*) { mirror(); }];
            return true;
        }
    }();
    return started;
#else
    return false;
#endif
}
