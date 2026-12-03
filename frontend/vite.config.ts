import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Dev server on 5174; API calls go to the Spring Boot backend on 3002.
// The shared PAFPL UI kit lives one level up (../design-system), so the dev server may read it.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: { '/api': { target: 'http://localhost:3002' } },
    fs: { allow: ['..'] },
  },
  preview: { port: 5174, proxy: { '/api': { target: 'http://localhost:3002' } } },
  build: {
    chunkSizeWarningLimit: 900,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
})
