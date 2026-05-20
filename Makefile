SHELL := /bin/bash

PNPM ?= pnpm
COMPOSE ?= docker compose

ifneq (,$(wildcard .env))
include .env
export
endif

ifneq (,$(wildcard .env.local))
include .env.local
export
endif

POSTGRES_HOST ?= 127.0.0.1
POSTGRES_PORT ?= 55432
POSTGRES_DB ?= stealthpay
POSTGRES_USER ?= stealthpay
POSTGRES_PASSWORD ?= stealthpay

WEB_PORT ?= 3000
API_PORT ?= 4000
WEB_ORIGIN ?= http://localhost:$(WEB_PORT)
API_ORIGIN ?= http://localhost:$(API_PORT)
DATABASE_URL ?= postgresql://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@$(POSTGRES_HOST):$(POSTGRES_PORT)/$(POSTGRES_DB)?schema=public
NEXT_PUBLIC_STEALTHPAY_API_URL ?= $(API_ORIGIN)
STEALTHPAY_API_CORS_ORIGIN ?= $(WEB_ORIGIN)
LASERSTREAM_URL ?= https://laserstream-devnet-ewr.helius-rpc.com
LASERSTREAM_TOKEN ?=

export POSTGRES_DB
export POSTGRES_USER
export POSTGRES_PASSWORD
export POSTGRES_PORT

.PHONY: help db-up db-down db-reset db-logs db-shell db-url wait-db db-generate db-push db-studio api-dev worker-dev worker-once indexer-dev indexer-check web-dev dev start up check typecheck lint build adminer smoke-payment-sessions

help:
	@echo "Stealthpay local commands"
	@echo ""
	@echo "  make start      Start the full local stack: Postgres + web + API + worker + indexer"
	@echo "  make up         Alias for make start"
	@echo "  make db-up        Start local Postgres"
	@echo "  make db-push      Start Postgres and push Prisma schema"
	@echo "  make db-reset     Delete local Postgres volume and recreate schema"
	@echo "  make dev          Alias for make start"
	@echo "  make web-dev      Run only Next.js web app"
	@echo "  make api-dev      Run only standalone API"
	@echo "  make worker-dev   Run only webhook worker"
	@echo "  make indexer-dev  Run Yellowstone indexer entrypoint"
	@echo "  make indexer-check Check the Rust Yellowstone indexer"
	@echo "  make adminer      Start Adminer at http://localhost:8080"
	@echo "  make check        Run typecheck + lint"
	@echo ""
	@echo "DATABASE_URL=$(DATABASE_URL)"

db-up:
	$(COMPOSE) up -d postgres

wait-db: db-up
	@echo "Waiting for Postgres..."
	@for i in {1..40}; do \
		if $(COMPOSE) exec -T postgres pg_isready -U "$(POSTGRES_USER)" -d "$(POSTGRES_DB)" >/dev/null 2>&1; then \
			echo "Postgres is ready."; \
			exit 0; \
		fi; \
		sleep 1; \
	done; \
	echo "Postgres did not become ready in time."; \
	exit 1

db-down:
	$(COMPOSE) down

db-reset:
	$(COMPOSE) down -v
	$(MAKE) db-push

db-logs:
	$(COMPOSE) logs -f postgres

db-shell: wait-db
	$(COMPOSE) exec postgres psql -U "$(POSTGRES_USER)" -d "$(POSTGRES_DB)"

db-url:
	@echo "$(DATABASE_URL)"

db-generate:
	$(PNPM) db:generate

db-push: wait-db
	DATABASE_URL="$(DATABASE_URL)" $(PNPM) db:push

db-studio: wait-db
	DATABASE_URL="$(DATABASE_URL)" $(PNPM) db:studio

adminer:
	$(COMPOSE) --profile admin up -d adminer

web-dev:
	DATABASE_URL="$(DATABASE_URL)" NEXT_PUBLIC_STEALTHPAY_API_URL="$(NEXT_PUBLIC_STEALTHPAY_API_URL)" $(PNPM) dev

api-dev:
	DATABASE_URL="$(DATABASE_URL)" PORT="$(API_PORT)" STEALTHPAY_WEB_ORIGIN="$(WEB_ORIGIN)" STEALTHPAY_API_ORIGIN="$(API_ORIGIN)" STEALTHPAY_API_CORS_ORIGIN="$(STEALTHPAY_API_CORS_ORIGIN)" $(PNPM) api:dev

worker-dev:
	DATABASE_URL="$(DATABASE_URL)" $(PNPM) worker:dev

worker-once:
	DATABASE_URL="$(DATABASE_URL)" $(PNPM) worker:once

indexer-dev:
	CONTROL_PLANE_API_URL="$(API_ORIGIN)" LASERSTREAM_URL="$(LASERSTREAM_URL)" LASERSTREAM_TOKEN="$(LASERSTREAM_TOKEN)" STEALTHPAY_INTERNAL_TOKEN="$(STEALTHPAY_INTERNAL_TOKEN)" $(PNPM) indexer:dev

indexer-check:
	$(PNPM) indexer:check

smoke-payment-sessions: db-push
	DATABASE_URL="$(DATABASE_URL)" $(PNPM) smoke:payment-sessions

dev: db-push
	$(MAKE) -j4 web-dev api-dev worker-dev indexer-dev

start: dev

up: start

typecheck:
	$(PNPM) typecheck

lint:
	$(PNPM) lint

build:
	DATABASE_URL="$(DATABASE_URL)" $(PNPM) build

check: typecheck lint indexer-check
