#!/usr/bin/make -f
# Consort Next as a DPF plugin: LV2, CLAP, VST3 and a JACK standalone (Linux).
# Apple platforms build through apple/ (clap-wrapper) instead.

NAME = consort-next

FILES_DSP = ConsortNextPlugin.cpp
FILES_UI  = ConsortUI.cpp

CLAP_BUNDLE = true
UI_TYPE = webview
include ../../dpf/Makefile.plugins.mk

BUILD_CXX_FLAGS += -std=gnu++17 -Wno-unused-parameter

TARGETS += jack
TARGETS += lv2
TARGETS += vst3
TARGETS += clap

# The page: the same one-file build as the JUCE plugin's (plugins/arranger/WebUI).
PAGE = ../../../arranger/WebUI/index.html

clapfiles += $(TARGET_DIR)/$(NAME).clap/resources/index.html
jackfiles += $(TARGET_DIR)/resources/index.html
lv2files  += $(TARGET_DIR)/$(NAME).lv2/resources/index.html
vst3files += $(TARGET_DIR)/$(NAME).vst3/Contents/Resources/index.html

all: $(TARGETS) $(jackfiles) $(clapfiles) $(lv2files) $(vst3files)

%/index.html: $(PAGE)
	-@mkdir -p "$(dir $(abspath $@))"
	install -m 644 $< $(abspath $@)
