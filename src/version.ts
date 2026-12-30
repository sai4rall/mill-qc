// Filled in at build time (vite.config.ts `define`); the same values are served as /version.json.
declare const __APP_VERSION__: string
declare const __APP_BUILD__: string
declare const __APP_COMMIT__: string

export const APP_VERSION = __APP_VERSION__
export const APP_BUILD = __APP_BUILD__
export const APP_COMMIT = __APP_COMMIT__

/** "v1.0.0 · 42 · abc1234" (version · Jenkins build · commit); local builds: "v1.0.0 · dev". */
export function versionLabel(): string {
  const parts = [`v${APP_VERSION}`, APP_BUILD]
  if (APP_COMMIT !== 'unknown') parts.push(APP_COMMIT)
  return parts.join(' · ')
}
