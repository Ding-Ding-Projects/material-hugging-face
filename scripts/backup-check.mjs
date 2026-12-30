// Only for a throwaway computer such as a GitHub Actions runner: presses through a backup of a small real model
// in the published app, to a stand-in for Docker Hub on this same computer, removes the model and brings it back.
// Usage: node scripts/backup-check.mjs <the app's program file>
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { startRegistry } from '../desktop/test/fake-registry.mjs';

if (!process.env.GITHUB_ACTIONS && !process.env.HERE_IS_FINE) { console.error('This only runs on a GitHub Actions computer.'); process.exit(1); }
const REPO = process.env.CHECK_MODEL || 'prajjwal1/bert-tiny', work = mkdtempSync(join(tmpdir(), 'mhf-backup-')), home = join(work, 'hf'), PORT = 9455, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const say = (ok, what, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? ` (${more})` : ''}`); if (!ok) bad++; return ok; };
const hub = await startRegistry(), app = spawn(process.argv[2], [`--remote-debugging-port=${PORT}`, ...(process.env.APP_WORDS ? process.env.APP_WORDS.split(' ') : [])], { stdio: 'ignore', env: { ...process.env, MHF_PROFILE: join(work, 'profile'), HF_HOME: home, MHF_IMAGE_REGISTRY: hub.base, MHF_IMAGE_HUB: hub.base } });
async function until(fn, seconds) { for (let i = 0; i < seconds * 4; i++) { const v = await fn().catch(() => undefined); if (v) return v; await wait(250); } return undefined; }
/** Runs one line in a window of the app: its page, or one of its small windows for secrets. */
async function ask(expression, where = 'app://ui') {
  const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(), p = l.find((x) => x.type === 'page' && x.url.includes(where)); if (!p) throw new Error(`no window ${where}`);
  const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const r = await Promise.race([new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(e.data)); ws.onclose = () => ok({ gone: true }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); }), wait(60_000).then(() => ({ late: true }))]);
  ws.close(); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value;
}
const press = (re) => ask(`(() => { const b = [...document.querySelectorAll('button, md-filled-button, md-filled-tonal-button, md-text-button, md-outlined-button')].find((e) => ${re}.test((e.textContent + ' ' + (e.getAttribute('aria-label') ?? '')).trim())); b?.click(); return !!b; })()`), sees = (re, seconds) => until(() => ask(`${re}.test(document.body.innerText)`), seconds);
const fill = (o) => ask(`(() => { for (const [k, v] of Object.entries(${JSON.stringify(o)})) document.getElementById(k).value = v; document.getElementById('form').requestSubmit(); return true; })()`, 'app://prompt'), told = (re) => until(() => ask(`${re}.test(document.getElementById('error').textContent)`, 'app://prompt'), 30);
const root = join(home, 'hub', `models--${REPO.replace('/', '--')}`), sums = () => Object.fromEntries(readdirSync(join(root, 'snapshots'), { recursive: true, withFileTypes: true }).filter((f) => !f.isDirectory()).map((f) => join(f.parentPath, f.name)).map((f) => [relative(root, f), createHash('sha256').update(readFileSync(f)).digest('hex')]));

await until(() => ask("!!document.querySelector('.app')"), 90); await wait(1500); await press('/Skip setup/'); await wait(1000);
const got = await ask(`(async () => { const h = materialHuggingFace.hub, p = await h.planDownload({ type: 'model', repo: '${REPO}' }); const r = await h.download({ type: 'model', repo: '${REPO}', files: (p.files ?? []).map((f) => f.path ?? f) }); return { plan: Object.keys(p), n: p.files?.length, r }; })()`);
say(!!(await until(async () => (await ask(`materialHuggingFace.hub.downloads().then((d) => d.list.find((x) => x.repo === '${REPO}')?.state)`)) === 'done', 120)), 'a small real model is downloaded', JSON.stringify(got)?.slice(0, 200));
const before = sums(); console.log(`     ${Object.keys(before).length} files`);
await ask("location.hash = '#/local/backups'; true"); say(!!(await sees(`/${REPO.split('/')[1]}/`, 40)), 'it is on the page of backups');
await press('/Back up/'); await wait(800); say(!!(await sees('/forgotten password/i', 10)), 'before it starts, the app says that a forgotten password cannot be brought back'); await press('/Sign in and pick a password/');
say(!!(await until(() => ask("!!document.getElementById('user')", 'app://prompt'), 30)), 'the sign-in is a window of its own'); await fill({ user: hub.user, token: 'wrong' }); say(!!(await told('/./')), 'a wrong token is told'); await fill({ user: hub.user, token: hub.token }).catch(() => {});
await until(() => ask("!!document.getElementById('help') && !!document.getElementById('password')", 'app://prompt'), 30); await wait(500); await ask("document.getElementById('help').click(); true", 'app://prompt'); await wait(300); const password = await ask("document.getElementById('password').value", 'app://prompt'); say(password?.length > 20, 'a strong password is made with one press'); await ask("document.getElementById('form').requestSubmit(); true", 'app://prompt').catch(() => {});
say(!!(await until(() => ask("/Backed up/.test(document.querySelector('.h-dl')?.innerText)"), 180)), 'the backup is made');
const all = Buffer.concat([...hub.repos.values()].flatMap((r) => [...r.blobs.values(), ...r.manifests.values()])).toString('latin1'); say(all.length > 1e5 && ![...REPO.split('/'), 'config.json'].some((x) => all.includes(x)), 'nothing of the model can be read in what was sent', `${Math.round(all.length / 1e6)} MB in ${[...hub.repos.keys()]}`);
rmSync(root, { recursive: true, force: true }); await press('/Look for backups/'); await sees('/Open with its password|Bring it back/', 30); if (await press('/Open with its password/')) { await until(() => ask("!!document.getElementById('password')", 'app://prompt'), 30); await wait(400); await fill({ password: 'not the right one 7' }); say(!!(await told('/open/i')), 'a wrong password opens nothing'); await fill({ password }).catch(() => {}); }
await sees('/\\d files/', 30); await wait(500); await press('/Bring it back/'); await until(async () => existsSync(join(root, 'snapshots')) && Object.keys(sums()).length === Object.keys(before).length, 120); await wait(1500);
const after = existsSync(join(root, 'snapshots')) ? sums() : {}; say(Object.keys(before).length > 1 && JSON.stringify(Object.entries(before).sort()) === JSON.stringify(Object.entries(after).sort()), 'the model is back, every file the same', `${Object.keys(after).length} files`);
if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(app.pid)], { stdio: 'ignore' }); else app.kill(); await wait(1500); hub.close();
const kept = readdirSync(work, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).filter((f) => { try { const t = readFileSync(f); return t.includes(password) || t.includes(Buffer.from(password, 'utf16le')) || t.includes(hub.token); } catch { return false; } }); say(!!password && !kept.length, 'neither the password nor the token was written to the disk', kept.join(', '));
console.log(bad ? `${bad} things went wrong.` : 'Everything held.'); process.exit(bad ? 1 : 0);
