.PHONY: install dev build test preview clean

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
