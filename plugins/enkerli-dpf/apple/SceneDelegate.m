/*
 * enkerli-dpf: the iPad app's scene.
 *
 * iPadOS 27 stops an app at launch that hasn't adopted the UIScene lifecycle
 * (a trap in UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption),
 * and clap-wrapper's standalone host (0.18) has an app delegate only. Its
 * delegate still makes the window and the plugin's view in
 * didFinishLaunching; this puts that window in the scene the system gives us.
 * Found on Twirl; worth offering upstream to clap-wrapper.
 *
 * The class is named per plugin (ENKERLI_DPF_SCENE_DELEGATE, e.g.
 * TwirlSceneDelegate), because Objective-C has one namespace per process and
 * the app's Info.plist names it (UIApplicationSceneManifest).
 * enkerli_dpf_ios_scene() in EnkerliDpf.cmake sets both, from one name.
 */

#import <UIKit/UIKit.h>

#ifndef ENKERLI_DPF_SCENE_DELEGATE
#error "ENKERLI_DPF_SCENE_DELEGATE must name the class (e.g. TwirlSceneDelegate): see EnkerliDpf.cmake"
#endif

@interface ENKERLI_DPF_SCENE_DELEGATE : UIResponder <UIWindowSceneDelegate>
@property (strong, nonatomic) UIWindow* window;
@end

@implementation ENKERLI_DPF_SCENE_DELEGATE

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
