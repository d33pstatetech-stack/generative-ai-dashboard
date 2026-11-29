import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import mockBackendPlugin from './src/dev/mockBackend.js'

// https://vite.dev/config/
// Dev-only: register the mock backend so the React client runs offline against
// a fully seeded /api/* mock. Production `vite build` ignores apply:'serve' so
// the real wrangler endpoints are unaffected.
export default defineConfig({
  plugins: [react(), tailwindcss(), mockBackendPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
})
