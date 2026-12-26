// Starts a built app with a throwaway profile and no network account, waits until its first page has
// really been drawn, then closes it. A package that opens to an empty window fails here.
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const exe = resolve(process.argv[2]);
const dir = await mkdtemp(join(tmpdir(), 'mhf-start-'));
const port = 9333;
const app = spawn(exe, [`--remote-debugging-port=${port}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], { env: { ...process.env, MHF_PROFILE: dir, HF_HOME: join(dir, 'hf') }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '', ended;
app.stdout.on('data', (d) => { log += d; }); app.stderr.on('data', (d) => { log += d; }); app.on('exit', (c) => { ended = c ?? 'signal'; });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function read() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = list.find((x) => x.type === 'page' && x.url.startsWith('app://ui'));
  if (!page) return '';
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const answer = new Promise((r) => { ws.onmessage = (e) => r(JSON.parse(e.data)); });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { returnByValue: true, expression: "JSON.stringify({ words: document.body.innerText.length, frame: !!document.querySelector('.app'), bridge: !!globalThis.materialHuggingFace?.hub, broken: document.querySelectorAll('.error-panel').length })" } }));
  const r = await answer; ws.close();
  return r.result.result.value;
}
let seen = '';
for (let i = 0; i < 120 && ended === undefined; i++) {
  await wait(500);
  seen = await read().catch(() => '');
  const s = seen && JSON.parse(seen);
  if (s && s.frame && s.bridge && s.words > 100) { console.log(`The app opened: ${seen}`); app.kill(); await wait(500); process.exit(0); }
}
console.error(`The app did not open. ${ended === undefined ? 'It is still running.' : `It ended with ${ended}.`} Last seen: ${seen || 'nothing'}\n${log.slice(-3000)}`);
app.kill();
process.exit(1);
