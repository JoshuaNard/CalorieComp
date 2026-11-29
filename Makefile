.PHONY: install dev build test preview clean api-install db-up db-down api api-test api-migrate api-check

UV_CACHE_DIR ?= /tmp/caloriecomp-uv-cache

install:
	bun install

start:
	bun run dev

build:
	bun run build

test:
	bun run test

preview:
	bun run preview

clean:
	rm -rf dist node_modules/.vite

api-install:
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv lock
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv sync

db-up:
	docker compose up -d db

db-down:
	docker compose down

api-migrate:
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv run python backend/manage.py migrate

api:
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv run python backend/manage.py runserver 0.0.0.0:8000

api-test:
	DATABASE_URL=sqlite:///:memory: UV_CACHE_DIR=$(UV_CACHE_DIR) uv run python backend/manage.py test health.tests

api-check:
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv run python backend/manage.py check
