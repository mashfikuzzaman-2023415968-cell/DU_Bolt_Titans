import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // Phase 3B (optional agentic extension) only — the core pipeline
      // (Phases 1-5) is entirely client-side and never hits this.
      '/api': {
        target: `http://localhost:${process.env.AGENT_PORT || 8787}`,
        changeOrigin: true,
      },
    },
  },
})
