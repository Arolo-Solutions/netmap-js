# NetMap.js Makefile
# No npm required - uses standalone esbuild binary

ESBUILD := ./bin/esbuild
ESBUILD_VERSION := 0.24.0
BANNER := /* NetMap.js, BSD-3-Clause, Copyright (c) 2026 Arolo Solutions */
PLATFORM := $(shell uname -s | tr '[:upper:]' '[:lower:]')
ARCH := $(shell uname -m)

# Adjust architecture name for esbuild download
ifeq ($(ARCH),x86_64)
	ARCH := x64
endif
ifeq ($(ARCH),aarch64)
	ARCH := arm64
endif

D3_VERSION := 7.9.0
D3_URL := https://cdn.jsdelivr.net/npm/d3@$(D3_VERSION)/dist/d3.min.js

.PHONY: all build watch clean setup dev test test-unit test-browser

# Default target
all: setup build

# Build production bundle
build: $(ESBUILD) dist/netmap.css
	@mkdir -p dist
	$(ESBUILD) src/index.js \
		--bundle \
		--minify \
		--format=iife \
		--global-name=NetMap \
		--external:d3 \
		--banner:js='$(BANNER)' \
		--outfile=dist/netmap.js
	@echo "Built dist/netmap.js"

# Build unminified for debugging
dev: $(ESBUILD) dist/netmap.css
	@mkdir -p dist
	$(ESBUILD) src/index.js \
		--bundle \
		--format=iife \
		--global-name=NetMap \
		--external:d3 \
		--banner:js='$(BANNER)' \
		--sourcemap \
		--outfile=dist/netmap.js
	@echo "Built dist/netmap.js (dev mode with sourcemap)"

# Watch mode for development
watch: $(ESBUILD)
	@mkdir -p dist
	$(ESBUILD) src/index.js \
		--bundle \
		--format=iife \
		--global-name=NetMap \
		--external:d3 \
		--banner:js='$(BANNER)' \
		--sourcemap \
		--watch \
		--outfile=dist/netmap.js

# Copy CSS to dist
dist/netmap.css: src/styles/netmap.css
	@mkdir -p dist
	cp src/styles/netmap.css dist/netmap.css

# Download esbuild binary from npm registry
$(ESBUILD):
	@echo "Downloading esbuild $(ESBUILD_VERSION) for $(PLATFORM)-$(ARCH)..."
	@mkdir -p bin
	@curl -fsSL "https://registry.npmjs.org/@esbuild/$(PLATFORM)-$(ARCH)/-/$(PLATFORM)-$(ARCH)-$(ESBUILD_VERSION).tgz" | tar -xzf - -O package/bin/esbuild > $(ESBUILD)
	@chmod +x $(ESBUILD)
	@echo "esbuild installed to $(ESBUILD)"

# Download D3.js
vendor/d3.min.js:
	@mkdir -p vendor
	@echo "Downloading D3.js $(D3_VERSION)..."
	@curl -fsSL "$(D3_URL)" -o vendor/d3.min.js
	@echo "D3.js installed to vendor/d3.min.js"

# Setup: download all dependencies
setup: $(ESBUILD) vendor/d3.min.js

# Tests: unit tests with node --test (no npm), then one agent-browser script per
# example page (test/browser/*.sh), served from the sources by test/serve.mjs.
test: test-unit test-browser

test-unit:
	node --test test/unit/*.test.mjs

test-browser: vendor/d3.min.js
	test/browser/run.sh

# Clean build artifacts
clean:
	rm -rf dist

# Clean everything including downloaded binaries
distclean: clean
	rm -rf bin vendor
