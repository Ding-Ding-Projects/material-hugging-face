// The browser extension in a real Chromium: it loads, its menus are there, its window opens, and a
// download from huggingface.co is taken over once that is turned on. Give the browser's path.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), profile = mkdtempSync(join(tmpdir(), 'mhf-ext-')), port = 9444;
const browser = spawn(process.argv[2], [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, `--load-extension=${resolve('browser-extension')}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', '--no-sandbox', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let said = ''; browser.stderr.on('data', (d) => { said = (said + d).slice(-3000); });
const targets = () => fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json(), () => []);
async function connect(t) {
  const ws = new WebSocket(t.webSocketDebuggerUrl), waiting = new Map(); let n = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('the browser did not let the check in')); setTimeout(() => no(new Error('the browser did not answer')), 15_000).unref(); });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  const send = (method, params = {}) => new Promise((r, no) => { const id = ++n; waiting.set(id, r); setTimeout(() => no(new Error(`no answer to ${method} ${String(params.expression ?? '').slice(0, 80)}`)), 25_000).unref(); ws.send(JSON.stringify({ id, method, params })); });
  return { send, js: async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.error || r.result.exceptionDetails) throw new Error(r.error?.message ?? r.result.exceptionDetails.exception?.description); return r.result.result.value; } };
}
let bad = 0;
const step = async (what, f) => { try { const r = await f(); console.log(`ok   ${what}${typeof r === 'string' || Array.isArray(r) ? ` (${r})` : ''}`); return r; } catch (e) { bad++; console.log(`FAIL ${what}: ${e.message}`); } };
const until = async (f, why) => { for (let i = 0; i < 80; i++) { const r = await f(); if (r) return r; await wait(250); } throw new Error(why); };
try {
  const worker = await step('the browser loads it', async () => { const t = await until(async () => (await targets()).find((x) => x.type === 'service_worker' && x.url.endsWith('/background.js')), `it did not start. ${said.slice(-600)}`); globalThis.id = new URL(t.url).host; return t; });
  // The extension's own page may use everything its worker may, and answers more readily.
  const w = await step('its window opens', async () => {
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?chrome-extension://${globalThis.id}/popup.html`, { method: 'PUT', signal: AbortSignal.timeout(10_000) })).json();
    const p = await connect(t); await wait(1200);
    if (!(await p.js(`!!document.querySelector('#capture')`))) throw new Error(`it shows ${(await p.js('location.href + " " + document.body.innerText')).slice(0, 200)}`);
    return p;
  });
  if (!w) throw new Error('nothing more can be checked without it');
  await step('both menu lines are there', () => w.js(`Promise.all(['link', 'page'].map((i) => new Promise((ok, no) => chrome.contextMenus.update(i, {}, () => (chrome.runtime.lastError ? no(new Error(chrome.runtime.lastError.message)) : ok(i))))))`));
  const get = (file) => w.js(`chrome.downloads.download({ url: 'https://huggingface.co/openai-community/gpt2/resolve/main/${file}' })`);
  await step('a normal download is left alone', async () => { await get('config.json'); return until(() => w.js('chrome.downloads.search({}).then((l) => l.find((d) => d.state === "complete")?.url)'), 'it did not finish'); });
  await step('taking over is turned on and kept', async () => { await w.js(`document.querySelector('#capture').click()`); return until(() => w.js(`chrome.storage.local.get('capture').then((s) => s.capture)`), 'it was not kept'); });
  await step('the next download is taken from the browser', async () => {
    await w.js(`globalThis.gone = []; chrome.downloads.onErased.addListener((id) => gone.push(id)); 1`);
    const id = await get('model.safetensors');
    await until(() => w.js(`gone.includes(${id})`), 'the browser kept it');
    return w.js(`import('./link.js').then((m) => m.linkFor('https://huggingface.co/openai-community/gpt2/resolve/main/model.safetensors').link)`);
  });
} catch (e) { bad++; console.log(`FAIL ${what}: ${e.message}`); } };
const until = async (f, why) => { for (let i = 0; i < 80; i++) { const r = await f(); if (r) return r; await wait(250); } throw new Error(why); };
try {
  const worker = await step('the browser loads it', async () => { const t = await until(async () => (await targets()).find((x) => x.type === 'service_worker' && x.url.endsWith('/background.js')), `it did not start. ${said.slice(-600)}`); globalThis.id = new URL(t.url).host; return t; });
  const w = await connect(worker);
  await step('both menu lines are there', async () => { await wait(500); await w.js(`Promise.all(['link', 'page'].map((i) => new Promise((ok, no) => chrome.contextMenus.update(i, {}, () => (chrome.runtime.lastError ? no(new Error(chrome.runtime.lastError.message)) : ok())))))`); });
  await step('a normal download is left alone', async () => {
    await w.js(`chrome.downloads.download({ url: 'https://huggingface.co/openai-community/gpt2/resolve/main/config.json' })`);
    return until(async () => (await w.js('chrome.downloads.search({}).then((l) => l.filter((d) => d.state === "complete").length)')) === 1 && 'complete', 'it did not finish');
  });
  await step('its window opens and turns taking over on', async () => {
    const page = (await targets()).find((x) => x.type === 'page'), p = await connect(page);
    await p.send('Page.navigate', { url: `chrome-extension://${globalThis.id}/popup.html` }); await wait(1200);
    const words = await p.js('document.body.innerText'); if (!words.trim()) throw new Error('it is empty');
    await p.js(`document.querySelector('input[type=checkbox]').click()`); await wait(400);
    if (!(await w.js(`chrome.storage.local.get('capture').then((s) => s.capture)`))) throw new Error('it was not kept');
    return words.replace(/\s+/g, ' ').slice(0, 90);
  });
  await step('a download is handed to the app', async () => {
    await w.js(`globalThis.sent = []; const was = chrome.tabs.update; chrome.tabs.update = (i, o) => { sent.push(o.url); return Promise.resolve(); }; const make = chrome.tabs.create; chrome.tabs.create = (o) => { sent.push(o.url); return Promise.resolve(); }; chrome.downloads.download({ url: 'https://huggingface.co/openai-community/gpt2/resolve/main/model.safetensors' })`);
    const link = await until(() => w.js('sent[0]'), 'nothing was handed over');
    if (!link.startsWith('material-hugging-face://download?') || !link.includes('gpt2')) throw new Error(link);
    if ((await w.js(`chrome.downloads.search({ state: 'in_progress' }).then((l) => l.length)`)) !== 0) throw new Error('the browser goes on downloading it');
    return link;
  });
} catch (e) { bad++; console.log(`FAIL ${e.message}\n${said.slice(-800)}`); } finally { browser.kill('SIGKILL'); await wait(500); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); }
process.exit(bad ? 1 : 0);
