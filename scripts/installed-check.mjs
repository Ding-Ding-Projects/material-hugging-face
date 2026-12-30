// Only for a throwaway Windows computer such as a GitHub Actions runner: installs the published
// version before the newest one, looks at what Setup did, lets the app update itself to the newest
// one, starts the portable version, and removes everything again.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (process.platform !== 'win32' || !process.env.GITHUB_ACTIONS) { console.error('This installs and removes the app, so it only runs on a GitHub Actions computer with Windows.'); process.exit(1); }
const REPO = 'Ding-Ding-Projects/material-hugging-face', headers = { 'user-agent': 'material-hugging-face-check', ...(process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) };
const home = join(process.env.LOCALAPPDATA, 'MaterialHuggingFace'), work = mkdtempSync(join(tmpdir(), 'mhf-installed-')), NAME = 'Material Hugging Face.exe', PORT = 9444;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const say = (ok, what, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? ` (${more})` : ''}`); if (!ok) bad++; return ok; };
async function until(fn, seconds) { for (let i = 0; i < seconds * 2; i++) { const v = await fn().catch(() => undefined); if (v) return v; await wait(500); } return undefined; }
const version = (tag) => /^desktop-v(\d+\.\d+\.\d+)-/.exec(tag)?.[1];
const folders = () => (existsSync(home) ? readdirSync(home).filter((n) => n.startsWith('app-')) : []);
const endApp = async () => { spawnSync('taskkill', ['/F', '/T', '/IM', NAME], { stdio: 'ignore' }); await wait(1500); };
const userPath = () => spawnSync('powershell.exe', ['-NoProfile', '-Command', "[Environment]::GetEnvironmentVariable('Path','User')"], { encoding: 'utf8' }).stdout.trim();

async function page() {
  const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(), p = l.find((x) => x.type === 'page' && x.url.startsWith('app://ui'));
  return p?.webSocketDebuggerUrl;
}
async function ask(expression, seconds = 600) {
  const ws = new WebSocket(await page()); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const r = await Promise.race([new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(e.data)); ws.onclose = () => ok({ gone: true }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); }), wait(seconds * 1000).then(() => ({ late: true }))]);
  ws.close(); return r.result?.result?.value ?? r;
}
/** One press of the real mouse or keyboard. */
async function hand(method, params) { const ws = new WebSocket(await page()); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); await new Promise((ok) => { ws.onmessage = ok; ws.onclose = ok; ws.send(JSON.stringify({ id: 1, method, params })); }); ws.close(); }
const drawn = () => until(async () => { const v = await ask("({ frame: !!document.querySelector('.app'), words: document.body.innerText.length, broken: document.querySelectorAll('.error-panel').length })", 10); return v?.frame && v.words > 100 ? v : undefined; }, 90);
const start = (file, args = [], shell = false) => spawn(file, [`--remote-debugging-port=${PORT}`, ...args], { env: { ...process.env, MHF_PROFILE: join(work, 'profile'), HF_HOME: join(work, 'hf') }, stdio: 'ignore', shell });
async function fetchTo(asset) { const r = await fetch(asset.browser_download_url, { headers: { 'user-agent': headers['user-agent'] } }); if (!r.ok) throw new Error(`${asset.name}: ${r.status}`); const f = join(work, asset.name); writeFileSync(f, Buffer.from(await r.arrayBuffer())); return f; }

/** What a person does first, by pressing the same buttons: chat with no account and no model, search, download, pause, close. */
async function firstUse() {
  const FIND = "const all = (r) => [...r.querySelectorAll('button, md-filled-button, md-filled-tonal-button, md-text-button, md-icon-button')], named = (e) => `${e.textContent} ${e.getAttribute('aria-label') ?? ''} ${e.title ?? ''}`;";
  const press = (re, root = 'document') => ask(`(() => { ${FIND} const x = all(${root} ?? document).find((e) => ${re}.test(named(e))); x?.click(); return !!x; })()`, 20);
  const sees = (js, seconds) => until(async () => { const v = await ask(js, 20); return v && !v.gone && !v.result ? v : undefined; }, seconds);
  const type = (id, text) => ask(`(() => { const i = document.querySelector(${JSON.stringify(id)}); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`, 20);
  await press(/Skip setup/); await wait(1500);
  // A menu and a dropdown list opened with the real mouse close with Escape.
  const spot = (js) => ask(`(() => { const r = (${js})?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; })()`, 20);
  const click = async ([x, y]) => { for (const type of ['mousePressed', 'mouseReleased']) await hand('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await wait(700); };
  const escape = async () => { for (const type of ['keyDown', 'keyUp']) await hand('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await wait(700); };
  for (const [what, hash, button, open] of [['a menu', '#/home', "document.querySelector('button.fab')", "document.querySelectorAll('.context-menu').length"], ['a dropdown list', '#/hub/models', "[...document.querySelectorAll('mr-select')].find((e) => { const r = e.getBoundingClientRect(); return r.width && r.y > 90 && r.bottom < innerHeight - 100; })", "document.querySelectorAll('mr-select[open]').length"]]) {
    await ask(`location.hash = '${hash}'; true`); await sees(`!!(${button})`, 30); await wait(1000); await click(await spot(button)); const was = await ask(open); await escape(); const now = await ask(open);
    say(was === 1 && now === 0, `${what} opened with the mouse closes with Escape`, `open ${was}, then ${now}`);
  }
  // Who answers can be chosen from a chat that was opened for one model, where nothing of the lists was loaded before.
  await ask("location.hash = '#/chat/new/Qwen%2FQwen3-0.6B'; true"); await sees("/Qwen3-0.6B/.test(document.querySelector('.view, main')?.innerText)", 30); await wait(1000); await press(/Qwen3-0\.6B[^]*keyboard_arrow_down/);
  say(!!(await sees("document.querySelectorAll('.c-who li').length > 3 && !document.querySelector('.sheet.wide [data-loading]')", 40)), 'the choice of who answers finishes loading'); await press(/Close|×/, "document.querySelector('.sheet-head')"); await wait(700); await press(/edit_square/); await wait(700);
  await ask("location.hash = '#/chat/new'; true"); await sees("!!document.querySelector('#chat-message')", 30);
  say(!!(await sees("/Get Qwen3 .* and chat/.test(document.body.innerText)", 60)), 'a chat with no account offers a model for this computer');
  await type('#chat-message', 'What is the capital of France? Answer in one short sentence.'); await wait(500); await press(/^\s*(send)?\s*Send\b/, "document.querySelector('.c-box')");
  say(!!(await sees("document.querySelectorAll('.c-who li').length > 3", 30)), 'pressing Send asks who should answer');
  await press(/Get it and chat: Qwen3 0.6B/);
  const said = await sees("(() => { const m = [...document.querySelectorAll('.c-msg:not(.me)')].at(-1), done = m?.getAttribute('aria-busy') === 'false'; return done ? { text: m.querySelector('.c-bub:not(.bad)')?.innerText ?? '', bad: m.querySelector('.bad')?.innerText ?? '' } : null; })()", 420);
  say(/paris/i.test(said?.text ?? ''), 'the model is fetched, started and answers', JSON.stringify(said ?? 'nothing in seven minutes'));
  // The AI plan: the answer was counted, an empty purse holds the next one back, and it goes out by itself later.
  const plan = (op, more = {}) => ask(`materialHuggingFace.bridge.run(${JSON.stringify({ op, ...more })}).then((r) => (r.ok ? JSON.parse(r.output) : { error: r.error }))`);
  const used = await until(async () => { const p = await plan('plan-now'); return p?.list?.[0]?.out > 0 ? p : undefined; }, 30), u = used?.list[0]; say(u?.in > 0 && used.five.cpu > 0, 'the AI plan counted the answer', JSON.stringify(u && { in: u.in, out: u.out, cpu: u.cpu, price: u.price?.model }));
  say(used?.prices.count > 20, 'and read the published prices', `${used?.prices.count} models`);
  await plan('plan-top', { to: 0 }); await type('#chat-message', 'And of Italy?'); await wait(500); await press(/^\s*(send)?\s*Send\b/, "document.querySelector('.c-box')");
  say(!!(await sees("/Your AI plan is resting/.test(document.querySelector('.c-thread, .c-page, main')?.innerText ?? document.body.innerText)", 40)), 'without play credits the next question waits'); await press(/Ask by itself then/);
  say(!!(await sees('/This answer waits for your AI plan/.test(document.body.innerText)', 15)), 'it can wait in line'); await plan('plan-top', { usd: 5 });
  const later = await sees("(() => { const m = [...document.querySelectorAll('.c-msg:not(.me)')].at(-1), t = m?.querySelector('.c-bub:not(.rest)')?.innerText; return m?.getAttribute('aria-busy') === 'false' && t && !/AI plan/.test(t) ? t : null; })()", 240); say(!!later, 'and goes out by itself once there are credits', String(later).slice(0, 120)); await plan('plan-set', { set: { credits: { on: false } } });
  // The Codex reset meter reads its real source once here.
  await ask("location.hash = '#/resets'; true"); const meter = await sees("(() => { const t = (q) => document.querySelector(q)?.textContent.trim() ?? ''; return t('#rs-last') && document.querySelectorAll('.rs-list li').length ? { last: t('#rs-last'), day: t('#rs-24'), two: t('#rs-48'), updates: document.querySelectorAll('.rs-list li').length, credit: !!document.querySelector('.rs-credit[href=\"https://codex-reset.com/\"]') } : null; })()", 45);
  say(!!meter?.credit, 'the Codex reset meter shows the last reset and the updates, and names their source', JSON.stringify(meter ?? await ask("document.querySelector('#rs-away')?.textContent.trim() ?? 'nothing'")));
  await ask("location.hash = '#/hub/models'; true"); await sees("document.querySelectorAll('.h-repo').length > 5", 60);
  for (const [words, want] of [['quen 3 8b', 'Qwen/Qwen3-8B'], ['https://huggingface.co/openai/gpt-oss-20b', 'openai/gpt-oss-20b']]) { await type('#hub-search', words); say(!!(await sees(`document.querySelector('.h-repo')?.dataset.key === ${JSON.stringify(`model/${want}`)}`, 30)), `searching for ${words} finds ${want} first`, await ask("document.querySelector('.h-repo')?.dataset.key")); }
  await type('#hub-search', 'Qwen/Qwen3-4B-GGUF'); await sees("document.querySelector('.h-repo')?.dataset.key === 'model/Qwen/Qwen3-4B-GGUF'", 30); await press(/Quick download: Qwen\/Qwen3-4B-GGUF/);
  say(!!(await sees("materialHuggingFace.hub.downloads().then((d) => d.list.some((x) => x.repo === 'Qwen/Qwen3-4B-GGUF' && x.state === 'running' && x.done > 5e7))", 90)), 'one press on a listing downloads the version that fits');
  await press(/Pause: Qwen\/Qwen3-4B-GGUF/, "document.querySelector('.work')");
  const held = "(() => { const w = document.querySelector('.work'); return !!w && /paused/.test(w.innerText) && /Qwen3-4B-GGUF/.test(w.innerText); })()"; say(!!(await sees(held, 20)), 'a paused download stays in the bar'); const was = await ask("materialHuggingFace.hub.downloads().then((d) => d.list.find((x) => x.repo === 'Qwen/Qwen3-4B-GGUF').done)");
  await endApp(); start(portable); await drawn(); say(!!(await sees(held, 40)), 'it is still there after the app was closed'); await press(/Go on: Qwen\/Qwen3-4B-GGUF/, "document.querySelector('.work')");
  say(!!(await sees(`materialHuggingFace.hub.downloads().then((d) => d.list.find((x) => x.repo === 'Qwen/Qwen3-4B-GGUF').done > ${was} + 3e7)`, 90)), 'and goes on from where it stopped', `${was} bytes`);
  await ask("location.hash = '#/hub/models'; true"); await sees("!!document.querySelector('#hub-search')", 30); await type('#hub-search', 'Qwen/Qwen3-8B'); await sees("document.querySelector('.h-repo')?.dataset.key === 'model/Qwen/Qwen3-8B'", 30); await press(/Choose size and version: Qwen\/Qwen3-8B$/);
  const sizes = await sees("(() => { const s = [...document.querySelectorAll('.h-size')].map((x) => x.textContent.trim()); return s.length > 2 ? s : null; })()", 40); say(sizes?.includes?.('4B'), 'the download sheet offers the other sizes of a model', String(sizes));
  await press(/See its versions: Qwen\/Qwen3-8B-GGUF/); const versions = await sees("(() => { const s = [...document.querySelectorAll('.h-pickrow strong')].map((x) => x.textContent.trim()); return s.includes('Q4_K_M') ? s : null; })()", 40); say(!!versions, 'and the versions packed for this computer', String(versions));
  await press(/Close|×/, "document.querySelector('.sheet-head')"); await ask("location.hash = '#/local/fits'; true");
  // A model whose files do not name how they are packed keeps its reckoned size, marked "about", so a few of those are right.
  const LOOK = "(() => { const g = (x) => +(document.querySelector(`[data-group=${x}] .badge`)?.textContent ?? 0), l = [...document.querySelectorAll('[data-group] .h-stats small')].slice(0, 30); return { at: location.hash, pc: document.querySelector('#fits-pc')?.textContent, well: g('well'), push: g('push'), reading: !!document.querySelector('.h-fit') && /Read \\d+ of/.test(document.body.innerText), reckoned: l.filter((e) => /about/.test(e.textContent)).length, of: l.length, wrong: document.querySelector('.error-panel pre')?.textContent, first: [...document.querySelectorAll('[data-group=well] .h-repo strong')].slice(0, 5).map((e) => e.textContent) }; })()";
  const fits = await until(async () => { const v = await ask(LOOK, 20); return v?.well > 20 && v.push > 20 && !v.reading && v.reckoned <= 6 ? v : undefined; }, 180); say(!!fits, 'the page of what runs here fills both groups from the real sizes', JSON.stringify(fits ?? await ask(LOOK, 20)));
}
const all = (await (await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, { headers })).json()).filter((r) => version(r.tag_name) && !r.draft && !r.prerelease).sort((a, b) => version(b.tag_name).localeCompare(version(a.tag_name), undefined, { numeric: true }));
const [next, before] = all;
console.log(`Newest: ${next.tag_name}. Installing first: ${before.tag_name}.`);
const setup = await fetchTo(before.assets.find((a) => a.name.endsWith('Setup.exe')));
const code = await new Promise((r) => { const c = spawn(setup, ['--silent'], { stdio: 'ignore' }); c.on('close', r); c.on('error', () => r(-1)); });
say(code === 0, 'Setup ends without a mistake', `code ${code}`);
say(!!(await until(async () => folders().includes(`app-${version(before.tag_name)}`), 60)), 'the older version is installed', folders().join(', '));
const bin = join(home, 'bin'), command = join(bin, 'material-hugging-face.cmd');
say(!!(await until(async () => existsSync(command), 60)), 'the command exists');
say(!!(await until(async () => userPath().toLowerCase().includes(bin.toLowerCase()), 60)), 'the command is on PATH');
say(existsSync(join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs')) && spawnSync('powershell.exe', ['-NoProfile', '-Command', "@(Get-ChildItem \"$env:APPDATA\\Microsoft\\Windows\\Start Menu\" -Recurse -Filter '*Hugging Face*.lnk').Count"], { encoding: 'utf8' }).stdout.trim() !== '0', 'the Start menu has a shortcut');
const linked = () => spawnSync('reg', ['query', 'HKCU\\Software\\Classes\\material-hugging-face\\shell\\open\\command', '/ve'], { encoding: 'utf8' }).stdout;
if (/^0\.1\.([4-9]\d|\d{3,})$/.test(version(before.tag_name))) say(!!(await until(async () => linked().includes(NAME), 30)), 'links from the browser extension open the app');
await endApp();
// A window opened after Setup gets the PATH that is stored now.
process.env.Path = `${userPath()};${process.env.Path}`;
start('material-hugging-face', [], true);
const seen = await drawn();
say(!!seen, 'typing the command opens the installed app', JSON.stringify(seen));
if (seen) {
  const status = await ask('materialHuggingFace.updates.status()'); say(status?.version === version(before.tag_name) && status.canInstall, 'it knows that it can update itself', JSON.stringify(status));
  const got = await ask(`materialHuggingFace.updates.download(${JSON.stringify(next.tag_name)})`); say(got?.ok === true, 'it fetches and checks the newest version', JSON.stringify(got));
  if (got?.ok) {
    const began = await ask('materialHuggingFace.updates.restart()', 180); console.log(`     asked to install it: ${JSON.stringify(began)}`);
    const there = say(!!(await until(async () => folders().includes(`app-${version(next.tag_name)}`), 120)), 'the newest version is installed by the app itself', folders().join(', '));
    if (!there) for (const f of [join(home, 'SquirrelSetup.log'), join(home, 'SquirrelUpdate.log'), join(home, 'Squirrel-Update.log'), join(process.env.LOCALAPPDATA, 'SquirrelTemp', 'SquirrelSetup.log'), join(process.env.LOCALAPPDATA, 'SquirrelTemp', 'Squirrel-Update.log')]) if (existsSync(f)) console.log(`--- ${f}\n${readFileSync(f, 'utf8').split('\n').slice(-40).join('\n')}`);
    await wait(8000); await endApp();
    start('material-hugging-face', [], true); const now = await drawn(); say(!!now, 'the command opens the newest version', JSON.stringify(now));
    const s = now && await ask('materialHuggingFace.updates.status()'); say(s?.version === version(next.tag_name), 'it says the newest version', s?.version);
  }
}
await endApp();
const portable = await fetchTo(next.assets.find((a) => a.name.endsWith('portable.exe')));
start(portable); const p = await drawn(); say(!!p, 'the portable version opens', JSON.stringify(p));
if (p) { const s = await ask('materialHuggingFace.updates.status()'); say(s?.canInstall === false, 'the portable version says it does not replace itself'); await firstUse(); }
await endApp();
spawnSync(join(home, 'Update.exe'), ['--uninstall', '-s'], { stdio: 'ignore' });
say(!!(await until(async () => !userPath().toLowerCase().includes(bin.toLowerCase()), 60)), 'removing it takes the command off PATH');
say(!!(await until(async () => !folders().some((f) => existsSync(join(home, f, NAME))), 60)), 'removing it removes the app', folders().join(', '));
say(!linked().includes(NAME), 'removing it takes the links away');
console.log(bad ? `${bad} things went wrong.` : 'Everything held.');
process.exit(bad ? 1 : 0);
