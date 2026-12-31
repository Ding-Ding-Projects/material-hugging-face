// Two copies of the real app join a hosted page over this computer's own network, with the code compared, and
// find it again by themselves. The server of the page runs right here, so this also works where Docker has no
// Linux containers, such as on the Windows computers of GitHub Actions.
//   node scripts/remote-join-check.mjs          PLAYWRIGHT names a folder with Playwright
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeHub } from '../desktop/test/fake-hub.mjs';
import { createRemote } from '../remote/server/app.mjs';
import { groups } from '../remote/shared/code.mjs';
import { scramble } from '../remote/shared/words.mjs';
import { lan } from '../desktop/src/remote/host.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), shots = process.env.SHOTS, pw = createRequire(`${process.env.PLAYWRIGHT || root}/`)('playwright'), WORD = 'warm-dumplings-at-noon'; if (shots) mkdirSync(shots, { recursive: true });
let done = 0, fails = 0; const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); }), ok = (c, what, more = '') => { done++; if (!c) fails++; console.log(`${c ? 'ok' : 'FAILED'} ${what}${!c && more ? `: ${JSON.stringify(more)}` : ''}`); };
const until = async (what, f, ms = 25_000) => { let e; for (const end = Date.now() + ms; Date.now() < end; await wait(100)) { try { const v = await f(); if (v) { ok(true, what); return v; } } catch (x) { e = x; } } ok(false, what, e?.message ?? 'waited too long'); throw new Error(what); };
const base = mkdtempSync(join(tmpdir(), 'mhf-join-')), hub = createFakeHub(), hubAt = await hub.listen(), address = lan()[0] ?? '127.0.0.1', server = await createRemote({ dir: join(base, 'page'), web: join(root, 'remote/dist'), version: 'check', log: () => {} }), port = await server.listen({ here: 0, far: 0 }), page = `https://${address}:${port.far}`;
await server.manage({ do: 'owner', username: 'Owner', word: await scramble(WORD) }); await server.manage({ do: 'hosts', hosts: [address] }); const pcs = async () => (await server.manage({ do: 'state' })).computers, online = async (n) => (await pcs()).some((c) => c.name === n && c.online);
const apps = new Set();
async function open(who) {
  const a = await pw._electron.launch({ executablePath: createRequire(`${root}/`)('electron'), args: ['--no-sandbox', join(root, 'desktop')], env: { ...process.env, MHF_PROFILE: join(base, who), HF_TEST_HOST: hubAt, HF_HOME: join(base, `${who}-hf`), HF_TOKEN: '' } }); apps.add(a); const p = await a.firstWindow(); p.setDefaultTimeout(20_000); await p.waitForSelector('#app nav');
  if (await p.evaluate(() => { const k = 'material-hugging-face.settings.v1', s = JSON.parse(localStorage.getItem(k) ?? '{}'); if (s.onboarded) return false; localStorage.setItem(k, JSON.stringify({ ...s, onboarded: true, tourDone: true, language: 'en' })); return true; })) { await p.reload(); await p.waitForSelector('#app nav'); }
  await p.evaluate(() => { location.hash = '#/local/web'; }); return { a, p, quit: async () => { apps.delete(a); await a.close(); }, snap: async (n) => { if (shots) await p.screenshot({ path: join(shots, `${process.platform}-${n}.png`) }); } };
}
const fill = (p, id, v) => p.locator(`#${id} input, input#${id}`).first().fill(v), press = (p, t) => p.locator(':is(md-filled-button, md-filled-tonal-button, md-outlined-button, md-text-button)', { hasText: t }).last().click();
async function joinAs(p, name, word) { await press(p, 'Join with a link'); await fill(p, 'rm-address', page); await press(p, 'Look'); await p.waitForSelector('.rm-code'); const code = await p.locator('.rm-code').getAttribute('aria-label'); await p.locator('#rm-same').check(); await fill(p, 'rm-in-name', 'owner'); await fill(p, 'rm-in-word', word); await fill(p, 'rm-called', name); await press(p, 'Join'); return code; }
try {
  const one = await open('one'); await joinAs(one.p, 'Studio PC', 'not-the-password'); await until('a wrong password does not join', () => one.p.locator('.rm-modal .h-error', { hasText: 'do not go together' }).count()); await wait(1200); await press(one.p, 'Cancel'); await one.p.waitForFunction(() => !document.querySelector('.rm-modal'));
  const code = await joinAs(one.p, 'Studio PC', WORD); ok(code === groups(server.print()).join(' '), 'the code is the one of the page', code); await until('the first computer joined', () => online('Studio PC')); await until('and says so', () => one.p.locator('.rm-live i.on').count()); await one.snap('joined');
  const two = await open('two'); await joinAs(two.p, 'Kitchen laptop', WORD); await until('the second one too', () => online('Kitchen laptop')); const [a, b] = await pcs(); ok(a.id !== b.id && (await pcs()).length === 2, 'each has a place of its own');
  const ask = (id, op) => server.computers.ask(id, op, {}, { name: 'Owner' }); ok((await ask(a.id, 'chat.models')).ok, 'the first one answers what is asked'); await two.p.locator('#rm-level button', { hasText: 'Nothing' }).click(); await until('the second one was told to answer nothing', async () => (await ask(b.id, 'chat.models')).code === 'off');
  await one.a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await wait(1500); ok(await one.a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 1 && !BrowserWindow.getAllWindows()[0].isVisible()).catch(() => false), 'a closed window hides'); ok(await online('Studio PC') && (await ask(a.id, 'chat.models')).ok, 'and the page still reaches that computer');
  await one.quit(); await until('quitting takes it away', async () => !(await online('Studio PC'))); const file = join(base, 'one', 'web-control.json'), safe = existsSync(file) && Object.keys(JSON.parse(readFileSync(file, 'utf8'))).length > 0; if (process.platform === 'win32') ok(safe, 'its key is kept, locked by Windows');
  if (safe) { const again = await open('one'); await until('started again, it is back without a password', () => online('Studio PC'), 40_000); await server.computers.remove(a.id); await until('removed on the page, it knows', () => again.p.locator('#rm-own-name').count()); await again.snap('removed'); } else console.log('This system has no safe for keys, so coming back without a password is not tried here.');
} catch (e) { fails++; console.error(e.stack); let n = 0; for (const a of apps) if (shots) await a.windows()[0]?.screenshot({ path: join(shots, `failed-${n++}.png`) }).catch(() => {}); } finally { for (const a of apps) await a.close().catch(() => {}); await server.close(); hub.close(); for (let i = 0; i < 20; i++) { try { rmSync(base, { recursive: true, force: true }); break; } catch { await wait(300); } } }
console.log(`${done - fails} of ${done} passed.`); process.exit(fails ? 1 : 0);
