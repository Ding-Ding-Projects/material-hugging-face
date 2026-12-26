// Finds the session files that coding agents keep on this computer, only when a person asks for it, and reads
// one of them. The page never names a path: it gets a key for each file that was found here.
import { createReadStream } from 'node:fs';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { homedir, hostname, userInfo } from 'node:os';
import { join } from 'node:path';

const HOMES = [['Claude Code', '.claude/projects'], ['Codex', '.codex/sessions'], ['Factory Droid', '.factory/sessions'], ['Pi', '.pi/agent/sessions'], ['Hermes', '.hermes/sessions']];
const LIMIT = 200 * 1024 * 1024, MOST = 2000, DEEP = 6;
const found = new Map();
let next = 1;

async function walk(dir, deep, out) {
  let list;
  try { list = await readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    if (out.length >= MOST) return;
    const p = join(dir, e.name);
    // A link could lead out of the folder, so none is followed.
    if (e.isDirectory() && deep > 0) await walk(p, deep - 1, out);
    else if (e.isFile() && /\.jsonl?$/i.test(e.name)) out.push(p);
  }
}

const words = (x) => (typeof x === 'string' ? x : Array.isArray(x) ? x.map((y) => (typeof y?.text === 'string' ? y.text : '')).join(' ') : '');
/** The first thing a person asked, from the start of the file only. */
async function firstAsked(path) {
  const from = createReadStream(path, { end: 400_000 });
  let title = '', n = 0;
  try {
    for await (const line of createInterface({ input: from })) {
      if (++n > 120) break;
      let r; try { r = JSON.parse(line); } catch { continue; }
      if (r?.type === 'summary' && r.summary) { title = String(r.summary); break; }
      if (r?.type === 'session_start' && r.title) { title = String(r.title); break; }
      const m = r?.message?.role ? r.message : r?.payload?.role ? r.payload : r?.role ? r : undefined;
      if (m?.role !== 'user' || r.isMeta) continue;
      const said = words(m.content).trim();
      if (said && !said.startsWith('<')) { title = said; break; }
    }
  } catch { /* the name of the file stands in */ } finally { from.destroy(); }
  return title.split('\n')[0].slice(0, 120);
}

const answer = (value) => ({ ok: true, output: JSON.stringify(value) });
export async function runSessions(op, { home = homedir() } = {}) {
  if (op.op === 'trace-find') {
    found.clear();
    const all = [], folders = [];
    for (const [from, at] of HOMES) {
      const files = [];
      await walk(join(home, ...at.split('/')), DEEP, files);
      if (files.length) folders.push({ from, count: files.length });
      for (const path of files) { const s = await lstat(path).catch(() => undefined); if (s?.isFile() && s.size) all.push({ from, path, size: s.size, at: s.mtimeMs }); }
    }
    all.sort((a, b) => b.at - a.at);
    const list = all.slice(0, 400);
    for (let i = 0; i < list.length; i += 16) await Promise.all(list.slice(i, i + 16).map(async (x) => { x.title = await firstAsked(x.path); }));
    const user = (() => { try { return userInfo().username; } catch { return ''; } })();
    return answer({
      folders, more: all.length - list.length, names: [...new Set([home, user, hostname()].filter((x) => x && x.length > 2))],
      list: list.map(({ path, ...x }) => { const key = `s${next++}`; found.set(key, path); return { key, name: path.split(/[\\/]/).pop(), ...x }; }),
    });
  }
  if (op.op === 'trace-read') {
    const path = found.get(op.key);
    if (!path) return { ok: false, output: '', error: 'That session is no longer in the list. Look again.', errorZh: '呢個工作階段已經唔喺清單，再搵一次。' };
    const s = await lstat(path).catch(() => undefined);
    if (!s?.isFile()) return { ok: false, output: '', error: 'That file is gone.', errorZh: '個檔案唔見咗。' };
    if (s.size > LIMIT) return { ok: false, output: '', error: 'It is larger than 200 MB.', errorZh: '佢大過 200 MB。' };
    return { ok: true, output: await readFile(path, 'utf8') };
  }
  return { ok: false, output: '', error: 'That action is not known.' };
}
