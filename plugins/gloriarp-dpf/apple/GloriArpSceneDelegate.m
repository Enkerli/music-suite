/*
 * The iPad app's scene: iPadOS 27 stops an app at launch that hasn't adopted
 * the UIScene lifecycle (a trap in UIApplicationEvaluateRuntimeIssueFor-
 * NoSceneLifecycleAdoption), and clap-wrapper's standalone host (0.18) has an
 * app delegate only. Its delegate still makes the window and GloriArp's view in
 * didFinishLaunching; this puts that window in the scene the system gives us.
 * Declared in the app's Info.plist (UIApplicationSceneManifest, CMakeLists.txt).
 * Consort's ConsortSceneDelegate.m, renamed.
 */

#import <UIKit/UIKit.h>

@interface GloriArpSceneDelegate : UIResponder <UIWindowSceneDelegate>
@property (strong, nonatomic) UIWindow* window;
@end

@implementation GloriArpSceneDelegate

- (void)scene:(UIScene*)scene willConnectToSession:(UISceneSession*)session options:(UISceneConnectionOptions*)options
{
    (void)session; (void)options;
    if (! [scene isKindOfClass:[UIWindowScene class]])
        return;
    UIWindowScene* const windowScene = (UIWindowScene*)scene;

    // clap-wrapper's IOSHostAppDelegate keeps its window in `window`.
    id<UIApplicationDelegate> const app = UIApplication.sharedApplication.delegate;
    UIWindow* window = [app respondsToSelector:@selector(window)] ? app.window : nil;
    if (window == nil)
        return;
    window.windowScene = windowScene;
    window.frame = windowScene.coordinateSpace.bounds;
    self.window = window;
    [window makeKeyAndVisible];
}

@end
