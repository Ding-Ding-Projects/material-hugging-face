// Takes the pictures and the short recording shown in the README, from the real app in a window of its
// own, against the made-up Hub of the tests. Needs ffmpeg, and on Linux a display such as xvfb-run gives.
//   npm run build:ui && xvfb-run -a -s "-screen 0 1500x1000x24" node scripts/take-pictures.mjs
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeHub } from '../desktop/test/fake-hub.mjs';
import { startRegistry } from '../desktop/test/fake-registry.mjs';
import { writeSessions } from '../desktop/test/fake-coding.mjs';
import { createManager } from '../desktop/src/local/minecraft/manager.mjs';

/** The browser's own helpers go on writing for a moment after it ended, so its throwaway folder is tried again. */
const clear = async (dir) => { for (let i = 0; i < 20; i++) { try { return rmSync(dir, { recursive: true, force: true }); } catch { await wait(300); } } console.log(`${dir} could not be cleared.`); };
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'docs', 'pictures');
const only = process.argv.slice(2);
const work = mkdtempSync(join(tmpdir(), 'mhf-pictures-'));
/** Whether one of these was asked for; with no names given, all are. */
const need = (...names) => !only.length || names.some((n) => only.includes(n));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SETTINGS = 'material-hugging-face.settings.v1';
const registry = await startRegistry(), hub = createFakeHub(), base = await hub.listen(), port = 9300 + Math.floor(Math.random() * 500);
// A made-up session of a coding agent, where the app looks for them.
const home = join(work, 'home'), agent = join(home, '.claude', 'projects', 'menu');
mkdirSync(agent, { recursive: true });
const line = (type, minute, content) => JSON.stringify({ type, timestamp: `2026-12-26T10:0${minute}:00Z`, message: { role: type, ...(type === 'assistant' ? { model: 'demo-model' } : {}), content } });
writeFileSync(join(agent, 'one.jsonl'), [line('user', 2, 'The caption script skips every fourth picture. Find out why.'), line('assistant', 2, [{ type: 'thinking', thinking: 'The batch size is 4 and the last item may be dropped.' }, { type: 'tool_use', id: '1', name: 'Read', input: { file_path: 'captions/caption.py' } }]), line('user', 3, [{ type: 'tool_result', tool_use_id: '1', content: 'for i in range(0, len(rows), 4):\n    batch = rows[i:i + 3]' }]), line('assistant', 3, [{ type: 'tool_use', id: '2', name: 'Edit', input: { old: 'i + 3', new: 'i + 4' } }]), line('user', 4, [{ type: 'tool_result', tool_use_id: '2', content: 'Done' }]), line('assistant', 5, [{ type: 'text', text: 'Each slice ended one row early. It is **fixed**, and 12 tests pass.' }])].join('\n'));
writeFileSync(join(agent, 'two.jsonl'), [line('user', 1, 'Trim the training data'), line('assistant', 2, [{ type: 'text', text: 'Done.' }])].join('\n'));
// Made-up use of the last days for the AI plan.
mkdirSync(join(work, 'profile'), { recursive: true });
{ const now = Date.now(), H = 3_600_000, use = Array.from({ length: 9 }, (_, i) => ({ at: now - i * 0.25 * H, ms: 40_000, kind: i % 4 === 3 ? 'app' : 'chat', name: 'tiny/chat-7b', model: 'tiny/chat-7b', in: 21_000 + i * 900, out: 4200 + i * 310, cpu: 150, gpu: 0 }));
  writeFileSync(join(join(work, 'profile'), 'ai-plan.json'), JSON.stringify({ v: 1, plan: 'steady', five: { at: now - 2.4 * H, cpu: 3100, gpu: 0 }, week: { at: now - 50 * H, cpu: 21_000, gpu: 0 }, list: use })); }
writeSessions(join(work, 'profile', 'coding'));
// Two made-up servers that were never started: nothing of the game is fetched and no licence is accepted.
for (const more of [{ name: 'Tea house', version: '1.21.4' }, { name: 'Building club', version: '1.21.4', where: 'docker', port: 25570 }]) await createManager({ dir: join(work, 'mc'), fetcher: async () => { throw new Error('no network'); } }).action({ op: 'mc-create', ...more });
const app = spawn(createRequire(join(root, 'package.json'))('electron'), ['--no-sandbox', `--remote-debugging-port=${port}`, '.'], { cwd: join(root, 'desktop'), stdio: 'ignore', env: { ...process.env, CODEX_HOME: join(work, 'codex'), XDG_CONFIG_HOME: join(work, 'config'), MHF_IMAGE_REGISTRY: registry.base, MHF_IMAGE_HUB: registry.base, HOME: home, USERPROFILE: home, MHF_PROFILE: join(work, 'profile'), HF_TEST_HOST: base, HF_HOME: join(work, 'hf'), HF_TOKEN: hub.TOKEN, MINECRAFT_DIR: join(work, 'mc') } });

async function connect(address) {
  for (let i = 0; i < 80; i++) {
    const page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.url.startsWith(address)), () => undefined);
    if (page) {
      let n = 0;
      const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map();
      await new Promise((r) => { ws.onopen = r; });
      ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
      const send = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
      const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? expression); return r.result.result.value; };
      return { send, js };
    }
    await wait(250);
  }
  throw new Error('The app did not open.');
}
let send, js;
const set = async (o) => { await js(`(()=>{const s=JSON.parse(localStorage.getItem('${SETTINGS}')||'{}');Object.assign(s,${JSON.stringify(o)});localStorage.setItem('${SETTINGS}',JSON.stringify(s));setTimeout(()=>location.reload(),20)})()`); await wait(2500); };
const go = async (address, ms = 1500) => { await js(`location.hash='#/${address}'`); await wait(ms); };
const shape = (width, height, deviceScaleFactor = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
const png = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64');
const taken = [];
async function picture(name) {
  if (!need(name)) return;
  const from = join(work, 'one.png');
  writeFileSync(from, await png());
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', from, '-c:v', 'libwebp', '-quality', '82', join(out, `${name}.webp`)]);
  taken.push(name);
}
const say = async (text, letter = 0) => {
  await js(`(async()=>{const a=document.querySelector('.c-box textarea');a.focus();for(const c of ${letter ? `[...${JSON.stringify(text)}]` : `[${JSON.stringify(text)}]`}){a.value+=c;a.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,${letter}))}})()`);
  await wait(150);
  await js(`document.querySelector('.c-box textarea').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))`);
};

async function film(name, steps) {
  if (!need(name)) return;
  const dir = join(work, 'film'); mkdirSync(dir);
  let on = true; const frames = [];
  const camera = (async () => { while (on) { const at = Date.now(); const f = join(dir, `${String(frames.length).padStart(5, '0')}.png`); writeFileSync(f, await png()); frames.push([f, at]); await wait(Math.max(0, 100 - (Date.now() - at))); } })();
  await steps(); on = false; await camera;
  const list = frames.map(([f, at], i) => `file '${f}'\nduration ${(((frames[i + 1]?.[1] ?? at + 1500) - at) / 1000).toFixed(3)}`).join('\n');
  writeFileSync(join(dir, 'list.txt'), `${list}\nfile '${frames.at(-1)[0]}'\n`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=8,scale=900:-1:flags=lanczos', '-c:v', 'libwebp_anim', '-quality', '62', '-compression_level', '6', '-loop', '0', join(out, `${name}.webp`)]);
  taken.push(name);
}

try {
  mkdirSync(out, { recursive: true });
  ({ send, js } = await connect('app://ui')); await wait(1500);
  await shape(1280, 820);
  await set({ onboarded: true, tourDone: true, theme: 'light', look: 'modern', glass: 'little', language: 'en' });
  // The made-up account of the tests, given the way a person gives theirs: in the app's own window for it.
  await js('void materialHuggingFace.hub.addAccount(); 1');
  await (await connect('app://prompt')).js(`setTimeout(()=>{const i=document.querySelector('input');i.value='${hub.TOKEN}';document.querySelector('form').requestSubmit()},300); 1`);
  await wait(1800);
  for (const [name, address] of [['home', 'home'], ['models', 'hub/models'], ['model', 'repo/model/tiny%2Fchat-7b'], ['files', 'repo/model/tiny%2Fchat-7b/files'], ['rows', 'repo/dataset/tiny%2Fquestions/viewer'], ['jobs', 'compute/jobs'], ['training', 'train'], ['actions', 'actions/repo.create'], ['configuration', 'config'], ['settings', 'settings/appearance'], ['converter', 'tools/converter'],
    ['agents', 'agents'], ['commands', 'commands/upload'], ['evaluation', 'evaluate/own'], ['organization', 'org/tiny'], ['publish', 'publish'], ['training-guide', 'train/guide/where'], ['locks', 'locks'], ['help', 'help']]) { if (!need(name)) continue; await go(address, 2000); await picture(name); }
  if (need('formatted-text')) { await go('repo/model/tiny%2Fchat-7b/community/1', 3500); await js(`document.querySelector('rich-text').value='## It works\\n\\nTried it with **long texts** on a small card:\\n\\n- 4-bit, about 5 GB\\n- see [the notes](https://huggingface.co/docs)\\n\\n| Text | Time |\\n| --- | --- |\\n| short | 1 s |\\n| long | 9 s |'`); await wait(900); await js(`document.querySelector('rich-text').scrollIntoView({ block: 'end' })`); await wait(500); await picture('formatted-text'); }
  const press = (words) => js(`[...document.querySelectorAll('button,a,md-filled-button,md-filled-tonal-button')].find((b) => b.checkVisibility() && b.textContent.includes(${JSON.stringify(words)}))?.click()`);
  if (need('sessions')) { await go('agents/sessions', 1500); await press('Look on this computer'); await wait(1200); await press('The caption script'); await wait(900); await picture('sessions'); }
  // A download that is under way is worth more than an empty list.
  if (need('downloads')) { await js(`materialHuggingFace.hub.download({ repo: 'tiny/chat-7b' }); 1`).catch(() => {}); await go('local/downloads', 2600); await picture('downloads'); }
  if (need('right-now')) { hub.state.slow = 700; await js(`materialHuggingFace.hub.download({ repo: 'tiny/painter' }); 1`).catch(() => {}); await go('activity', 7500); await picture('right-now'); hub.state.slow = 0; }
  // A backup that is done, made with a password nobody needs again, to a stand-in for Docker Hub.
  if (need('backups')) {
    const form = async (id, fill) => { for (let i = 0; i < 40; i++) { const w = await connect('app://prompt').catch(() => undefined); if (w && await w.js(`!!document.getElementById('${id}')`).catch(() => false)) { await w.js(fill).catch(() => {}); return; } await wait(250); } };
    await js(`(async () => { const h = materialHuggingFace.hub; for (const repo of ['tiny/chat-7b', 'tiny/painter']) await h.download({ repo }); })()`); await wait(6000); await go('local/backups', 2000);
    await press('Back up'); await wait(700); await press('Sign in and pick a password'); await form('user', `document.getElementById('user').value='${registry.user}';document.getElementById('token').value='${registry.token}';document.getElementById('form').requestSubmit()`);
    await wait(1500); await form('help', `document.getElementById('help').click();document.getElementById('form').requestSubmit()`); await wait(9000); await js('document.activeElement?.blur()'); await picture('backups');
  }
  // The meters of the AI plan, partly used by made-up chats.
  if (need('ai-plan')) { await js(`(async () => { const run = (op, more = {}) => materialHuggingFace.bridge.run({ op, ...more }); await run('plan-set', { set: { plan: 'steady' } }); await run('plan-top', { usd: 20 }); })()`); await go('local/plan', 2500); await js('document.activeElement?.blur()'); await picture('ai-plan'); }
  if (need('coding')) { await go('code/s-0000000000a1', 2200); await js(`document.querySelector('.cd-page').scrollIntoView()`); await wait(500); await picture('coding'); }
  if (need('web-control')) { await go('local/web', 1800); await picture('web-control'); }
  if (need('coding-film')) { await go('code/s-0000000000a1/watch', 1500); await js(`(()=>{const f=document.querySelector('.film');const k=(x)=>f.dispatchEvent(new KeyboardEvent('keydown',{key:x,bubbles:true}));k('Home');for(let i=0;i<6;i++)k('ArrowRight')})()`); await wait(3700); await js(`document.querySelector('.film-strip button, .film-strip md-icon-button').click()`); await wait(700); await picture('coding-film'); }
  if (need('coding-settings')) { await go('code/settings', 3000); await js(`[...document.querySelectorAll('.cd-sets nav a')][1].click()`); await wait(600); await js(`(()=>{const s=document.querySelector('mr-select[name="Who answers its questions"]');s.value='user';s.dispatchEvent(new Event('change'))})()`); await wait(900); await picture('coding-settings'); }
  if (need('codex-resets')) { await set({ resets: { read: true, notify: false, kinds: ['reset', 'banked'], showFive: true, showWeek: true, five: Date.now() + 1.9 * 3.6e6, fiveSet: Date.now(), week: Date.now() + 61 * 3.6e6, weekSet: Date.now() } }); await go('resets', 2500); await picture('codex-resets'); }
  if (need('web-builder')) { await go('tools/web', 1500); await js(`[...document.querySelectorAll('md-filled-button')].find((b) => b.textContent.includes('Start')).click()`); await wait(2600);
    await js(`document.querySelector('site-canvas').shadowRoot.querySelector('.k-heading h1').click()`); await wait(500); await picture('web-builder'); }
  // The questions and lists that open over a page.
  if (need('search-everything')) { await go('home', 1200); await js(`document.querySelector('.palette-btn').click()`); await wait(700); await js(`(()=>{const b=document.getElementById('palette-input'),i=b.shadowRoot?.querySelector('input')??b;i.value='theme';i.dispatchEvent(new Event('input',{bubbles:true,composed:true}))})()`); await wait(900); await picture('search-everything'); await js(`document.querySelector('.palette .search-row ~ button, .palette .sheet-head > button:last-child, .palette [aria-label=Close]')?.click()`); await wait(400); }
  if (need('choose-from-list')) { await go('hub/models', 1800); await js(`(()=>{const all=(r)=>[...r.querySelectorAll('*')].flatMap((e)=>[e,...(e.shadowRoot?all(e.shadowRoot):[])]);all(document).find((e)=>e.matches('button.trigger')&&e.checkVisibility())?.click()})()`); await wait(700); await picture('choose-from-list'); await go('home', 600); }
  for (const [name, address] of [['requests', 'tools/api'], ['patterns', 'tools/regex'], ['colours', 'tools/colour'], ['minecraft', 'tools/servers']]) { if (!need(name)) continue; await go(address, 2200); await picture(name); }
  if (need('chat')) { await go('chat/new'); await say('Hello there, who are you?'); await wait(3000); await say('Show me a short Python loop'); await wait(4000); await picture('chat'); }
  if (need('home-dark', 'models-dark')) { await set({ theme: 'dark' }); await go('home', 2000); await picture('home-dark'); await go('hub/models', 2000); await picture('models-dark'); }
  if (need('narrow')) { await shape(440, 860); await go('hub/models', 1800); await picture('narrow'); await shape(1280, 820); }
  if (need('cantonese')) { await set({ theme: 'light', language: 'yue' }); await go('home', 2000); await picture('cantonese'); }
  if (need('plain')) { await set({ look: 'plain', theme: 'light', language: 'en' }); await go('hub/models', 2000); await picture('plain'); }
  if (need('tour')) { await set({ look: 'modern', theme: 'light', language: 'en' }); await go('home', 1800); }
  await film('tour', async () => {
    await wait(900); await go('hub/models', 1800); await go('repo/model/tiny%2Fchat-7b', 2200); await go('repo/dataset/tiny%2Fquestions/viewer', 2200);
    await go('chat/new', 900); await say('Show me a short Python loop', 45); await wait(4500); await go('compute/jobs', 1800); await go('home', 1200);
  });
  const file = join(out, 'about.json'), sum = (f) => createHash('sha256').update(readFileSync(join(out, f))).digest('hex');
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  writeFileSync(file, `${JSON.stringify({ about: 'Taken from the real app by scripts/take-pictures.mjs, against the made-up Hub of the tests. No real account, model or person is shown.', commit, changedSince: execFileSync('git', ['status', '--porcelain', 'ui', 'desktop'], { cwd: root, encoding: 'utf8' }).trim() !== '', pictures: Object.fromEntries(readdirSync(out).filter((f) => f.endsWith('.webp')).sort().map((f) => [f, sum(f)])) }, null, 1)}\n`);
  console.log(`${taken.length} pictures: ${taken.join(', ')}`);
} finally { app.kill(); registry.close(); await wait(500); await clear(work); }
process.exit(0);
