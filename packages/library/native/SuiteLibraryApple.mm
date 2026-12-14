// See SuiteLibraryApple.h.
#include "SuiteLibraryApple.h"
#include "SuiteLibrary.hpp"

#import <Foundation/Foundation.h>
#include <TargetConditionals.h>

bool enkerliSuiteLibraryUseAppGroup()
{
#if TARGET_OS_IPHONE && defined(ENKERLI_APP_GROUP)
    static const bool inUse = [] {
        @autoreleasepool {
            NSURL* const container = [[NSFileManager defaultManager]
                containerURLForSecurityApplicationGroupIdentifier:[NSString stringWithUTF8String:ENKERLI_APP_GROUP]];
            BOOL isDir = NO;
            if (container == nil || ! [[NSFileManager defaultManager] fileExistsAtPath:container.path isDirectory:&isDir] || ! isDir)
                return false;   // not entitled (an unsigned build): the app's own folder, as before
            namespace lib = enkerli::suitelib;
            const lib::fs::path own = lib::itemsDir();
            lib::setSharedContainer(lib::fs::path(container.fileSystemRepresentation));
            lib::copyNewItemsFrom(own);
            return true;
        }
    }();
    return inUse;
#else
    return false;
#endif
}
