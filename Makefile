.DEFAULT_GOAL := help
.PHONY: help install start frontend-build build up build-up down shell lint test preview clean api-install db-up db-down api api-test api-migrate api-check seed-demo

UV_CACHE_DIR ?= /tmp/caloriecomp-uv-cache

help: ## List available make commands
	@printf 'CalorieComp commands\n\n'
	@awk 'BEGIN { FS = "(:.*)? ## " } /^[a-zA-Z0-9_-]+:.* ## / { printf "  make %-16s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

install: ## Install frontend dependencies
	bun install

start: ## Run the frontend dev server on port 3000
	bun run dev

frontend-build: ## Type-check and build the frontend for production
	bun run build

build: ## Build the API Docker image
	docker compose build api

up: build ## Build the API image and start the Docker stack in the background
	docker compose up -d

build-up: ## Rebuild and start the Docker stack in the background
	docker compose up -d --build

down: ## Stop and remove the Docker stack containers
	docker compose down

shell: ## Open a shell in the running API container
	docker compose exec api /bin/sh

lint: ## Check frontend code against the lint rules
	bun run lint

test: ## Run frontend tests
	bun run test

preview: ## Preview the built frontend locally
	bun run preview

clean: ## Remove frontend build output and Vite cache
	rm -rf dist node_modules/.vite

api-install: ## Update the Python lockfile and sync the local virtual environment
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv lock
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv sync

db-up: ## Start only the PostgreSQL container
	docker compose up -d db

db-down: down ## Stop the Docker stack, including PostgreSQL

api-migrate: ## Apply Django migrations inside the running API container
	docker compose exec api uv run python backend/manage.py migrate

api: ## Run the Django dev server on port 8000
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv run python backend/manage.py runserver 0.0.0.0:8000

api-test: ## Run Django tests with in-memory SQLite
	DATABASE_URL=sqlite:///:memory: UV_CACHE_DIR=$(UV_CACHE_DIR) uv run python backend/manage.py test health.tests

api-check: ## Run Django system checks locally
	UV_CACHE_DIR=$(UV_CACHE_DIR) uv run python backend/manage.py check

seed-demo: ## Create or refresh the local demo accounts and 90 days of health data
	docker compose exec api uv run python backend/manage.py seed_mock_data
