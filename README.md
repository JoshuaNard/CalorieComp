# CalorieComp

A friendly health competition app. The current frontend is a Vite + React + TypeScript PWA, managed with Bun and served on port 3000.

## Getting started

```sh
make install
make start
```

Open [http://localhost:3000](http://localhost:3000). `make build` creates the production PWA in `dist/`, and `make test` runs Vitest.

The dashboard currently uses illustrative sample data. Fitbit/Google health data is not connected yet.

## Stack

- Vite, React, TypeScript
- Bun package manager and scripts
- Vitest
- `vite-plugin-pwa` for installability and offline app shell
- Port 3000
