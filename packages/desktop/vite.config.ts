import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const core = (p: string) => fileURLToPath(new URL(`../core/src/${p}`, import.meta.url));

export default defineConfig({
  // Use @mdview/core sources directly: no core rebuild needed while developing.
  resolve: {
    alias: [
      { find: /^@mdview\/core$/, replacement: core('index.ts') },
      { find: /^@mdview\/core\/client$/, replacement: core('client.ts') },
      { find: /^@mdview\/core\/styles\.css(\?.*)?$/, replacement: `${core('styles.css')}$1` },
    ],
  },
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    // WebView2 (Chromium) on Windows, WKWebView on macOS 11+
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari15',
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    chunkSizeWarningLimit: 1500,
  },
  test: { include: ['test/**/*.test.ts'], environment: 'jsdom' },
});
