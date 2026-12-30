// The workshop: the part of the landing page with tools, guides, settings and downloads. It is made from
// the same parts as the app, without anything that talks to Hugging Face or needs a program on the computer.
import { defineConfig, Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url)), ui = at('../../ui/src/');
// These files of the app have a counterpart here.
const OWN: Record<string, string> = {
  'pages.ts': 'pages.ts', 'hub/pages.ts': 'views.ts', 'hub/i18n.ts': 'words.ts', 'hub/settings-items.ts': 'settings.ts', 'hub/setup.ts': 'setup.ts',
  'hub/notices.ts': 'notices.ts', 'views/tools/registry.ts': 'tools.ts',
};
/** Changes a file of the app for a web page. When the app changes that line, the build stops here instead of going wrong quietly. */
const change = (code: string, what: [string, string, number?][]): string => what.reduce((c, [from, to, n = 1]) => {
  if (c.split(from).length !== n + 1) throw new Error(`Expected ${n} times in a file of the app: ${from}`);
  return c.split(from).join(to);
}, code);
export const CHANGES: Record<string, [string, string, number?][]> = {
  // Cards for tools that need a computer open the article about them, and those articles join the others.
  'views/tools/index.ts': [['disks', 'disks'], ['vms', 'test-machines'], ['pack', 'quick-pack'], ['installer', 'installers']].map(([x, y]) => [`'#/tools/machines/${x}'`, `'#/help/computer.${y}'`]),
  // The app's two switches for its own reset meter. The meter of this page has its own, in settings.ts.
  'views/settings-items.ts': [["  resetSwitch('read'), resetSwitch('notify'),", '']],
  'records/articles.ts': [["import.meta.glob('../../../docs/**/*.md',", "import.meta.glob(['../../../docs/**/*.md', '../../../site/web/docs/**/*.md'],"]],
  // In the app the formatted text editor has an address of its own. Here it gets a frame without any address, which can reach nothing of this page.
  'rich/box.ts': [["const EDITOR = 'app://editor';", "const EDITOR = 'null';"], ['postMessage(m, EDITOR)', "postMessage(m, '*')"], ['`${EDITOR}/index.html`', "'./editor/index.html'"], ["location.protocol === 'app:'", 'true'], ["'allow-scripts allow-same-origin'", "'allow-scripts'"]],
  'rich/frame.ts': [["const APP = 'app://ui';", 'const APP = new URL(location.href).origin;']],
};
export const changes = (): Plugin => ({ name: 'changes', enforce: 'pre', transform: (code, id) => { const w = id.startsWith(ui) && CHANGES[id.slice(ui.length)]; return w ? change(code, w) : null; } });
const swap = (): Plugin => ({
  name: 'workshop', enforce: 'pre',
  async resolveId(id, from, more) {
    if (!from || from.startsWith(at('./')) || !id.startsWith('.')) return null;
    const r = await this.resolve(id, from, { ...more, skipSelf: true });
    const own = r && r.id.startsWith(ui) && OWN[r.id.slice(ui.length)];
    return own ? at(own) : r;
  },
});
export default defineConfig({
  root: at('./'), base: './', publicDir: at('../../ui/public'), plugins: [swap(), changes()],
  resolve: { alias: [{ find: /^@app\//, replacement: ui }], dedupe: ['lit'] },
  server: { fs: { allow: [at('../../')] } },
  build: { outDir: at('../dist/workshop'), emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 4000 },
});
