/*
 * The iPad's AUv3 reads sessions the JUCE Consort saved.
 *
 * Hosts (AUM, Loopy Pro, …) keep an AUv3's state as its fullState dictionary.
 * JUCE's AUv3 put the session under "jucePluginState"; clap-wrapper's AUv3
 * (ClapAUv3AudioUnit) reads only its own key, "clapState". So its
 * setFullState: is wrapped once: a dictionary with JUCE's key and not
 * clap-wrapper's gets the JUCE data under "clapState" too, and goes on as
 * before. The data is the JUCE session, which ConsortGlue.cpp gives DPF as its
 * own stream. Saving is unchanged ("clapState").
 *
 * Called from ConsortGlue.cpp as each plugin is made, which is before any
 * host can set its state. Elsewhere (macOS, the iPad's standalone app) there
 * is no ClapAUv3AudioUnit and this does nothing.
 */

#import <Foundation/Foundation.h>
#import <objc/runtime.h>

namespace {
IMP gSetFullState = nullptr;

void consortSetFullState(id self, SEL cmd, NSDictionary<NSString*, id>* state)
{
    if ([state isKindOfClass:[NSDictionary class]] && state[@"clapState"] == nil)
    {
        id const juce = state[@"jucePluginState"];
        if ([juce isKindOfClass:[NSData class]])
        {
            NSMutableDictionary<NSString*, id>* const withClap = [state mutableCopy];
            withClap[@"clapState"] = juce;
            state = withClap;
        }
    }
    reinterpret_cast<void (*)(id, SEL, NSDictionary<NSString*, id>*)>(gSetFullState)(self, cmd, state);
}
} // namespace

void consortReadJuceAUv3State()
{
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        Class const au = NSClassFromString(@"ClapAUv3AudioUnit");
        Method const m = au != nil ? class_getInstanceMethod(au, @selector(setFullState:)) : nullptr;
        if (m != nullptr)
            gSetFullState = method_setImplementation(m, reinterpret_cast<IMP>(consortSetFullState));
    });
}
