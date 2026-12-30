// The page hosted on another computer over SSH, with the real Docker there: put up, joined, renewed, stopped, taken away.
//   MHF_TEST_DOCKER_HOST=user@address:port node scripts/remote-far-check.mjs
// It takes away everything it put up. Do not name a computer that hosts a page you use.
import { execFileSync } from 'node:child_process';
import { Socket } from 'node:net';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemote } from '../desktop/src/remote/index.mjs';
import { join as sign, lookAt } from '../desktop/src/remote/link.mjs';
import { groups } from '../remote/shared/code.mjs';
import { nameOf } from '../desktop/src/local/far.mjs';

const where = process.env.MHF_TEST_DOCKER_HOST, NAME = 'material-hugging-face-remote', WORD = 'warm-dumplings-at-noon', at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)); if (!where) { console.error('Name the computer in MHF_TEST_DOCKER_HOST.'); process.exit(2); }
let done = 0, fails = 0; const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); }), ok = (c, what, more = '') => { done++; if (!c) fails++; console.log(`${c ? 'ok' : 'FAILED'} ${what}${!c && more ? `: ${JSON.stringify(more)}` : ''}`); };
const until = async (what, f, ms = 30_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(150)) { const v = await f(); if (v) { ok(true, what); return v; } } ok(false, what, 'waited too long'); throw new Error(what); };
const docker = (...a) => execFileSync('docker', ['-H', `ssh://${where}`, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), names = () => docker('ps', '-a', '--format', '{{.Names}}').split('\n').filter((n) => n.startsWith(NAME));
const answers = (port) => new Promise((yes) => { const s = new Socket(); s.setTimeout(3000, () => { s.destroy(); yes(false); }).once('error', () => yes(false)).connect(port, nameOf(where), () => { s.destroy(); yes(true); }); });
if (names().length) { console.error('A page is hosted there already, so nothing was touched.'); process.exit(2); }
const dir = mkdtempSync(join(tmpdir(), 'mhf-far-')), vault = new Map(), said = [];
const app = createRemote({ dir, files: { server: at('desktop/app-remote'), dist: at('desktop/app-remote/web'), ui: at('desktop/app-ui') }, vault: { put: async (k, v) => { vault.set(k, v); return true; }, get: async (k) => vault.get(k) ?? null, remove: async (k) => vault.delete(k) }, coding: () => undefined, need: async () => {}, version: '1.0.0', emit: (e) => { said.push(JSON.stringify(e)); if (e.ask) void app.run({ op: 'answer', id: e.ask.id, value: { ok: true } }); } });
const run = async (op, o = {}) => { const r = await app.run({ op, ...o }); if (!r.ok) throw Object.assign(new Error(r.error), r); return r.value; }, hosted = async () => { for (;;) { const { job } = app.view(); if (job?.done) { if (job.error) throw Object.assign(new Error(job.error), { needs: job.needs }); return job; } await wait(200); } };
try {
  await app.start(); await run('host', { where }); ok((await hosted().catch((e) => e)).needs === 'owner', 'without an owner nothing is put up there'); ok(!names().length, 'and nothing is left there');
  await run('host', { where, owner: { username: 'Owner', password: WORD } }); await hosted(); const { link, page } = app.view(); ok(page?.address.startsWith(`https://${nameOf(where)}:`), 'it is up on the other computer', page); if (link.is !== 'joined') await until('this computer joined it over the network', () => app.view().link.is === 'joined'); else ok(true, 'this computer joined it over the network');
  if (!/^(localhost|127\.)/.test(nameOf(where))) ok(!(await answers(8787)), 'its plain door is shut to the network'); ok(await answers(8788), 'and the encrypted one is open');
  const seen = (await run('now', { look: true })).seen; ok(seen.page.owner && seen.page.code.length === 6 && !seen.here, 'the app shows its account and the code to compare'); const print = await lookAt(page.address); ok(groups(print).join() === seen.page.code.join(), 'the code is the one the page itself shows');
  let e = await sign({ address: page.address, print, username: 'Owner', password: 'not-the-password', name: 'Other', system: '' }).catch((x) => x); ok(e.code === 'wrong', 'a wrong password does not join', e.code); e = await sign({ address: page.address, print, username: 'Owner', password: WORD, name: 'Other', system: '' }); ok(!!e.id, 'the right one does');
  ok(![docker('inspect', NAME), docker('logs', NAME), docker('image', 'history', '--no-trunc', docker('inspect', '--format', '{{.Image}}', NAME).trim()), ...said, readFileSync(join(dir, 'web-control-settings.json'), 'utf8')].some((t) => t.includes(WORD)), 'the password is in no setting, log or image there');
  await run('host', { where }); const again = await hosted(); ok(!again.error, 'renewed without typing the account again'); const later = (await run('now', { look: true })).seen.page; ok(later.owner?.name === 'Owner' && later.computers.length === 2, 'the account and both computers are still there', later.computers.length); await until('and this one is back', () => app.view().link.is === 'joined');
  await run('stop'); await until('stopped, it is gone', async () => !(await answers(8788))); await run('start'); await until('started again, this computer is back', () => app.view().link.is === 'joined', 60_000);
  await run('remove'); ok(!names().length && !docker('volume', 'ls', '-q').includes(NAME) && !docker('images', '-q', NAME).trim(), 'taken away, nothing is left there');
} catch (e) { fails++; console.error(e.stack); } finally { app.close(); for (const n of names()) docker('rm', '-f', '-v', n); try { docker('volume', 'rm', NAME); } catch { /* it is gone already */ } rmSync(dir, { recursive: true, force: true }); }
console.log(`${done - fails} of ${done} passed.`); process.exit(fails ? 1 : 0);
