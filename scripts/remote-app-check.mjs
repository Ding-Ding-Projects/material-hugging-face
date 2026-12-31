// The whole of web control with the real app, a real Docker and a real browser: hosted with one press,
// signed in, a chat answered, a coding agent approved from the page, a second computer joined, the window
// closed, everything stopped, started and taken away again.
//   node scripts/remote-app-check.mjs [chromium|webkit]
// PLAYWRIGHT names a folder with Playwright. ELECTRON=1 opens the page in Electron instead of a browser.
// AGENT=codex or opencode fetches that agent for real; its model is a stand-in. APP names a packed app.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeHub } from '../desktop/test/fake-hub.mjs';
import { fakeCoder } from '../desktop/test/fake-coder.mjs';
import { writeSessions } from '../desktop/test/fake-coding.mjs';

const name = process.argv[2] ?? 'chromium', root = fileURLToPath(new URL('..', import.meta.url)), shots = process.env.SHOTS, pw = createRequire(`${process.env.PLAYWRIGHT || root}/`)('playwright'), WORD = 'warm-dumplings-at-noon', BOX = 'material-hugging-face-remote'; if (shots) mkdirSync(shots, { recursive: true });
let done = 0, fails = 0; const began = Date.now(), wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const ok = (c, what, more = '') => { done++; if (!c) fails++; console.log(`${c ? 'ok' : 'FAILED'} ${what}${!c && more ? `: ${typeof more === 'string' ? more : JSON.stringify(more)}` : ''} (${Math.round((Date.now() - began) / 1000)} s)`); return c; };
const until = async (what, f, ms = 20_000) => { let e; for (const end = Date.now() + ms; Date.now() < end; await wait(100)) { const v = await f().catch((x) => { e = x; }); if (v) { ok(true, what); return v; } } ok(false, what, `waited too long ${e?.message ?? ''}`); throw new Error(what); };
const docker = (...a) => execFileSync('docker', a, { encoding: 'utf8' }).trim(), there = () => docker('ps', '--all', '--filter', 'label=material-hugging-face.remote', '--format', '{{.Names}}').split('\n').filter(Boolean);
if (there().length) { console.error('A page of this app is hosted on this computer already. This check would take it away, so it stops here.'); process.exit(2); }

const base = mkdtempSync(join(tmpdir(), 'mhf-web-')), hub = createFakeHub(), hubAt = await hub.listen(), coder = await fakeCoder({ port: 1234 }), work = join(base, 'menu-site'); mkdirSync(work); const apps = [];
async function open(who) {
  const profile = join(base, who); mkdirSync(profile, { recursive: true }); if (who === 'studio') writeSessions(join(profile, 'coding'), { folder: base });
  const a = await pw._electron.launch({ executablePath: process.env.APP || createRequire(`${root}/`)('electron'), args: ['--no-sandbox', ...(process.env.APP ? [] : [process.env.ASAR || join(root, 'desktop')])], env: { ...process.env, MHF_PROFILE: profile, HF_TEST_HOST: hubAt, HF_HOME: join(base, `${who}-hf`), HF_TOKEN: '', HOME: join(base, `${who}-home`), USERPROFILE: join(base, `${who}-home`) } });
  const p = await a.firstWindow(); p.setDefaultTimeout(15_000); const noise = []; p.on('pageerror', (e) => noise.push(String(e))); await p.waitForSelector('#app nav');
  if (await p.evaluate(() => { const k = 'material-hugging-face.settings.v1', s = JSON.parse(localStorage.getItem(k) ?? '{}'); if (s.onboarded) return false; localStorage.setItem(k, JSON.stringify({ ...s, onboarded: true, tourDone: true, language: 'en' })); return true; })) { await p.reload(); await p.waitForSelector('#app nav'); }
  const me = { a, p, noise, profile, go: (h) => p.evaluate((x) => { location.hash = x; }, h), run: (op, o = {}) => p.evaluate((q) => globalThis.materialHuggingFace.remote.run(q), { op, ...o }), snap: async (n) => { if (shots) await p.screenshot({ path: join(shots, `app-${n}.png`) }); } }; apps.push(me); return me;
}
const fill = (p, id, v) => p.locator(`#${id} input, #${id} textarea, input#${id}`).first().fill(v), button = (p, text) => p.locator(':is(md-filled-button, md-filled-tonal-button, md-outlined-button, md-text-button, button)', { hasText: text });
let browser, frame;
async function visit(address, phone) { if (process.env.ELECTRON) { frame ??= await pw._electron.launch({ executablePath: createRequire(`${root}/`)('electron'), args: ['--no-sandbox', join(root, 'scripts/remote-check-window.cjs')], env: { ...process.env, no_proxy: '*', NO_PROXY: '*', http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' } }); const w = frame.waitForEvent('window'); await frame.evaluate((_e, v) => globalThis.openWindow(v), { width: phone ? 390 : 1360, height: phone ? 844 : 900 }); const p = await w; await p.setViewportSize({ width: phone ? 390 : 1360, height: phone ? 844 : 900 }); p.setDefaultTimeout(15_000); await p.goto(address); return p; } browser ??= await pw[name].launch(); const c = await browser.newContext({ ignoreHTTPSErrors: true, viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 900 } }), p = await c.newPage(); p.setDefaultTimeout(15_000); await p.goto(address); return p; }
const signIn = async (p, word) => { await p.waitForSelector('#w-name'); await fill(p, 'w-name', 'Owner'); await fill(p, 'w-word', word); await p.locator('#w-go').click(); };
const snap = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, `page-${n}.png`) }); };

try {
  const studio = await open('studio'), p = studio.p; await studio.go('#/local/web'); await p.waitForSelector('#rm-own-name'); await studio.snap('before');
  await fill(p, 'rm-own-name', 'Owner'); await fill(p, 'rm-own-word', 'short'); ok(await p.locator('.h-error', { hasText: 'At least 10' }).count(), 'a short password is refused before anything happens'); await fill(p, 'rm-own-word', WORD); await studio.snap('typed');
  await button(p, 'Host it').click(); await p.waitForSelector('.rm-going'); await studio.snap('hosting'); await until('one press hosts it', () => p.locator('#rm-url').count(), 240_000); const link = (await p.locator('#rm-url').textContent()).trim(); ok(/^http:\/\/localhost:\d+$/.test(link), 'and shows the link', link); await studio.snap('ready');
  ok(await p.locator('.rm-pcs li', { hasText: 'This one' }).count(), 'this computer joined by itself'); ok(!(await p.locator('[id^=rm-home-]').count()), 'the home network is shut');
  // The password is nowhere: not around the container, not in the app's own files.
  const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)])), about = [docker('inspect', BOX), docker('logs', BOX), docker('exec', BOX, 'cat', '/data/state.json')].join('\n'); ok(!about.includes(WORD), 'the password is in no setting, log or file of the container'); ok(!files(studio.profile).some((f) => statSync(f).size < 5e6 && readFileSync(f).includes(WORD)), 'and in no file of the app');
  // In the browser.
  const b = await visit(link); await signIn(b, 'not-the-password'); await until('a wrong password is refused', () => b.locator('.w-bad').count()); await wait(1200); await signIn(b, WORD); await b.waitForSelector('.w-pc:not(.gone)'); ok(true, 'the owner signs in with what was typed in the app'); await snap(b, 'home');
  const to = (h) => b.evaluate((x) => { location.hash = x; }, h);
  await to('#/chat/new'); await b.waitForSelector('.w-app textarea'); const box = b.locator('.w-main textarea').last(); if (shots) await b.waitForTimeout(500); await box.fill('say: Har gow is ready.'); await box.press('Enter'); await until('a chat is answered by the model on that computer', () => b.locator('.w-bub.ai', { hasText: 'A tea title' }).count(), 30_000); await snap(b, 'chat');
  await studio.go('#/chat'); await until('the app has the same chat', () => p.evaluate(() => document.body.innerText.includes('say: Har gow is ready.')));
  await to('#/now'); await until('what runs is on the page', () => b.locator('.w-gauge').count()); await snap(b, 'now'); await to('#/agents'); await until('the coding sessions are listed', () => b.locator('.w-side .w-row', { hasText: 'Fix the date in the menu' }).count()); await snap(b, 'agents');
  if (process.env.AGENT) {
    await button(b, 'New job').first().click(); await b.waitForSelector('dialog, md-dialog, [role=dialog]');
    if (process.env.AGENT === 'opencode') { await b.locator('#w-tool').click(); await b.locator('[role=option]', { hasText: 'OpenCode' }).first().click(); }
    await b.locator('[role=dialog] textarea, dialog textarea, md-dialog textarea').last().fill('run: echo siu mai>made.txt\nsay: The file is there.'); await snap(b, 'new-job'); await button(b, 'Start').last().click(); await b.waitForSelector('.w-ask .w-act.first, .w-act.first', { timeout: 240_000 }); ok(!existsSync(join(work, 'made.txt')), 'an agent asks on the page before it runs something'); await snap(b, 'asks'); await b.locator('.w-act.first').first().click();
    // Where the system forbids the agent's sandbox, as Ubuntu 24.04 does, it asks a second time, for the same step outside of it.
    let twice = false; const made = async () => { if (existsSync(join(work, 'made.txt'))) return readFileSync(join(work, 'made.txt'), 'utf8').trim() === 'siu mai'; const q = b.locator('.w-ask'); if (!twice && await q.count() && /made\.txt|sandbox/i.test(await q.last().innerText())) { twice = true; await snap(b, 'asks-again'); console.log(`It asks again: ${(await q.last().innerText()).replace(/\s+/g, ' ').slice(0, 300)}`); await b.locator('.w-act.first').first().click(); } return false; };
    await until('approved from the page, the command runs', made, 60_000).catch(async (e) => { console.log(`The page says: ${(await b.locator('.w-main').innerText()).replace(/\s+/g, ' ').slice(-1500)}`); throw e; }); await until('and the job ends with its answer', async () => (await b.locator('.w-step', { hasText: 'The file is there.' }).count()) > 1 && !(await b.locator('.w-act').count()), 60_000); await snap(b, 'job-done');
  }
  // The home network, and a second computer.
  await studio.go('#/local/web'); await p.locator('#rm-network').click(); const home = await until('the home network is opened with a switch', async () => (await p.locator('#rm-home-0').count()) && (await p.locator('#rm-home-0').textContent()).trim(), 60_000).catch(() => ''); await studio.snap('network');
  if (home) {
    const code = (await p.locator('.rm-code').first().getAttribute('aria-label')), kitchen = await open('kitchen'), k = kitchen.p; await kitchen.go('#/local/web'); await button(k, 'Join with a link').click(); await fill(k, 'rm-address', home); await button(k, 'Look').last().click(); await k.waitForSelector('.rm-code'); ok((await k.locator('.rm-code').getAttribute('aria-label')) === code, 'both computers show the same code'); await k.locator('#rm-same').check(); await fill(k, 'rm-in-name', 'Owner'); await fill(k, 'rm-in-word', WORD); await fill(k, 'rm-called', 'Kitchen laptop'); await kitchen.snap('join'); await k.locator('.rm-modal #rm-join-level button', { hasText: 'Look only' }).click(); await button(k, 'Join').last().click();
    await until('a second computer joins', () => k.locator('.rm-live i.on').count()); await kitchen.snap('joined'); await to('#/home'); await until('the page lists both', async () => (await b.locator('.w-pc:not(.gone)').count()) === 2); await snap(b, 'two');
    const phone = await visit(home, true); await signIn(phone, WORD); await until('a phone signs in over the home network', () => phone.locator('.w-pc:not(.gone)').count().then((n) => n === 2)); await snap(phone, 'phone');
    // A closed window keeps the computer on the page. Quitting takes it off.
    await kitchen.a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await wait(1500); const hidden = await kitchen.a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible())).catch(() => null); ok(hidden?.length === 1 && hidden[0] === false, 'closing the window only hides it', hidden); await wait(2000); ok((await b.locator('.w-pc:not(.gone)').count()) === 2, 'and the page still reaches that computer');
    await kitchen.a.close(); await until('quitting takes it off the page', async () => (await b.locator('.w-pc.gone', { hasText: 'Kitchen laptop' }).count()) === 1); await studio.go('#/home'); await studio.go('#/local/web'); await p.locator('.rm-pcs li', { hasText: 'Kitchen laptop' }).locator('md-text-button, button').first().click(); await button(p, 'Remove').last().click(); await until('a computer is removed in the app', async () => !(await b.locator('.w-pc', { hasText: 'Kitchen laptop' }).count()));
  }
  // This computer decides.
  await p.locator('#rm-level button', { hasText: 'Look only' }).click(); await to('#/chat'); await until('set to look only, the page offers nothing to press', () => b.locator('.w-limit', { hasText: 'looking only' }).count()); await p.locator('#rm-level button', { hasText: 'Control' }).click();
  // Closed and opened again, stopped, started, and hosted anew.
  await studio.a.close(); const again = await open('studio'), q = again.p; await again.go('#/local/web'); await until('after the app was closed it finds its page again', () => q.locator('.rm-live i.on').count(), 40_000); await to('#/home'); await until('and is back on it without a password', () => b.locator('.w-pc.on, .w-pc:not(.gone)').count(), 40_000);
  await button(q, 'Stop').last().click(); await until('it is stopped', () => q.locator('.rm-ready.off').count(), 40_000); await again.snap('stopped'); await button(q, 'Start it').first().click(); await until('and started', () => q.locator('#rm-url').count(), 40_000);
  await button(q, 'Update').first().click(); await q.waitForSelector('.rm-going'); await until('it is built anew', () => q.locator('#rm-url').count(), 240_000); ok(await q.locator('.card', { hasText: 'Owner account' }).locator('b', { hasText: 'Owner' }).count(), 'and the account stayed'); await until('the browser is still signed in', async () => (await b.locator('.w-pc:not(.gone)').count()) === 1, 40_000);
  const r = await again.run('remove'); ok(r.ok && !there().length && !docker('volume', 'ls', '--quiet', '--filter', `name=${BOX}`), 'taking it away leaves nothing behind', r); await q.waitForSelector('#rm-own-name');
  ok(!apps.some((x) => x.noise.length), 'no page of the app complained', apps.flatMap((x) => x.noise).slice(0, 3));
} catch (e) { fails++; console.error(e.stack); for (const c of [...(browser?.contexts() ?? []), ...(frame ? [frame.context()] : [])]) for (const x of c.pages()) await snap(x, 'failed').catch(() => {}); for (const x of apps) await x.snap(`failed-${apps.indexOf(x)}`).catch(() => {}); } finally {
  for (const x of apps) await x.a.close().catch(() => {}); await browser?.close(); await frame?.close().catch(() => {}); for (const n of there()) docker('rm', '--force', n); try { execFileSync('docker', ['volume', 'rm', BOX], { stdio: 'ignore' }); } catch { /* gone already */ } coder.close?.(); hub.close?.(); for (let i = 0; i < 10; i++) { try { rmSync(base, { recursive: true, force: true }); break; } catch { await wait(300); } }
}
console.log(`${done - fails} of ${done} passed.`); process.exit(fails ? 1 : 0);
