/*
 * The CLAP entry clap-wrapper links into each format (ConsortGlue.cpp has the rest).
 */

#include <clap/clap.h>

extern bool consort_entry_init(const char* path);
extern void consort_entry_deinit();
extern const void* consort_entry_get_factory(const char* id);

extern "C"
{
const CLAP_EXPORT clap_plugin_entry_t clap_entry = {
    CLAP_VERSION, consort_entry_init, consort_entry_deinit, consort_entry_get_factory,
};
}
