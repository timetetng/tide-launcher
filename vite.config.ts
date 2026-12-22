import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const frontendRoots = new Set(['src', 'public']);
const watchedRootFiles = new Set(['index.html', 'vite.config.ts']);

/**
 * Watch only the live frontend. The project root also holds Rust builds,
 * tests, release binaries, docs, and showcase-video rendering caches; some
 * of those files are locked by other tools on Windows and would otherwise
 * crash Vite's watcher with EBUSY.
 */
function ignoreOutsideFrontend(filePath: string): boolean {
  const absolute = path.isAbsolute(filePath) ? filePath : path.resolve(projectRoot, filePath);
  const relative = path.relative(projectRoot, absolute);
  if (!relative) return false;
  if (relative.startsWith('..') || path.isAbsolute(relative)) return true;
  const [first, ...rest] = relative.split(path.sep);
  if (frontendRoots.has(first)) return false;
  return !(rest.length === 0 && watchedRootFiles.has(first));
}

// Tauri expects a fixed port and leaves the Rust error output visible.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ignoreOutsideFrontend,
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
