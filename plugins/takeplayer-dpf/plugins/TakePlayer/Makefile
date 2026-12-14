#!/usr/bin/make -f
# TakePlayer as a DPF plugin: LV2, CLAP, VST3 and a JACK standalone (Linux).
# It builds against Consort's DPF (../../../consort-dpf/dpf, at its pin and
# with its patches), so the two plugins share one DPF.

NAME = TakePlayer

FILES_DSP = TakePlayerPlugin.cpp
FILES_UI  = TakePlayerUI.cpp

DPF_TARGET_DIR = ../../bin
DPF_BUILD_DIR = ../../build/$(NAME)

CLAP_BUNDLE = true
UI_TYPE = webview
include ../../../consort-dpf/dpf/Makefile.plugins.mk

BUILD_CXX_FLAGS += -std=gnu++17 -Wno-unused-parameter

TARGETS += jack
TARGETS += lv2
TARGETS += vst3
TARGETS += clap

# The page: page/ built into one file (WebUI/build.mjs).
PAGE = ../../WebUI/index.html

clapfiles += $(TARGET_DIR)/$(NAME).clap/resources/index.html
jackfiles += $(TARGET_DIR)/resources/index.html
lv2files  += $(TARGET_DIR)/$(NAME).lv2/resources/index.html
vst3files += $(TARGET_DIR)/$(NAME).vst3/Contents/Resources/index.html

all: $(TARGETS) $(jackfiles) $(clapfiles) $(lv2files) $(vst3files)

%/index.html: $(PAGE)
	-@mkdir -p "$(dir $(abspath $@))"
	install -m 644 $< $(abspath $@)
