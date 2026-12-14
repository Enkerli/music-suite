# The shared C++ library folder rules, against vectors.json. `make` runs it
# plain and with sanitizers.
CXX ?= g++
OUT = build
FLAGS = -std=c++17 -Wall -Wextra
.PHONY: all test test-asan
all: test test-asan
$(OUT):
	mkdir -p $@
test: test.cpp SuiteLibrary.hpp vectors.json | $(OUT)
	$(CXX) $(FLAGS) -O2 $< -o $(OUT)/$@ && $(OUT)/$@ vectors.json
test-asan: test.cpp SuiteLibrary.hpp vectors.json | $(OUT)
	$(CXX) $(FLAGS) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $< -o $(OUT)/$@ && $(OUT)/$@ vectors.json

# Shows or changes where the library and takes live on this computer (§10).
library-location: library-location.cpp SuiteLibrary.hpp | $(OUT)
	$(CXX) $(FLAGS) -O2 $< -o $(OUT)/$@
.PHONY: library-location

# The JUCE message layer (SuiteLibraryJuce.h), against juce_core alone.
# Needs a JUCE checkout: make test-juce JUCE_DIR=/path/to/JUCE
JUCE_DIR ?=
JUCE_FLAGS = -DJUCE_GLOBAL_MODULE_SETTINGS_INCLUDED=1 -DJUCE_MODULE_AVAILABLE_juce_core=1 -DJUCE_USE_CURL=0 \
	-DJUCE_STANDALONE_APPLICATION=1 -DJUCE_DONT_DECLARE_PROJECTINFO=1 -I$(JUCE_DIR)/modules
JUCE_OBJS = $(OUT)/juce_core.o $(OUT)/juce_core_time.o $(OUT)/juce_core_zlib.o
$(OUT)/juce_core.o: | $(OUT)
	$(CXX) -std=c++17 -O1 -w $(JUCE_FLAGS) -c $(JUCE_DIR)/modules/juce_core/juce_core.cpp -o $@
$(OUT)/juce_core_time.o: | $(OUT)
	$(CXX) -std=c++17 -O1 -w $(JUCE_FLAGS) -c $(JUCE_DIR)/modules/juce_core/juce_core_CompilationTime.cpp -o $@
$(OUT)/juce_core_zlib.o: | $(OUT)
	$(CC) -O1 -w $(JUCE_FLAGS) -c $(JUCE_DIR)/modules/juce_core/juce_core_zlib.c -o $@
.PHONY: test-juce
test-juce: juce_test.cpp SuiteLibraryJuce.h SuiteLibrary.hpp $(JUCE_OBJS)
	@test -n "$(JUCE_DIR)" || (echo "set JUCE_DIR to a JUCE checkout" && false)
	$(CXX) $(FLAGS) -O1 $(JUCE_FLAGS) juce_test.cpp $(JUCE_OBJS) -o $(OUT)/$@ -lpthread -ldl -lrt && $(OUT)/$@
