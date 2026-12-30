// Opens every page of the real app at several widths, in English, Cantonese and the plain look, and
// lists what is cut off, runs out of the window or lies over something else.
//   npm run build:ui && xvfb-run -a -s "-screen 0 1500x1000x24" node scripts/layout-check.mjs English [part of an address]
// The look is English, Cantonese or plain. Give each its own display: a covered window stops drawing.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeHub } from '../desktop/test/fake-hub.mjs';
import { writeSessions } from '../desktop/test/fake-coding.mjs';

/** The browser's own helpers go on writing for a moment after it ended, so its throwaway folder is tried again. */
const clear = async (dir) => { for (let i = 0; i < 20; i++) { try { return rmSync(dir, { recursive: true, force: true }); } catch { await wait(300); } } console.log(`${dir} could not be cleared.`); };
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), SETTINGS = 'material-hugging-face.settings.v1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const list = /const ADDRESSES = \[([\s\S]*?)\];/.exec(readFileSync(join(root, 'ui/test/hub-pages.test.ts'), 'utf8'))[1].match(/'[^']+'/g).map((x) => x.slice(1, -1));
const more = ['code/new', 'code/s-0000000000a1', 'code/s-0000000000a1/changes', 'code/settings', 'code/tools', 'code/commands', 'code/accounts', 'settings', 'settings/voice', 'help/faq', 'help', 'updates', 'history', 'tickets', 'draw', 'extensions', 'appearance', 'authenticator', 'tools', 'tools/converter', 'tools/base64', 'tools/types', 'tools/json', 'tools/api', 'tools/models', 'tools/models/get', 'tools/models/code', 'tools/connect', 'tools/writer', 'tools/regex', 'tools/colour', 'tools/machines', 'tools/machines/disks', 'tools/machines/vms', 'tools/servers'];
const only = process.argv[3], pages = [...new Set([...list, ...more])].filter((a) => !only || a.includes(only));
const LOOKS = [['English', { language: 'en', look: 'modern' }], ['Cantonese', { language: 'yue', look: 'modern' }], ['plain', { language: 'en', look: 'plain' }]];
const WIDTHS = [1500, 960, 560];

/** Runs in the page: what is wrong with what is on the screen now. */
const LOOK = `(() => {
  const out = [], W = innerWidth, seen = new Set();
  const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getClientRects().length;
  const name = (e) => (e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' "' + (e.getAttribute('aria-label') || e.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 34) + '"');
  const say = (what, e) => { const k = what + name(e); if (!seen.has(k)) { seen.add(k); out.push(what + ': ' + name(e)); } };
  const scrolls = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true; } return false; };
  /** The part of it that can be seen: a list that scrolls hides the rest. */
  const part = (e) => { let { left, right, top, bottom } = e.getBoundingClientRect(); for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (s.overflowY !== 'visible' || s.overflowX !== 'visible') { const r = p.getBoundingClientRect(); left = Math.max(left, r.left); right = Math.min(right, r.right); top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); } } return { left, right, top, bottom }; };
  const all = [...document.querySelectorAll('body *')].filter((e) => !e.closest('svg, .context-menu, .sr-only, .skip-link, site-canvas, .toast, .dv-tab:not(.dv-active-tab)') && shown(e));
  for (const e of all) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || s.position === 'fixed') continue;
    const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (words && s.overflowX !== 'visible' && s.overflowX !== 'auto' && s.overflowX !== 'scroll' && e.scrollWidth > e.clientWidth + 2 && s.textOverflow !== 'ellipsis') say('cut at the side', e);
    if (words && e.tagName !== 'MD-ICON' && (s.overflowY === 'hidden' || s.overflowY === 'clip') && e.scrollHeight > e.clientHeight + 3 && s.webkitLineClamp === 'none') say('cut below', e);
    if ((words || e.matches('button, a[href], input, textarea, mr-select, md-switch, md-outlined-text-field')) && (r.right > W + 1 || r.left < -1) && !scrolls(e)) say('out of the window', e);
  }
  const press = all.filter((e) => !e.closest('.rail') && e.matches('button, a[href], input:not([type=file]), mr-select, md-switch, md-filled-button, md-outlined-button, md-text-button, md-icon-button') && !e.parentElement.closest('button, a[href], mr-select, md-outlined-text-field'));
  for (let i = 0; i < press.length; i++) { const a = part(press[i]); for (let j = i + 1; j < Math.min(press.length, i + 12); j++) { if (press[i].contains(press[j])) continue; const b = part(press[j]); const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 6 && h > 6 && getComputedStyle(press[i]).position !== 'fixed' && getComputedStyle(press[j]).position !== 'fixed') say('lies over ' + name(press[j]), press[i]); } }
  if (document.documentElement.scrollWidth > W + 1) out.push('the whole window scrolls sideways');
  return out.slice(0, 12);
})()`;

const found = {}; let count = 0;
async function walk([look, o], at) {
  const work = mkdtempSync(join(tmpdir(), 'mhf-layout-')), hub = createFakeHub(), base = await hub.listen(), port = 9800 + at * 50 + Math.floor(Math.random() * 45);
  writeSessions(join(work, 'profile', 'coding'));
  const app = spawn(createRequire(join(root, 'package.json'))('electron'), ['--no-sandbox', `--remote-debugging-port=${port}`, '.'], { cwd: join(root, 'desktop'), stdio: 'ignore', env: { ...process.env, CODEX_HOME: join(work, 'codex'), XDG_CONFIG_HOME: join(work, 'config'), MHF_PROFILE: join(work, 'profile'), HF_ENDPOINT: base, HF_TEST_HOST: base, HF_HOME: join(work, 'hf'), HF_TOKEN: '', NO_PROXY: '127.0.0.1,localhost' } });
  try {
    let page;
    for (let i = 0; i < 120 && !page; i++) { page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.url.startsWith('app://ui')), () => undefined); if (!page) await wait(250); }
    if (!page) throw new Error('The app did not open.');
    const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(); let n = 0;
    await new Promise((r) => { ws.onopen = r; });
    ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
    const send = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
    await wait(1200);
    await js(`localStorage.setItem('${SETTINGS}', JSON.stringify({ ...JSON.parse(localStorage.getItem('${SETTINGS}') || '{}'), onboarded: true, tourDone: true, reducedMotion: 'on', ...${JSON.stringify(o)} })); setTimeout(() => location.reload(), 0)`);
    await wait(2500);
    // Anything the page policy stops is a part of the app that silently does not work.
    await js(`window.__stopped = []; addEventListener('securitypolicyviolation', (e) => window.__stopped.push(e.effectiveDirective + ' ' + e.blockedURI.slice(0, 80)))`);
    for (const address of pages) {
      await js(`location.hash = '#/${address}'`);
      await wait(address.startsWith('tools/') ? 450 : 260);
      for (const width of WIDTHS) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 950, deviceScaleFactor: 1, mobile: false });
        count++;
        // What moves into place is not a fault: only what is still there when all has settled counts.
        let bad = [];
        for (let i = 0; i < 25; i++) { await wait(i ? 200 : 120); const now = await js(LOOK); bad = i ? bad.filter((x) => now.includes(x)) : now; if (!bad.length) break; }
        // Which way the bar of tabs stands says why its open tab is out of sight.
        if (bad.some((x) => x.includes('mr-tab-title'))) console.log(`tabs at ${address} ${width} ${look}: ${await js(`[...document.querySelectorAll('.dv-tabs-container')].map((b) => { const a = b.querySelector('.dv-active-tab'), r = a?.getBoundingClientRect(), q = b.getBoundingClientRect(); return JSON.stringify({ tab: r && [r.left | 0, r.right | 0], bar: [q.left | 0, q.right | 0], scroll: b.scrollLeft | 0, most: b.scrollWidth - b.clientWidth, tabs: b.children.length, shown: b.checkVisibility() }); }).join(' ')`)}`);
        for (const x of bad) (found[x] ??= []).push(`${address} ${width} ${look}`);
      }
      for (const x of await js('window.__stopped.splice(0)')) (found[`stopped by the page policy: ${x}`] ??= []).push(`${address} ${look}`);
    }
  } finally { app.kill(); if (process.platform !== 'win32') app.kill('SIGKILL'); await hub.close?.(); await wait(400); await clear(work); }
}
const at = LOOKS.findIndex(([n]) => n === process.argv[2]);
if (at < 0) throw new Error('Say which look: English, Cantonese or plain.');
await walk(LOOKS[at], at);
const all = Object.entries(found).sort((a, b) => b[1].length - a[1].length);
for (const [what, where] of all) console.log(`${String(where.length).padStart(4)}  ${what}   [${where.slice(0, 2).join('; ')}]`);
console.log(`${count} views looked at, ${all.length} things to mend.`);
if (process.env.LAYOUT_OUT) writeFileSync(process.env.LAYOUT_OUT, JSON.stringify(found, null, 1));
process.exit(all.length ? 1 : 0);
