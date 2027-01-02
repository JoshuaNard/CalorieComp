import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        importScripts: ['workout-notifications.js'],
        // Google's OAuth redirects land on /api/... and must reach Django, not the cached app shell.
        navigateFallbackDenylist: [/^\/api\//],
      },
      devOptions: { enabled: true },
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'CalorieComp',
        short_name: 'CalorieComp',
        description: 'A little friendly competition for a healthier you.',
        theme_color: '#edf3f8',
        background_color: '#edf3f8',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/pwa-192.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Dialog-heavy tests take several seconds in jsdom, and longer on CI.
    testTimeout: 20_000,
  },
  server: {
    port: 3000,
    proxy: { '/api': 'http://localhost:8000' },
  },
})
