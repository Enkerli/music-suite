# enkerli-dpf's own checks, on any platform (no DPF, no Mac):
#   make         the glue against a stand-in DPF (glue_test.cpp), plain and
#                with sanitizers, then each plugin's glue file compiled
#                against the real one (syntax only: Consort, GloriArp, Twirl
#                if a twirl-dpf checkout is beside music-suite).
# Fetches the CLAP headers once (clap-wrapper brings them on the Mac).
CXX ?= g++
OUT = ../build/tests
CLAPH = $(OUT)/clap-headers
# -Wno-attributes: GCC ignores CLAP_EXPORT where clap.h puts it (clang does not).
# stub/: a TargetConditionals.h for Linux; the Mac has its own.
STUB = $(if $(filter Darwin,$(shell uname)),,-Istub)
FLAGS = -std=c++17 -Wall -Wextra -Werror -Wno-attributes -I../apple $(STUB) -I$(CLAPH)/include
SUITE = ../../..
TWIRL ?= $(SUITE)/../twirl-dpf

.PHONY: all glue glue-asan plugins
all: glue glue-asan plugins

$(OUT):
	mkdir -p $@
$(CLAPH): | $(OUT)
	git clone -q --depth 1 https://github.com/free-audio/clap $@

glue: glue_test.cpp ../apple/* | $(CLAPH)
	$(CXX) $(FLAGS) -O2 $< -o $(OUT)/glue_test && $(OUT)/glue_test
glue-asan: glue_test.cpp ../apple/* | $(CLAPH)
	$(CXX) $(FLAGS) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $< -o $(OUT)/glue_test_asan && $(OUT)/glue_test_asan

# Each plugin's glue settings, against the shared header. Linking needs DPF
# and the page; GloriArp's `make -C tests glue` does that end to end.
plugins: | $(CLAPH)
	$(CXX) $(FLAGS) -fsyntax-only -DCONSORT_APPLE=1 -I$(SUITE)/plugins/consort-dpf/plugins/Consort \
	  $(SUITE)/plugins/consort-dpf/apple/ConsortGlue.cpp
	$(CXX) $(FLAGS) -fsyntax-only -DGLORIARP_APPLE=1 -I$(SUITE)/plugins/gloriarp-dpf/plugins/GloriArp \
	  $(SUITE)/plugins/gloriarp-dpf/apple/GloriArpGlue.cpp
	@if [ -f "$(TWIRL)/apple/TwirlGlue.cpp" ]; then \
	  echo "$(CXX) ... $(TWIRL)/apple/TwirlGlue.cpp"; \
	  $(CXX) $(FLAGS) -fsyntax-only -DTWIRL_APPLE=1 -I$(TWIRL)/plugins/Twirl $(TWIRL)/apple/TwirlGlue.cpp; \
	else echo "SKIP Twirl's glue (no twirl-dpf at $(TWIRL))"; fi
	$(CXX) $(FLAGS) -fsyntax-only -DENKERLI_DPF_PREFIX=consort ../apple/ClapEntry.cpp
