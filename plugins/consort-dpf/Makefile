#!/usr/bin/make -f
# Consort on DPF (Linux). `make` builds bin/: Consort (JACK), Consort.lv2,
# .clap, .vst3 (the JUCE build's names); `make test` runs the core tests and the
# CLAP host test; `make install` copies the plug-ins into ~/.lv2, ~/.clap and
# ~/.vst3. On a Mac or for the iPad: apple/build.sh.

include dpf/Makefile.base.mk

all: patch dgl plugins gen

# DPF at Twirl's pin, with the suite's DPF fixes (../enkerli-dpf/patches,
# until they're upstream). GloriArp builds against this same DPF.
# enkerli-dpf is a submodule too (Enkerli/enkerli-dpf, shared with Twirl):
#   git submodule update --init plugins/enkerli-dpf
ENKERLI_DPF = ../enkerli-dpf

patch:
	@[ -x $(ENKERLI_DPF)/patch-dpf.sh ] || git -C ../.. submodule update --init plugins/enkerli-dpf
	@$(ENKERLI_DPF)/patch-dpf.sh dpf

dgl: patch
	$(MAKE) -C dpf/dgl USE_WEB_VIEW=true

plugins: dgl
	$(MAKE) all -C plugins/Consort

ifneq ($(CROSS_COMPILING),true)
gen: plugins dpf/utils/lv2_ttl_generator
	@$(CURDIR)/dpf/utils/generate-ttl.sh
dpf/utils/lv2_ttl_generator:
	$(MAKE) -C dpf/utils/lv2-ttl-generator
else
gen:
endif

# The core alone needs no DPF build (and runs on any platform).
test-core:
	$(MAKE) -C tests all

test: plugins test-core
	$(MAKE) -C tests clap

install: all
	mkdir -p ~/.lv2 ~/.clap ~/.vst3
	rm -rf ~/.lv2/Consort.lv2 ~/.clap/Consort.clap ~/.vst3/Consort.vst3
	rm -rf ~/.lv2/consort-next.lv2 ~/.clap/consort-next.clap ~/.vst3/consort-next.vst3
	cp -r bin/Consort.lv2 ~/.lv2/
	cp -r bin/Consort.clap ~/.clap/
	cp -r bin/Consort.vst3 ~/.vst3/

clean:
	$(MAKE) clean -C dpf/dgl
	$(MAKE) clean -C plugins/Consort
	rm -rf bin build

.PHONY: all patch dgl plugins gen test test-core install clean
