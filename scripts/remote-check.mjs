// Tries the hosted page the way a person does, in a real browser.
//   node scripts/remote-check.mjs page <chromium|webkit|firefox>    the page with made-up computers behind it
//   node scripts/remote-check.mjs container <chromium|webkit>       the same inside a real container, on both doors
// Playwright is looked for in PLAYWRIGHT (a folder with node_modules). ELECTRON=1 opens the app's own Electron instead of a browser.
import { createRequire } from 'node:module';
import { execFile, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
const [how = 'page', name = 'chromium'] = process.argv.slice(2), root = fileURLToPath(new URL('..', import.meta.url)), shots = process.env.SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const pw = createRequire(`${process.env.PLAYWRIGHT || root}/`)('playwright'), WORD = 'warm-dumplings-at-noon', OTHER = 'cold-noodles-at-dawn';
let done = 0, fails = 0; const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const ok = (c, what, more = '') => { done++; if (!c) { fails++; console.error(`FAILED ${what}${more ? `: ${typeof more === 'string' ? more : JSON.stringify(more)}` : ''}`); } else if (process.env.LOUD) console.log(`ok ${what}`); };
const until = async (what, f, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) { const v = await f().catch(() => false); if (v) { ok(true, what); return v; } } ok(false, what, 'waited too long'); };

const mine = Object.values(networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal && !/^172\.(17|18)\./.test(i.address)).map((i) => i.address); // this computer's own addresses on its network
let app, browser; const pages = [], noise = [];
if (process.env.ELECTRON) { app = await pw._electron.launch({ executablePath: createRequire(`${root}/`)('electron'), args: ['--no-sandbox', fileURLToPath(new URL('./remote-check-window.cjs', import.meta.url))], env: { ...process.env, no_proxy: ['localhost', '127.0.0.1', ...mine].join(','), NO_PROXY: ['localhost', '127.0.0.1', ...mine].join(',') } }); } else browser = await pw[name].launch();
async function visit(address, o = {}) {
  const phone = o.phone, size = phone ? { width: 390, height: 844 } : { width: 1360, height: 900 }; let p, close;
  if (app) { const w = app.waitForEvent('window'); await app.evaluate((_e, v) => globalThis.openWindow(v), { ...size, dark: !!o.dark }); p = await w; close = () => p.close(); await p.setViewportSize(size); if (o.dark) await p.emulateMedia({ colorScheme: 'dark' }); }
  else { const c = await browser.newContext({ viewport: size, ignoreHTTPSErrors: true, colorScheme: o.dark ? 'dark' : 'light', locale: 'en-GB', ...(phone ? { hasTouch: true, ...(name === 'firefox' ? {} : { isMobile: true }), userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' } : {}) }); p = await c.newPage(); close = () => c.close(); }
  p.setDefaultTimeout(12_000); p.on('pageerror', (e) => noise.push(`${o.label ?? ''} ${e}`)); p.on('console', (m) => { if (m.type() === 'error' && !/argument key "interactive-widget" not recognized/.test(m.text()) && !/status of (4\d\d|503)|Failed to load resource|ERR_|network connection was lost|Could not connect/.test(m.text())) noise.push(`${o.label ?? ''} ${m.text()}`); });
  if (o.before) await p.addInitScript(o.before); await p.goto(address); const me = { p, close }; pages.push(me); return me;
}
const snap = async (p, n) => { if (shots) await p.screenshot({ path: `${shots}/${name}-${n}.png` }); };
const fill = (p, id, v) => p.locator(`#${id} input, input#${id}`).first().fill(v);
const press = (p, text, where = '') => p.locator(`${where} :is(md-filled-button, md-filled-tonal-button, md-outlined-button, md-text-button, button, a)`, { hasText: text }).first().click();
const narrow = async (p, n) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.w-page *')].every((x) => { const r = x.getBoundingClientRect(); return !r.width || r.right <= innerWidth + 1 || !!x.closest('pre, .w-md, .w-talk, .w-side'); })), `${n} fits a phone`);
async function signIn(p, word = WORD, user = 'Owner') { await p.waitForSelector('#w-name'); await fill(p, 'w-name', user); await fill(p, 'w-word', word); await p.locator('#w-go').click(); }

/** Register, sign in, and everything about who may be in. */
async function people(address, { registered }) {
  const a = await visit(address, { label: 'first' }); await a.p.waitForSelector('#w-name');
  if (!registered) {
    ok(await a.p.locator('h1', { hasText: 'Make the owner account' }).count(), 'the first visitor may register'); await snap(a.p, 'register');
    await fill(a.p, 'w-name', 'Owner'); await fill(a.p, 'w-word', 'short'); await a.p.locator('#w-go').click(); await until('a short password is refused in words', () => a.p.locator('.w-bad', { hasText: '10' }).count());
    await fill(a.p, 'w-word', WORD); await fill(a.p, 'w-again', 'another one entirely'); await a.p.locator('#w-go').click(); await until('two different passwords are noticed', () => a.p.locator('.w-bad', { hasText: 'not the same' }).count());
    const late = await visit(address, { label: 'late' }); await late.p.waitForSelector('#w-again'); await fill(a.p, 'w-again', WORD); await a.p.locator('#w-go').click(); await a.p.waitForSelector('.w-app');
    await fill(late.p, 'w-name', 'Late'); await fill(late.p, 'w-word', OTHER); await fill(late.p, 'w-again', OTHER); await late.p.locator('#w-go').click(); await until('whoever comes second cannot register', () => late.p.locator('.w-bad', { hasText: 'owner already' }).count()); ok(await late.p.locator('h1', { hasText: 'Sign in' }).count(), 'and is asked to sign in'); await late.close();
  } else { ok(await a.p.locator('h1', { hasText: 'Sign in' }).count(), 'with an owner the page asks to sign in'); ok(!await a.p.locator('#w-again').count(), 'and offers no registering'); await signIn(a.p, 'not the right one'); await until('a wrong password is refused', () => a.p.locator('.w-bad', { hasText: 'do not go together' }).count()); await snap(a.p, 'wrong'); await signIn(a.p); await a.p.waitForSelector('.w-app'); }
  await a.p.reload(); await a.p.waitForSelector('.w-app'); ok(true, 'the sign-in lasts through a reload'); return a;
}
async function others(address, a) {
  const b = await visit(address, { label: 'second', phone: true }); await snap(b.p, 'phone-sign-in'); await signIn(b.p); await b.p.waitForSelector('.w-app'); ok(true, 'a phone signs in');
  await a.p.goto(`${address}/#/settings`); await a.p.reload(); await until('the page lists both devices', async () => (await a.p.locator('.card', { hasText: 'Signed in' }).locator('.w-row').count()) >= 2); await snap(a.p, 'settings'); await press(a.p, 'Throw out', '.w-row'); await b.p.waitForSelector('#w-name'); ok(true, 'a thrown out phone is out at once'); await b.close();
}

if (how === 'page') {
  const { show } = await import('../remote/test/show.mjs'), e = await show({ here: 0, far: 0, empty: true }), s = await show({ here: 0, far: 0, slow: 60 });
  const first = await people(e.address, { registered: false }); ok(await first.p.locator('.w-empty', { hasText: 'No computer has joined' }).count(), 'it says how to join one'); await first.close();
  const a = await people(s.address, { registered: true }), p = a.p, go = async (h, sel) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForSelector(sel); };
  await go('#/home', '.w-pc'); ok(await p.locator('.w-pc').count() === 3, 'three computers by name'); ok(await p.locator('.w-pc', { hasText: 'Kitchen laptop' }).locator('text=look only').count(), 'one allows looking only'); ok(await p.locator('.w-pc.gone', { hasText: 'Old gaming PC' }).count(), 'one is away'); await snap(p, 'computers');
  // What one computer does, and steering it.
  await go('#/now', '.w-ask'); await p.waitForSelector('.w-rows'); await snap(p, 'now'); await p.locator('.w-row', { hasText: 'Qwen3-8B' }).locator('[aria-label^="Pause"]').click(); await until('a download pauses', () => p.locator('.w-row', { hasText: 'Qwen3-8B' }).locator('text=Paused').count()); await p.locator('.w-row', { hasText: 'Qwen3-8B' }).locator('[aria-label^="Go on"]').click(); await until('and goes on', () => p.locator('.w-row', { hasText: 'Qwen3-8B' }).locator('[aria-label^="Pause"]').count());
  // Every menu has a search with a pattern switch, by right click too.
  await p.locator('.w-row', { hasText: 'Backup' }).first().click({ button: 'right' }); await p.waitForSelector('.context-menu'); ok(await p.locator('.context-menu input, .context-menu md-outlined-text-field').count(), 'a right click menu has a search'); ok(await p.locator('.context-menu .search-row :is(md-filter-chip, button[aria-pressed])').count(), 'and a pattern switch'); await snap(p, 'menu'); await p.keyboard.press('Escape'); await until('Escape closes it', async () => !(await p.locator('.context-menu').count()));
  // A chat.
  await go('#/chat/c1', '.w-bub.ai'); await snap(p, 'chat'); await p.fill('#w-say', 'How are you?'); await p.locator('#w-send').click(); await until('the answer comes word by word', () => p.locator('.w-bub.ai', { hasText: 'word by word' }).count()); await p.waitForSelector('.w-under >> nth=1');
  await go('#/chat/new', '#w-say'); await p.fill('#w-say', 'A new one'); await p.locator('#w-send').click(); await until('a new chat opens and answers', async () => /#\/chat\/c\d+/.test(p.url()) && p.locator('.w-bub.ai', { hasText: 'A new one' }).count());
  // An agent asks, and gets its yes from here.
  await go('#/agents/j1', '.w-act'); await snap(p, 'agents'); ok(await p.locator('.w-ask pre', { hasText: 'npm test' }).count(), 'the question shows the command'); await p.locator('.w-act', { hasText: '+5' }).click(); await until('yes credits are given', () => p.locator('.w-credits', { hasText: '5 yes credits left' }).count()); await p.locator('.w-act', { hasText: 'Take back' }).click(); await until('and taken back', () => p.locator('.w-credits', { hasText: '0 yes credits left' }).count());
  await p.locator('.w-act.first').click(); await until('after a yes it runs and ends', () => p.locator('.w-step', { hasText: 'all 12 tests pass' }).count()); ok(!await p.locator('#w-stop').count(), 'a finished job has no stop button');
  await press(p, 'New job', '.w-side'); await p.waitForSelector('#w-task'); await p.locator('#w-task textarea, textarea#w-task').first().fill('Tidy up'); await p.locator('#w-job-go').click(); await p.waitForSelector('.w-act.first'); ok(await p.locator('.w-you', { hasText: 'Tidy up' }).count(), 'a new job starts and asks'); await p.locator('.w-act', { hasText: 'No' }).first().click(); await until('a no is a no', () => p.locator('.w-step', { hasText: 'not allowed' }).count()); await p.locator('#w-stop').click(); await until('stop ends it', () => p.locator('.w-step', { hasText: 'Stopped.' }).count());
  await go('#/agents/j2', '.w-yolo'); await snap(p, 'yolo'); ok(!await p.locator('#w-tell').count(), 'a job that never asks takes no words from here'); ok(!/turn on|switch on/i.test(await p.locator('.w-main').innerText()), 'nothing here switches asking off'); await p.locator('#w-stop').click(); await until('but it can be stopped', async () => !(await p.locator('#w-stop').count()));
  // Models.
  await go('#/models/find', '.w-found'); await snap(p, 'models'); ok(await p.locator('.w-found', { hasText: 'Pixtral' }).locator('text=Terms in the app').count(), 'terms are accepted in the app, not here'); await p.locator('.w-found', { hasText: 'MiniCPM' }).locator('md-filled-tonal-button').click(); await until('a model is fetched', () => p.locator('.w-row', { hasText: 'MiniCPM' }).count());
  // Another computer, which may only be looked at.
  await p.locator('#w-picker').click(); await p.locator('.context-menu [role=menuitem]', { hasText: 'Kitchen laptop' }).click(); await until('the other computer is on screen', () => p.locator('.w-limit', { hasText: 'looking only' }).count()); await go('#/chat', '.w-side'); ok(!await p.locator('text=New chat').count(), 'looking only offers nothing to press');
  await others(s.address, a);
  // On a phone, dark and plain, in Cantonese.
  const f = await visit(s.address, { label: 'phone', phone: true }); await signIn(f.p); await f.p.waitForSelector('.w-app'); for (const [h, sel, n] of [['#/home', '.w-pc', 'computers'], ['#/now', '.w-rows', 'now'], ['#/chat/c1', '.w-bub.ai', 'chat'], ['#/agents/j3', '.w-step', 'agents'], ['#/models/find', '.w-found', 'models'], ['#/settings', '.w-kv', 'settings']]) { await f.p.evaluate((x) => { location.hash = x; }, h); await f.p.waitForSelector(sel); await wait(400); await narrow(f.p, n); await snap(f.p, `phone-${n}`); } await f.close();
  const x = await visit(s.address, { label: 'plain', before: `localStorage.getItem('material-hugging-face.settings.v1') || localStorage.setItem('material-hugging-face.settings.v1', '{"onboarded":true,"look":"plain","language":"yue","openTabs":["home"]}')` }); await signIn(x.p); await x.p.waitForSelector('.w-app'); ok(await x.p.locator('text=你嘅電腦').count(), 'it speaks Cantonese'); ok(!await x.p.locator('md-icon').count(), 'the plain look has no icons'); await x.p.evaluate(() => { location.hash = '#/agents/j3'; }); await x.p.waitForSelector('.w-step'); await snap(x.p, 'plain'); await x.close();
  const d = await visit(s.address, { label: 'dark', dark: true }); await signIn(d.p); await d.p.waitForSelector('.w-pc'); ok(await d.p.evaluate(() => document.documentElement.dataset.dark === 'true'), 'it follows a dark device'); await snap(d.p, 'dark'); await d.close();
  // What a phone reads to keep the page as an app.
  const icons = await p.evaluate(async () => { const m = await (await fetch('/app.webmanifest')).json(), apple = document.querySelector('link[rel=apple-touch-icon]').href; const good = async (u) => { const r = await fetch(u); return r.ok && r.headers.get('content-type') === 'image/png'; }; return m.display === 'standalone' && (await good(apple)) && (await Promise.all(m.icons.map((i) => good(i.src)))).every(Boolean); }); ok(icons, 'it can be put on a Home Screen with its own icon');
  // The server goes away and comes back.
  await p.evaluate(() => { location.hash = '#/home'; }); await p.waitForSelector('.w-pc'); s.links[0].stop(); await until('a computer that leaves shows as away', async () => (await p.locator('.w-pc.gone').count()) === 2); await s.close(); await until('a server that is gone is told', () => p.locator('.w-limit', { hasText: 'Looking for the connection' }).count()); await e.close();
}

if (how === 'container') {
  const docker = (...a) => new Promise((yes, no) => { execFile('docker', a, { maxBuffer: 5e7 }, (e, out, err) => (e ? no(new Error(`docker ${a[0]}: ${err || e}`)) : yes(out.trim()))); }), IMAGE = 'mhf-remote-check', BOX = 'mhf-remote-check';
  const desk = (o) => new Promise((yes, no) => { const c = spawn('docker', ['exec', '-i', BOX, 'node', 'server/desk.mjs']); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('error', no); c.on('close', () => { try { yes(JSON.parse(out)); } catch { no(new Error(`The container answered: ${out}`)); } }); c.stdin.end(JSON.stringify(o)); });
  const { image, start } = await import('../desktop/src/remote/host-commands.mjs'), { scramble } = await import('../remote/shared/words.mjs'), { createLink, join, lookAt } = await import('../desktop/src/remote/link.mjs'), { standIn } = await import('../remote/test/stand-in.mjs'), { pack } = await import('../desktop/src/remote/pack.mjs');
  const up = async (lan, wanted = 'owner') => { await docker('rm', '-f', BOX).catch(() => {}); await docker(...start({ name: BOX, image: IMAGE, volume: BOX, here: 18787, far: lan ? 18788 : undefined })); for (let i = 0; i < 100; i++) { const s = await desk({ do: 'state' }).catch(() => null); if (s?.ok) return s; await wait(200); } throw new Error(`It did not start (${wanted}).`); };
  await docker('rm', '-f', BOX).catch(() => {}); await docker('volume', 'rm', BOX).catch(() => {});
  try {
    const dir = await pack({ server: `${root}remote`, dist: `${root}remote/dist` }); await docker(...image({ tag: IMAGE, dir })); ok(true, 'the image is built from the files that come with the app');
    let s = await up(false); ok(s.owner === null, 'it starts without an owner'); ok(!(await fetch(`http://${mine[0]}:18787/healthz`).then(() => true, () => false)), 'the plain door is open on this computer only'); ok(!(await fetch(`https://${mine[0]}:18788/`).then(() => true, (e) => e.cause?.code !== 'ECONNREFUSED')), 'the home network door is shut');
    s = await desk({ do: 'owner', username: 'Owner', word: await scramble(WORD) }); ok(s.ok, 'the owner is made before the first visit'); ok(!(await desk({ do: 'owner', username: 'Other', word: await scramble(OTHER) })).ok, 'and only once');
    await desk({ do: 'hosts', hosts: mine }); s = await up(true); ok(s.owner?.name === 'Owner', 'the owner stays when the door is opened'); const far = `https://${mine[0]}:18788`;
    // Nothing of the password anywhere around the container.
    const about = [await docker('inspect', BOX), await docker('logs', BOX), await docker('history', '--no-trunc', IMAGE), await docker('exec', BOX, 'sh', '-c', 'cat /proc/1/environ /proc/*/cmdline 2>/dev/null; cat /data/state.json')].join('\n'); ok(!about.includes(WORD), 'the password is in no setting, log, layer or file'); ok(/scrypt\$/.test(about), 'only its scrambled form is kept');
    const box = JSON.parse(await docker('inspect', BOX))[0]; ok(box.HostConfig.ReadonlyRootfs && box.HostConfig.CapDrop?.includes('ALL') && !box.HostConfig.Privileged && box.HostConfig.SecurityOpt?.includes('no-new-privileges'), 'the container can do as little as possible'); ok(!JSON.stringify(box.Mounts).includes('docker.sock') && box.Mounts.every((m) => m.Type === 'volume' || m.Type === 'tmpfs'), 'it sees no folder of the computer and not Docker itself'); ok(box.Config.User === 'node', 'it does not run as root');
    // Two computers join through the two doors.
    const links = []; for (const [n, address, level] of [['Studio PC', 'http://localhost:18787', 'control'], ['Kitchen laptop', far, 'look']]) { const print = await lookAt(address); if (address === far) ok(print === s.print, 'the code to compare is the one the app shows'); const entry = await join({ address, print, username: 'owner', password: WORD, name: n, system: 'Windows 11' }), t = standIn({ level: () => level, slow: 40, empty: level === 'look' }), l = createLink({ entry, about: () => ({ level }), ask: t.ask, watch: t.watch, state: t.state, pace: { first: 200, most: 1000 } }); t.use(l); links.push(l); }
    const a = await people(far, { registered: true }); await until('both computers are online', async () => (await a.p.locator('.w-pc:not(.gone)').count()) === 2); await snap(a.p, 'container-computers'); await a.p.evaluate(() => { location.hash = '#/agents/j1'; }); await a.p.locator('.w-act.first').click(); await until('an agent job is approved over the home network', () => a.p.locator('.w-step', { hasText: 'all 12 tests pass' }).count());
    await docker('restart', '-t', '3', BOX); await until('after a restart the page finds its way back by itself', async () => (await a.p.evaluate(() => fetch('/healthz').then((r) => r.ok))) && !(await a.p.locator('.w-limit').count()) && (await a.p.locator('.w-app').count()), 40_000); await a.p.evaluate(() => { location.hash = '#/home'; }); await until('and so do the computers', async () => (await a.p.locator('.w-pc:not(.gone)').count()) === 2, 40_000);
    await others(far, a); await desk({ do: 'reset' }); await a.p.waitForSelector('text=no owner yet', { timeout: 20_000 }).catch(async () => { await a.p.reload(); }); await until('after a reset the home network is shut again', () => a.p.evaluate(() => document.body.innerText.includes('no owner yet'))); for (const l of links) l.stop();
  } finally { if (fails && process.env.LOUD) console.error(await docker('logs', BOX).catch(() => '')); await docker('rm', '-f', BOX).catch(() => {}); await docker('volume', 'rm', BOX).catch(() => {}); }
}
for (const x of pages) await x.close().catch(() => {}); await browser?.close(); await app?.close();
ok(!noise.length, 'no page complained', noise.slice(0, 4)); console.log(`${how} in ${process.env.ELECTRON ? 'Electron' : name}: ${done - fails} of ${done} passed.`); process.exit(fails ? 1 : 0);
