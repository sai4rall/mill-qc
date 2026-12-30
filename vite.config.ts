import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// Which build this is. The version is package.json's (raise it for every release); the Jenkinsfile passes the build
// number, commit and image into the Docker build (APP_BUILD, APP_COMMIT, APP_IMAGE). Shown in the menu and served as
// /version.json.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const version = {
  application: 'qc-ui',
  version: process.env.APP_VERSION || pkg.version,
  build: process.env.APP_BUILD || 'dev',
  commit: process.env.APP_COMMIT || 'unknown',
  image: process.env.APP_IMAGE || 'unknown',
  builtAt: new Date().toISOString(),
}

function versionFile(): Plugin {
  return {
    name: 'qc-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(version, null, 2) + '\n' })
    },
  }
}

// Dev server on 5174; API calls go to the Spring Boot backend on 3002.
export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile()],
  define: {
    __APP_VERSION__: JSON.stringify(version.version),
    __APP_BUILD__: JSON.stringify(version.build),
    __APP_COMMIT__: JSON.stringify(version.commit),
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: { '/api': { target: 'http://localhost:3002' } },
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
