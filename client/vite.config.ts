import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const BACKEND = 'http://localhost:1234'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Proxying keeps the client on a single origin in dev, exactly as in production,
    // so there is no CORS setup and the WebSocket URL is always same-origin.
    proxy: {
      '/api': { target: BACKEND, changeOrigin: true },
      '/collab': { target: BACKEND, ws: true, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
})
