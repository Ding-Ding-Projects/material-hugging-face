// The formatted text editor of the workshop, a page for a frame of its own.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { changes } from './vite.config';
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({ root: at('../../ui/editor'), base: './', plugins: [changes(), {
  name: 'policy', transformIndexHtml: (h) => h.replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src https://ding-ding-projects.github.io http://127.0.0.1:*; style-src https://ding-ding-projects.github.io http://127.0.0.1:* 'unsafe-inline'; img-src data: https:; base-uri 'none'; form-action 'none'">`),
}], build: { outDir: at('../dist/workshop/editor'), emptyOutDir: true, chunkSizeWarningLimit: 1500 } });
