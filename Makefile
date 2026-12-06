# Stage POSIX service sources. Activation, npm dependencies and credentials
# are managed separately by the operator. DESTDIR is for package builders.
prefix ?= /opt
DESTDIR ?=
agentdir = $(DESTDIR)$(prefix)/policywatcher-vps-agent
renderer_version := $(shell node -p "require('./renderer/package.json').version")
rendererdir = $(DESTDIR)$(prefix)/policywatcher-renderer/versions/$(renderer_version)

.PHONY: help install install-vps-agent install-renderer
help:
	@echo 'Stage both services: make install DESTDIR=/absolute/stage prefix=/opt'

install: install-vps-agent install-renderer

install-vps-agent:
	install -d "$(agentdir)"
	install -m 644 vps-agent/agent.mjs vps-agent/package.json vps-agent/package-lock.json vps-agent/README.md LICENSE NOTICE "$(agentdir)/"

install-renderer:
	install -d "$(rendererdir)"
	install -m 644 renderer/server.mjs renderer/package.json renderer/package-lock.json renderer/README.md LICENSE NOTICE "$(rendererdir)/"
