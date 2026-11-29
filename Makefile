.PHONY: install dev build test preview clean api-install db-up db-down api api-test api-migrate api-check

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
	uv lock
	uv sync

db-up:
	docker compose up -d db

db-down:
	docker compose down

api-migrate:
	uv run python backend/manage.py migrate

api:
	uv run python backend/manage.py runserver 0.0.0.0:8000

api-test:
	uv run python backend/manage.py test

api-check:
	uv run python backend/manage.py check
