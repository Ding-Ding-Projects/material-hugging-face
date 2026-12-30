// The settings files of Codex and OpenCode, read and changed in their usual places, so that the
// terminal and the desktop programs of the same makers see the same. A change is tried on a copy with
// the maker's own program first, comments stay, and the file as it was is kept.
import { mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { applyEdits, modify, parse as readJson, printParseErrorCode } from 'jsonc-parser';
import { parse as readToml } from 'smol-toml';
import { openServer } from './codex.mjs';
import { openServer as openOther } from './opencode.mjs';
import { hide, nodeAt, shorten, unhide } from './schema.mjs';

const KEEP = 40, BIG = 2_000_000, NAME = /^[\w .@/:+*?-]{1,300}$/;
const text = (p) => readFile(p, 'utf8').catch((e) => { if (e.code === 'ENOENT') return undefined; throw new Error(`That file could not be read: ${p}`); });
export const homes = (env = process.env, home = homedir()) => ({ codex: env.CODEX_HOME || join(home, '.codex'), opencode: join(env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode') });
/** Writes beside the old file and swaps, through a link to where the file really is. */
export async function put(path, content) {
  const to = await realpath(path).catch(() => path); await mkdir(dirname(to), { recursive: true }); const t = `${to}.${randomBytes(4).toString('hex')}.new`, mode = (await stat(to).catch(() => null))?.mode;
  await writeFile(t, content, { mode: mode === undefined ? 0o600 : mode & 0o777 }); await rename(t, to);
}
const dotted = (key) => key.map((k) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : `"${k.replace(/["\\]/g, '\\$&')}"`)).join('.');
const none = (v) => v === undefined || v === null;

export function createSettings({ dir, agents, env = process.env, home = homedir(), version = '0', fetcher = fetch, known = async (id) => JSON.parse(await readFile(new URL(`./known/${id}.json`, import.meta.url), 'utf8')), now = Date.now }) {
  const kept = join(dir, 'settings-before'), told = new Map();
  /** Where a file of settings is. file: "main", or "look" for how OpenCode's own terminal looks. */
  async function place(id, folder, file = 'main') {
    if (!['codex', 'opencode'].includes(id)) throw new Error('That agent is not known here.');
    if (folder !== undefined && !(typeof folder === 'string' && isAbsolute(folder) && (await stat(folder).catch(() => null))?.isDirectory())) throw new Error('That folder is not there.');
    const h = homes(env, home); if (id === 'codex') return folder ? join(folder, '.codex', 'config.toml') : join(h.codex, 'config.toml');
    const names = file === 'look' ? ['tui.json', 'tui.jsonc'] : folder ? ['opencode.json', 'opencode.jsonc', join('.opencode', 'opencode.json'), join('.opencode', 'opencode.jsonc')] : ['opencode.json', 'opencode.jsonc', 'config.json'], base = folder ?? h.opencode;
    for (const n of names) if (await stat(join(base, n)).catch(() => null)) return join(base, n); return join(base, names[0]);
  }
  function read(id, content, path) {
    if (content === undefined || !content.trim()) return {}; if (content.length > BIG) throw new Error('That file is too large to be settings.');
    if (id === 'codex') { try { return JSON.parse(JSON.stringify(readToml(content))); } catch (e) { throw Object.assign(new Error(`There is a mistake in ${path}, line ${e.line ?? '?'}: ${String(e.message).split('\n')[0]}`), { needs: 'mend' }); } }
    const wrong = [], v = readJson(content, wrong, { allowTrailingComma: true }); if (wrong.length || typeof v !== 'object' || Array.isArray(v)) { const line = content.slice(0, wrong[0]?.offset ?? 0).split('\n').length; throw Object.assign(new Error(`There is a mistake in ${path}, line ${line}: ${wrong[0] ? printParseErrorCode(wrong[0].error) : 'these are not settings'}`), { needs: 'mend' }); } return v;
  }

  const running = async (id) => { const l = await agents.look(id); if (!l.program) throw Object.assign(new Error(`${l.name} is not on this computer yet.`), { needs: 'agent', tool: id }); return l; };
  /** What the maker says can be set, for exactly the version that runs. Without the network the list this app came with is used. */
  async function described(id, file = 'main') {
    const mine = await known(id); if (file === 'look') return { ...mine.look, version: mine.version };
    const l = await agents.look(id).catch(() => ({})), v = l.running; if (!v || v === mine.version) return { ...mine.settings, version: mine.version };
    const had = told.get(id); if (had?.version === v) return had;
    const store = join(dir, 'known', `${id}-${v}.json`); let s = await readFile(store, 'utf8').then(JSON.parse, () => undefined);
    if (!s) try { s = shorten(...(id === 'codex' ? [await published(v)] : [await spoken(l.program), '#/components/schemas/Config'])); await mkdir(dirname(store), { recursive: true }); await writeFile(store, JSON.stringify(s)); } catch { return { ...mine.settings, version: mine.version, for: v }; }
    const r = { ...s, version: v }; told.set(id, r); return r;
  }
  async function published(v) { const r = await fetcher(`https://raw.githubusercontent.com/openai/codex/rust-v${v}/codex-rs/core/config.schema.json`, { signal: AbortSignal.timeout(20_000), redirect: 'error' }); if (!r.ok) throw new Error('not there'); return r.json(); }
  async function spoken(program) { const t = await mkdtemp(join(tmpdir(), 'mhf-ask-')); try { const s = await openOther({ program, cwd: t, env: { ...env, XDG_CONFIG_HOME: join(t, 'config'), XDG_DATA_HOME: join(t, 'data'), XDG_STATE_HOME: join(t, 'state') }, args: ['--pure'] }); try { return await s.call('GET', '/doc'); } finally { await s.end(); } } finally { await rm(t, { recursive: true, force: true }).catch(() => {}); } }

  async function look({ id, folder, file }) {
    const path = await place(id, folder, file), content = await text(path); let values = {}, wrong; try { values = read(id, content, path); } catch (e) { if (e.needs !== 'mend') throw e; wrong = e.message; }
    return { path, there: content !== undefined, values: hide(values), wrong, ...(await described(id, file)) };
  }

  /** The new text of the file, made by Codex itself in a home of its own that is thrown away. */
  async function changedToml(content, edits) {
    const { program } = await running('codex'), t = await mkdtemp(join(tmpdir(), 'mhf-set-'));
    try {
      if (content !== undefined) await writeFile(join(t, 'config.toml'), content, { mode: 0o600 });
      const s = await openServer({ program, cwd: t, env: { ...env, CODEX_HOME: t }, version });
      try { await s.call('config/batchWrite', { edits: edits.map((e) => ({ keyPath: dotted(e.key), value: none(e.value) ? null : e.value, mergeStrategy: 'replace' })) }); } finally { await s.end(); }
      return (await text(join(t, 'config.toml'))) ?? '';
    } finally { await rm(t, { recursive: true, force: true }).catch(() => {}); }
  }
  const says = (program, home, cwd) => new Promise((ok) => execFile(program, ['debug', 'config', '--pure'], { cwd, windowsHide: true, timeout: 60_000, maxBuffer: 1 << 24, env: { ...env, XDG_CONFIG_HOME: home, OPENCODE_DISABLE_AUTOUPDATE: '1' } }, (e, out, err) => ok(e ? String(err || out).replace(/\x1b\[[\d;]*m/g, '').trim() || 'It was refused.' : '')));
  async function changedJson(content, edits, path, file) {
    let next = content?.trim() ? content : '{\n  "$schema": "https://opencode.ai/config.json"\n}\n'; if (file === 'look' && !content?.trim()) next = '{\n  "$schema": "https://opencode.ai/tui.json"\n}\n';
    const eol = /\r\n/.test(next) ? '\r\n' : '\n', indent = /^([ \t]+)"/m.exec(next)?.[1] ?? '  ';
    for (const e of edits) next = applyEdits(next, modify(next, e.key, none(e.value) ? undefined : e.value, { formattingOptions: { insertSpaces: !indent.startsWith('\t'), tabSize: indent.startsWith('\t') ? 4 : indent.length, eol } }));
    if (file === 'look') return next;
    // OpenCode reads the new file in a place of its own first. What it did not like before is not held against the change.
    const { program } = await running('opencode'), t = await mkdtemp(join(tmpdir(), 'mhf-set-'));
    try { const there = join(t, 'opencode'); await mkdir(there); await writeFile(join(there, 'opencode.json'), next, { mode: 0o600 }); const no = await says(program, t, t); if (no) { if (content !== undefined) { await writeFile(join(there, 'opencode.json'), content); if (await says(program, t, t)) return next; } throw new Error(`OpenCode does not take that: ${no.replaceAll(join(there, 'opencode.json'), path).slice(0, 600)}`); } } finally { await rm(t, { recursive: true, force: true }).catch(() => {}); }
    return next;
  }

  /** What was in the file, kept for a way back. Only the last ones stay. */
  async function keep(id, path, content, folder) {
    await mkdir(kept, { recursive: true }); const at = now(), name = `${id}-${at}-${randomBytes(2).toString('hex')}.json`; await writeFile(join(kept, name), JSON.stringify({ id, path, folder, at, content: content ?? null }), { mode: 0o600 });
    const all = (await readdir(kept)).filter((n) => n.startsWith(`${id}-`)).sort(); for (const n of all.slice(0, -KEEP)) await rm(join(kept, n), { force: true }); return name;
  }
  let line = Promise.resolve(); const inTurn = (f) => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
  const set = ({ id, folder, file, edits }) => inTurn(async () => {
    if (!Array.isArray(edits) || !edits.length || edits.length > 200 || !edits.every((e) => Array.isArray(e.key) && e.key.length && e.key.length < 12 && e.key.every((k) => typeof k === 'string' && NAME.test(k) && !['__proto__', 'constructor', 'prototype'].includes(k)))) throw new Error('That is not a change this app can make.');
    const path = await place(id, folder, file), content = await text(path), was = read(id, content, path);
    const clean = edits.map((e) => ({ key: e.key, value: none(e.value) ? undefined : unhide(e.value, e.key.reduce((o, k) => o?.[k], was)) })).filter((e) => e.value !== undefined || e.key.reduce((o, k) => o?.[k], was) !== undefined); if (!clean.length) return look({ id, folder, file });
    const next = id === 'codex' ? await changedToml(content, clean) : await changedJson(content, clean, path, file); read(id, next, path);
    if ((await text(path)) !== content) throw new Error('The file was changed by another program just now. Look at it again first.');
    await keep(id, path, content, folder); await put(path, next); return look({ id, folder, file });
  });
  async function olds({ id }) { const l = []; for (const n of (await readdir(kept).catch(() => [])).filter((x) => x.startsWith(`${id}-`)).sort().reverse()) try { const o = JSON.parse(await readFile(join(kept, n), 'utf8')); l.push({ name: n, at: o.at, path: o.path, folder: o.folder, empty: o.content === null, size: o.content?.length ?? 0 }); } catch { /* not ours */ } return { list: l }; }
  const putBack = ({ name }) => inTurn(async () => {
    if (!/^(codex|opencode)-\d+-[0-9a-f]{4}\.json$/.test(String(name))) throw new Error('That copy is not there any more.'); const o = await readFile(join(kept, name), 'utf8').then(JSON.parse, () => { throw new Error('That copy is not there any more.'); });
    const is = await text(o.path); await keep(o.id, o.path, is, o.folder); if (o.content === null) await rm(o.path, { force: true }); else await put(o.path, o.content); return { path: o.path };
  });

  /** A file with a mistake in it can be mended as text, here instead of in an editor. Only then does its text go to the page. */
  const broken = async ({ id, folder, file }) => { const path = await place(id, folder, file), content = await text(path); try { read(id, content, path); } catch (e) { if (e.needs === 'mend') return { path, content, wrong: e.message }; throw e; } throw new Error('There is no mistake in that file any more.'); };
  const mend = (o) => inTurn(async () => { const { path, content } = await broken(o); if (typeof o.text !== 'string') throw new Error('That is not a change this app can make.'); read(o.id, o.text, path); await keep(o.id, path, content, o.folder); await put(path, o.text); return look(o); });

  return { look, set, broken, mend, olds, putBack, place, described, keep, node: async (id, key, file) => nodeAt(await described(id, file), key), homes: () => homes(env, home), files: { text, put } };
}
