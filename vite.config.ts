import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'CalorieComp',
        short_name: 'CalorieComp',
        description: 'A little friendly competition for a healthier you.',
        theme_color: '#f8f9f6',
        background_color: '#f8f9f6',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pwa-192.svg', sizes: '192x192', type: 'image/svg+xml' },
        ],
      },
    }),
  ],
  server: { port: 3000 },
})
