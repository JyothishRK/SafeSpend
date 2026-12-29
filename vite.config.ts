import { createHash } from 'node:crypto'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { publicPages } from './site/plugin'

/**
 * Content Security Policy for the built page: only the app's own code runs, and it talks only to the API.
 * As a meta tag it works on any static host. frame-ancestors needs a real header (render.yaml).
 */
function contentSecurityPolicy(): Plugin {
  let api = ''
  return {
    name: 'csp',
    apply: 'build',
    configResolved(config) {
      const url = loadEnv(config.mode, config.root, 'VITE_').VITE_API_URL ?? process.env.VITE_API_URL
      api = url ? new URL(url).origin : ''
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          (m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`,
        )
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${inline.join(' ')}`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          `connect-src 'self' ${api}`.trim(),
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'self'",
        ].join('; ')
        return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <meta name="referrer" content="no-referrer" />`)
      },
    },
  }
}

export default defineConfig({
  plugins: [
    contentSecurityPolicy(),
    publicPages(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'SafeSpend — Daily Budget Tracker',
        short_name: 'SafeSpend',
        description: 'Know how much you can spend today without exceeding your monthly budget.',
        theme_color: '#0b0c0e',
        background_color: '#0b0c0e',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          {
            name: 'Add expense',
            url: '/?add=1',
            icons: [{ src: 'pwa-192.png', sizes: '192x192' }],
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        globIgnores: ['404.html'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/\.html$/],
        importScripts: ['push-handler.js'],
        // No runtime caching of the API: its answers are private, and a cache is shared by everyone who
        // signs in on this browser. The app keeps its own copy of the data for offline use.
      },
    }),
  ],
  resolve: {
    alias: {
      '@/atoms': path.resolve(__dirname, 'src/atoms'),
      '@/molecules': path.resolve(__dirname, 'src/molecules'),
      '@/organisms': path.resolve(__dirname, 'src/organisms'),
      '@/templates': path.resolve(__dirname, 'src/templates'),
      '@/pages': path.resolve(__dirname, 'src/pages'),
      '@/shared': path.resolve(__dirname, 'src/shared'),
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          recharts: ['recharts'],
          motion: ['motion'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    exclude: ['e2e/**', '**/node_modules/**', 'server/**'],
  },
})
