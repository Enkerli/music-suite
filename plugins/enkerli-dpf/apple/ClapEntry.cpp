/*
 * enkerli-dpf: the CLAP entry clap-wrapper links into each format, and into
 * the iPad's standalone app. ClapGlue.hpp has the rest; each plugin's
 * apple/<Name>Glue.cpp defines the three functions this names.
 *
 * Built once per plugin with ENKERLI_DPF_PREFIX set to the plugin's prefix
 * (twirl, consort, gloriarp): enkerli_dpf_entry_source() in EnkerliDpf.cmake
 * does that. The prefix keeps the names each plugin had before this file was
 * shared, so nothing about what a binary exports or links has changed.
 */

#include <clap/clap.h>

#ifndef ENKERLI_DPF_PREFIX
#error "ENKERLI_DPF_PREFIX must name the plugin (twirl, consort, gloriarp…): see EnkerliDpf.cmake"
#endif

#define ENKERLI_DPF_JOIN2(a, b) a##b
#define ENKERLI_DPF_JOIN(a, b) ENKERLI_DPF_JOIN2(a, b)
#define ENKERLI_DPF_INIT        ENKERLI_DPF_JOIN(ENKERLI_DPF_PREFIX, _entry_init)
#define ENKERLI_DPF_DEINIT      ENKERLI_DPF_JOIN(ENKERLI_DPF_PREFIX, _entry_deinit)
#define ENKERLI_DPF_GET_FACTORY ENKERLI_DPF_JOIN(ENKERLI_DPF_PREFIX, _entry_get_factory)

extern bool ENKERLI_DPF_INIT(const char* path);
extern void ENKERLI_DPF_DEINIT();
extern const void* ENKERLI_DPF_GET_FACTORY(const char* id);

extern "C"
{
const CLAP_EXPORT clap_plugin_entry_t clap_entry = {
    CLAP_VERSION, ENKERLI_DPF_INIT, ENKERLI_DPF_DEINIT, ENKERLI_DPF_GET_FACTORY,
};
}
