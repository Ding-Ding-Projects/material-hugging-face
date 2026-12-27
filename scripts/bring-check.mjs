// The programs this app brings along, fetched from their makers for real and started once.
import { execFile } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, delimiter, join } from 'node:path';
import { createBring, onPath, PROGRAMS } from '../desktop/src/local/bring.mjs';

const root = mkdtempSync(join(tmpdir(), 'mhf-bring-')), sys = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32') : '/usr/bin:/bin';
// A path without what the check's own computer brings, so that everything is really fetched.
const env = { ...process.env }; for (const k of Object.keys(env)) if (k.toUpperCase() === 'PATH') delete env[k]; env.PATH = process.platform === 'win32' ? sys : '/nowhere';
// Many checks share one address of GitHub's, so this one says who it is to be let in.
const fetcher = (u, o = {}) => fetch(u, process.env.GITHUB_TOKEN && String(u).startsWith('https://api.github.com/') ? { ...o, headers: { ...o.headers, authorization: `Bearer ${process.env.GITHUB_TOKEN}` } } : o);
const b = createBring({ root: () => root, env, fetcher }), bad = [];
const say = (file, args) => new Promise((ok) => execFile(file, args, { timeout: 60_000, windowsHide: true, shell: /\.(cmd|bat)$/i.test(file), env: { ...process.env, PATH: [dirname(file), process.env.PATH].join(delimiter) } }, (e, out, err) => ok(`${e ? `FAILED ${e.message.slice(0, 200)} ` : ''}${String(out || err).trim().split('\n')[0]}`)));
for (const id of [...Object.keys(PROGRAMS), 'node', ...(process.platform === 'win32' ? ['claude'] : [])]) {
  if (!b.can(id)) { console.log(id, 'is not offered here'); continue; }
  const at = Date.now(); let size = 0;
  try { const p = await b.need(id, (t) => { size = Math.max(size, t.total ?? 0); }), said = await say(id === 'codium' && process.platform === 'win32' ? join(dirname(p), 'bin', 'codium.cmd') : p, id === '7zz' ? ['i'] : PROGRAMS[id]?.args ?? ['--version']); console.log(id, `${Math.round(size / 1e6)} MB`, `${Math.round((Date.now() - at) / 1000)} s`, said); if (said.startsWith('FAILED')) bad.push(id); } catch (e) { console.log(id, 'FAILED', e.message); bad.push(id); }
}
const npx = onPath('npx', { env }); console.log('npx', npx && existsSync(npx) ? await say(npx, ['--version']) : 'MISSING'); if (!npx) bad.push('npx');
console.log(bad.length ? `Not right: ${bad.join(', ')}` : 'All right.'); process.exit(bad.length ? 1 : 0);
