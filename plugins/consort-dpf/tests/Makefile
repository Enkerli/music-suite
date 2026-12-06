# Core tests: plain, then with sanitizers. `make` builds and runs all three.
CXX ?= g++
OUT = ../build/tests
FLAGS = -std=c++17 -Wall -Wextra -Wno-mismatched-new-delete
.PHONY: all scheduler scheduler-asan scheduler-tsan core core-asan core-tsan clap
all: scheduler scheduler-asan scheduler-tsan core core-asan core-tsan
$(OUT):
	mkdir -p $@
scheduler: scheduler_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O2 $< -o $(OUT)/$@ -lpthread && $(OUT)/$@
scheduler-asan: scheduler_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $< -o $(OUT)/$@ -lpthread && $(OUT)/$@
scheduler-tsan: scheduler_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O1 -g -fsanitize=thread $< -o $(OUT)/$@ -lpthread && $(OUT)/$@

core: core_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O2 $< -o $(OUT)/$@ -lpthread && $(OUT)/$@
core-asan: core_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $< -o $(OUT)/$@ -lpthread && $(OUT)/$@
core-tsan: core_test.cpp ../core/*.hpp | $(OUT)
	$(CXX) $(FLAGS) -O1 -g -fsanitize=thread $< -o $(OUT)/$@ -lpthread && $(OUT)/$@

# The built CLAP, through a minimal host: make clap (Linux: bin/consort-next.clap/consort-next.clap) or make clap CLAP="../build-mac/Consort Next.clap/Contents/MacOS/Consort Next"
CLAP ?= ../bin/consort-next.clap/consort-next.clap
clap: clap_host_test.cpp
	$(CXX) $(FLAGS) -O1 -g $< -o $(OUT)/clap_host_test -ldl && $(OUT)/clap_host_test "$(CLAP)"
