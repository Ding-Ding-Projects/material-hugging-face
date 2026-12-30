// The hosted page, made from the same parts as the app. The desktop app packs what this builds.
import { defineConfig, Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url)), ui = at('../../ui/src/');
// These files of the app have a counterpart here.
const OWN: Record<string, string> = { 'pages.ts': 'pages.ts', 'hub/pages.ts': 'views.ts', 'hub/i18n.ts': 'words.ts', 'hub/settings-items.ts': 'settings-items.ts', 'hub/setup.ts': 'setup.ts', 'hub/notices.ts': 'notices.ts', 'views/tools/registry.ts': 'tools.ts' };
/** Changes a file of the app for this page. When the app changes that line, the build stops here instead of going wrong quietly. */
export const CHANGES: Record<string, [string, string][]> = {
  'views/settings.ts': [[", ['#/extensions', 'extension', 'Extensions', '擴充功能', 'Small programs that add to the app'], ['#/config', 'tune', 'Hugging Face settings', 'Hugging Face 設定', 'Folders, network and transfers of every tool']", '']],
  'views/settings-items.ts': [["  resetSwitch('read'), resetSwitch('notify'),", '']],
};
const change = (): Plugin => ({ name: 'changes', enforce: 'pre', transform(code, id) { const w = id.startsWith(ui) && CHANGES[id.slice(ui.length)]; return w ? w.reduce((c, [from, to]) => { if (c.split(from).length !== 2) throw new Error(`Expected once in a file of the app: ${from}`); return c.replace(from, () => to); }, code) : null; } });
const swap = (): Plugin => ({ name: 'own', enforce: 'pre', async resolveId(id, from, more) { if (!from || from.startsWith(at('./')) || !id.startsWith('.')) return null; const r = await this.resolve(id, from, { ...more, skipSelf: true }), own = r && r.id.startsWith(ui) && OWN[r.id.slice(ui.length)]; return own ? at(own) : r; } });
/** What a phone needs to keep this page as an app of its own. */
const manifest = (): Plugin => ({ name: 'manifest', generateBundle() {
  for (const n of ['home-180.png', 'home-192.png', 'home-512.png']) this.emitFile({ type: 'asset', fileName: n, source: readFileSync(at(`icons/${n}`)) });
  const png = (n: number, purpose: string) => ({ src: `./home-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose });
  this.emitFile({ type: 'asset', fileName: 'app.webmanifest', source: JSON.stringify({ id: '/', name: 'Material Hugging Face', short_name: 'Hugging Face', description: 'Your computers with Material Hugging Face, from any browser.', start_url: './', scope: './', display: 'standalone', background_color: '#faf8ff', theme_color: '#faf8ff', icons: [png(192, 'any'), png(512, 'any'), png(512, 'maskable')] }) });
} });
export default defineConfig({
  root: at('./'), base: './', publicDir: at('../../ui/public'), plugins: [swap(), change(), manifest()],
  resolve: { alias: [{ find: /^@app\//, replacement: ui }], dedupe: ['lit'] },
  server: { fs: { allow: [at('../../')] } },
  // Several of the app's parts would like to load a font or a picture from a data address; files are allowed, so files they are.
  build: { outDir: at('../dist'), emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
});
