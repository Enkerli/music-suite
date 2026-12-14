# Core tests: plain, then with sanitizers. `make` builds and runs all three.
CXX ?= g++
OUT = ../build/tests
FLAGS = -std=c++17 -Wall -Wextra
.PHONY: all core core-asan core-tsan
all: core core-asan core-tsan
$(OUT):
	mkdir -p $@
core: core_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O2 $< -o $(OUT)/$@ -rdynamic -lpthread && $(OUT)/$@
core-asan: core_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $< -o $(OUT)/$@ -rdynamic -lpthread && $(OUT)/$@
core-tsan: core_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O1 -g -fsanitize=thread $< -o $(OUT)/$@ -rdynamic -lpthread && $(OUT)/$@

# The built CLAP, through a minimal host (the page closed): make clap
CLAP ?= ../bin/GloriArp.clap/GloriArp.clap
clap: clap_host_test.cpp | $(OUT)
	$(CXX) $(FLAGS) -O1 -g $< -o $(OUT)/clap_host_test -ldl -lpthread && $(OUT)/clap_host_test "$(CLAP)"
.PHONY: clap

# The Mac code path (apple/GloriArpGlue.cpp around DPF's CLAP, GLORIARP_APPLE),
# built on Linux with a stand-in page and run through the same host: checks
# the glue (enkerli-dpf's ClapGlue.hpp), the shared entry (ClapEntry.cpp,
# under GloriArp's prefix), the renamed DPF entry and DPF's own namespace
# without a Mac. Fetches
# the CLAP headers once (clap-wrapper brings them on the Mac).
DPF = ../../consort-dpf/dpf
ENKERLI_DPF = ../../enkerli-dpf/apple
CLAPH = $(OUT)/clap-headers
GLUE_FLAGS = -std=c++17 -fPIC -O1 -g -Wall -Wextra -Wno-unused-result -fvisibility=hidden \
  -DGLORIARP_APPLE=1 -DDISTRHO_NAMESPACE=GloriArpDISTRHO \
  -I../plugins/GloriArp -I$(DPF)/distrho -I$(ENKERLI_DPF) -Iapple-stub -I$(CLAPH)/include
$(CLAPH):
	git clone -q --depth 1 https://github.com/free-audio/clap $@
glue: clap_host_test.cpp ../apple/*.cpp $(ENKERLI_DPF)/* ../plugins/GloriArp/* ../core/*.hpp | $(OUT) $(CLAPH)
	mkdir -p $(OUT)/glue
	$(CXX) $(GLUE_FLAGS) -DDISTRHO_PLUGIN_TARGET_CLAP=1 -Dclap_entry=gloriarp_dpf_clap_entry -c $(DPF)/distrho/DistrhoPluginMain.cpp -o $(OUT)/glue/main.o
	$(CXX) $(GLUE_FLAGS) -DDISTRHO_PLUGIN_TARGET_CLAP=1 -include page_stub.hpp -c ../plugins/GloriArp/GloriArpPlugin.cpp -o $(OUT)/glue/plugin.o
	$(CXX) $(GLUE_FLAGS) -c ../apple/GloriArpGlue.cpp -o $(OUT)/glue/glue.o
	$(CXX) $(GLUE_FLAGS) -DENKERLI_DPF_PREFIX=gloriarp -c $(ENKERLI_DPF)/ClapEntry.cpp -o $(OUT)/glue/entry.o
	$(CXX) -shared -o $(OUT)/glue/GloriArp.clap $(OUT)/glue/*.o -lpthread -ldl
	$(CXX) $(FLAGS) -O1 -g -DGLORIARP_TEST_STUB_PAGE=1 clap_host_test.cpp -o $(OUT)/glue/clap_host_test -ldl -lpthread && $(OUT)/glue/clap_host_test $(OUT)/glue/GloriArp.clap
.PHONY: glue
