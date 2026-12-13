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
