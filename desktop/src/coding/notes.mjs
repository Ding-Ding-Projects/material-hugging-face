// What people write for the two agents in files of their own: helpers, skills, commands of their own
// and the standing instructions. Each file is only touched on a press, and kept as it was first.
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, sep } from 'node:path';
import { parse as readToml, stringify as writeToml } from 'smol-toml';
import { homes } from './settings.mjs';

const MOST = 1_000_000, NAME = /^[a-z0-9][a-z0-9_-]{0,63}(\/[a-z0-9][a-z0-9_-]{0,63}){0,3}$/i, RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
const text = (p) => readFile(p, 'utf8').catch((e) => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return undefined; throw e; });

export function createNotes({ settings, dir, env = process.env, home = homedir(), now = Date.now }) {
  const at = homes(env, home), gone = join(dir, 'settings-before', 'gone');
  /** Where each kind of file lies. The first folder is where a new one goes. */
  function kinds(id, folder) {
    const shared = join(folder ?? home, '.agents', 'skills');
    if (id === 'codex') { const base = folder ? join(folder, '.codex') : at.codex; return { helper: { dirs: [join(base, 'agents')], end: '.toml' }, skill: { dirs: [shared], inside: 'SKILL.md' }, ...(folder ? {} : { command: { dirs: [join(base, 'prompts')], end: '.md' } }), rules: { file: folder ? join(folder, 'AGENTS.md') : join(base, 'AGENTS.md') } }; }
    if (id === 'opencode') { const base = folder ? join(folder, '.opencode') : at.opencode; return { helper: { dirs: [join(base, 'agents'), join(base, 'agent')], end: '.md' }, skill: { dirs: [join(base, 'skills'), join(base, 'skill'), shared], inside: 'SKILL.md' }, command: { dirs: [join(base, 'commands'), join(base, 'command')], end: '.md' }, rules: { file: folder ? join(folder, 'AGENTS.md') : join(base, 'AGENTS.md') } }; }
    throw new Error('That agent is not known here.');
  }
  const kindOf = (id, folder, kind) => { const k = kinds(id, folder), v = Object.hasOwn(k, kind) && k[kind]; if (!v) throw new Error('That kind of file is not known here.'); return v; };
  async function found(k) {
    const out = []; if (k.file) { const t = await text(k.file); return t === undefined ? [] : [{ name: basename(k.file), path: k.file, text: t.slice(0, MOST) }]; }
    for (const d of k.dirs) { const walk = async (p, deep) => { for (const e of await readdir(p, { withFileTypes: true }).catch(() => [])) { const f = join(p, e.name), folderToo = e.isDirectory() || (e.isSymbolicLink() && (await stat(f).catch(() => null))?.isDirectory());
      if (k.inside && folderToo) { const t = await text(join(f, k.inside)); if (t !== undefined) { out.push({ name: relative(d, f).split(sep).join('/'), path: join(f, k.inside), text: t.slice(0, MOST), more: (await readdir(f)).length - 1 }); continue; } }
      if (folderToo) { if (deep < 3) await walk(f, deep + 1); } else if (!k.inside && e.name.endsWith(k.end)) { const t = await text(f); if (t !== undefined) out.push({ name: relative(d, f).split(sep).join('/').slice(0, -k.end.length), path: f, text: t.slice(0, MOST) }); } } }; await walk(d, 0); }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  /** Everything there is. A helper of Codex comes as its fields, since the page cannot read that format. */
  async function list({ id, folder }) {
    const out = {}; for (const [n, k] of Object.entries(kinds(id, folder))) out[n] = (await found(k)).map((x) => { if (k.end !== '.toml') return x; try { return { ...x, fields: JSON.parse(JSON.stringify(readToml(x.text))) }; } catch (e) { return { ...x, wrong: String(e.message).split('\n')[0] }; } });
    return { kinds: out, new: Object.fromEntries(Object.entries(kinds(id, folder)).map(([n, k]) => [n, k.file ?? k.dirs[0]])) };
  }
  async function which(id, folder, kind, name) {
    const k = kindOf(id, folder, kind); if (k.file) return { k, path: k.file }; if (typeof name !== 'string' || !NAME.test(name) || name.split('/').some((x) => RESERVED.test(x))) throw new Error('Use letters, numbers and hyphens for the name.');
    const was = (await found(k)).find((x) => x.name === name); return { k, path: was?.path ?? (k.inside ? join(k.dirs[0], ...name.split('/'), k.inside) : join(k.dirs[0], ...name.split('/')) + k.end), was };
  }
  async function set({ id, folder, kind, name, text: content, fields, fresh }) {
    const { k, path, was } = await which(id, folder, kind, name); if (fresh && was) throw new Error('There is one with that name already.');
    if (k.end === '.toml') { if (!fields?.name || !fields?.description || !fields?.developer_instructions) throw new Error('A helper needs a name, a description and instructions.'); content = writeToml(JSON.parse(JSON.stringify(fields))); }
    if (typeof content !== 'string' || content.length > MOST) throw new Error('That is too long for such a file.'); const old = await text(path); if (old === content) return { path };
    await settings.keep(id, path, old, folder); await settings.files.put(path, content); return { path };
  }
  /** Removed from its place. A skill can hold more files, so its whole folder is kept beside the old settings. */
  async function drop({ id, folder, kind, name }) {
    const { k, path } = await which(id, folder, kind, name), old = await text(path); if (old === undefined) return {}; await settings.keep(id, path, old, folder);
    if (k.inside) { const d = dirname(path), to = join(gone, `${now()}-${randomBytes(2).toString('hex')}-${basename(d)}`); await mkdir(gone, { recursive: true }); await cp(d, to, { recursive: true, dereference: false }); await rm(d, { recursive: true, force: true }); return { kept: to }; }
    await rm(path, { force: true }); return {};
  }
  return { list, set, drop };
}
