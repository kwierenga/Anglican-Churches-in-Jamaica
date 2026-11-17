import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/Anglican-Churches-in-Jamaica/',
  plugins: [react()],
  build: {
    // scripts/prerender.tsx reads dist/.vite/manifest.json to add modulepreload
    // hints for the page chunk each prerendered route needs, then removes it.
    manifest: true,
  },
  server: {
    host: true,       // bind to all interfaces (fixes localhost/VPN quirks on Windows)
    port: 5177,       // fresh port to avoid conflicts
    strictPort: true, // fail fast if taken
    open: true        // auto-open in your browser
  }
})
