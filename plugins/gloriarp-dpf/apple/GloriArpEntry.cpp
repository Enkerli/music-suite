/*
 * The CLAP entry clap-wrapper links into each format (LearnerGlue.cpp has the rest).
 */

#include <clap/clap.h>

extern bool learner_entry_init(const char* path);
extern void learner_entry_deinit();
extern const void* learner_entry_get_factory(const char* id);

extern "C"
{
const CLAP_EXPORT clap_plugin_entry_t clap_entry = {
    CLAP_VERSION, learner_entry_init, learner_entry_deinit, learner_entry_get_factory,
};
}
