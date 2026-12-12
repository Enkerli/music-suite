/*
 * The CLAP entry clap-wrapper links into each format (GloriArpGlue.cpp has the rest).
 */

#include <clap/clap.h>

extern bool gloriarp_entry_init(const char* path);
extern void gloriarp_entry_deinit();
extern const void* gloriarp_entry_get_factory(const char* id);

extern "C"
{
const CLAP_EXPORT clap_plugin_entry_t clap_entry = {
    CLAP_VERSION, gloriarp_entry_init, gloriarp_entry_deinit, gloriarp_entry_get_factory,
};
}
