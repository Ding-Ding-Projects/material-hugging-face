// Puts every design beside the screen of the running app that follows it, as one page to look through.
// The app talks to the made-up Hub of the tests, so what is written on the screens is not the same.
//   npm run build:ui && xvfb-run -a -s "-screen 0 1700x1400x24" node scripts/compare-designs.mjs out [board ...]
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeHub } from '../desktop/test/fake-hub.mjs';

/** The browser's own helpers go on writing for a moment after it ended, so its throwaway folder is tried again. */
const clear = async (dir) => { for (let i = 0; i < 20; i++) { try { return rmSync(dir, { recursive: true, force: true }); } catch { await wait(300); } } console.log(`${dir} could not be cleared.`); };
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = resolve(process.argv[2] ?? 'comparison'), only = process.argv.slice(3);
const boards = Object.entries(JSON.parse(readFileSync(join(root, 'docs', 'design-parity.json'), 'utf8')).boards).filter(([k]) => !only.length || only.includes(k));
const SETTINGS = 'material-hugging-face.settings.v1', wait = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });

async function walk(part, list) {
  const work = mkdtempSync(join(tmpdir(), 'mhf-compare-')), hub = createFakeHub(), base = await hub.listen(), port = 9850 + part * 20 + Math.floor(Math.random() * 20);
  const app = spawn(createRequire(join(root, 'package.json'))('electron'), ['--no-sandbox', `--remote-debugging-port=${port}`, '.'], { cwd: join(root, 'desktop'), stdio: 'ignore', env: { ...process.env, MHF_PROFILE: join(work, 'profile'), HF_TEST_HOST: base, HF_HOME: join(work, 'hf'), HF_TOKEN: '', NO_PROXY: '127.0.0.1,localhost' } });
  const connect = async (address) => {
    for (let i = 0; i < 120; i++, await wait(250)) {
      const page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.url.startsWith(address)), () => undefined);
      if (!page) continue;
      const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(); let n = 0;
      await new Promise((r) => { ws.onopen = r; });
      ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
      const send = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
      return { send, js: async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? expression); return r.result.result.value; } };
    }
    throw new Error('The app did not open.');
  };
  try {
    const { send, js } = await connect('app://ui'); await wait(1200);
    const set = async (o) => { await js(`(()=>{const s=JSON.parse(localStorage.getItem('${SETTINGS}')||'{}');Object.assign(s,${JSON.stringify(o)});localStorage.setItem('${SETTINGS}',JSON.stringify(s));setTimeout(()=>location.reload(),20)})()`); await wait(2500); };
    await set({ onboarded: true, tourDone: true, theme: 'dark', look: 'modern', language: 'en' });
    // The made-up account of the tests, given the way a person gives theirs: in the app's own window for it.
    await js('void materialHuggingFace.hub.addAccount(); 1');
    await (await connect('app://prompt')).js(`setTimeout(()=>{const i=document.querySelector('input');i.value='${hub.TOKEN}';document.querySelector('form').requestSubmit()},300); 1`);
    await wait(1800);
    let look = 'modern';
    const steps = {
      say: async (text) => { await js(`(()=>{const t=document.querySelector('.c-box textarea');t.value=${JSON.stringify(text)};t.dispatchEvent(new Event('input',{bubbles:true}));t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))})()`); await wait(2500); },
      press: async (name) => { await js(`[...document.querySelectorAll('button,a,md-filled-button,md-filled-tonal-button,md-text-button,md-outlined-button')].find((e)=>e.checkVisibility()&&(e.textContent+(e.getAttribute('aria-label')??'')).includes(${JSON.stringify(name)}))?.click()`); await wait(900); },
      key: async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 10 }); await wait(700); },
    };
    for (const [k, b] of list) {
      if (b.look !== look) await set({ look: look = b.look });
      await send('Emulation.setDeviceMetricsOverride', { width: b.width, height: b.height, deviceScaleFactor: 1, mobile: false });
      await js(`location.hash='#/${b.screen}'`); await wait(1300);
      for (const s of b.steps ?? []) { const [, what, text] = /^(\w+):(.*)$/s.exec(s); await steps[what](text); }
      writeFileSync(join(out, `${k}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
      copyFileSync(join(root, 'design', 'preview', `${k}.svg`), join(out, `${k}.svg`));
      if (b.steps) await js(`document.querySelector('.scrim')?.remove();document.getElementById('app')?.removeAttribute('inert');location.hash='#/home';1`);
    }
  } finally { app.kill('SIGKILL'); await hub.close?.(); await wait(400); await clear(work); }
}
// Three apps at a time: the plain ones go last in their part, since a change of look opens the app again.
const parts = [[], [], []];
boards.sort((a, b) => a[1].look.localeCompare(b[1].look)).forEach((x, i) => parts[i % 3].push(x));
await Promise.all(parts.map((l, i) => (l.length ? walk(i, l) : undefined)));
const safe = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
writeFileSync(join(out, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Designs and screens</title><style>body{font:16px system-ui;margin:24px;background:#101817;color:#e4f0ed}section{margin:0 0 48px}div{display:grid;grid-template-columns:1fr 1fr;gap:16px}img{width:100%;border-radius:12px}</style><h1>Designs and screens</h1><p>Left the design, right the running app with the made-up Hub of the tests.</p>${boards.sort((a, b) => a[0].localeCompare(b[0])).map(([k, b]) => `<section><h2>${safe(b.title)}</h2><p>#/${safe(b.screen)}, ${b.width} by ${b.height}, ${b.look}. ${safe(b.differs ?? '')}</p><div><img loading="lazy" src="${k}.svg" alt="Design"><img loading="lazy" src="${k}.png" alt="Screen"></div></section>`).join('')}</html>\n`);
console.log(`${boards.length} designs beside their screens in ${out}`);
