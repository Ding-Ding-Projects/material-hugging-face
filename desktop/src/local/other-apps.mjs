// The settings of two other desktop apps, Claude and Codex, written the way their makers describe:
// Claude's third-party inference configuration and Codex's config.toml. Every file is kept as it was
// before the first change, and undoing puts exactly those bytes back.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { access, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'smol-toml';

export const NAME = 'Material Hugging Face', PROVIDER = 'material_hugging_face';
const sum = (b) => createHash('sha256').update(b).digest('hex');
const bytes = (p) => readFile(p).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
const there = (p) => access(p).then(() => true, () => false);
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const text = (b) => (b.subarray(0, 3).equals(BOM) ? b.subarray(3) : b).toString('utf8');

/** Where both apps keep their settings. */
export function places({ platform = process.platform, env = process.env, home = homedir() } = {}) {
  const roaming = env.APPDATA ?? join(home, 'AppData', 'Roaming'), local = env.LOCALAPPDATA ?? join(home, 'AppData', 'Local');
  const base = platform === 'win32' ? { third: join(local, 'Claude-3p'), usual: join(roaming, 'Claude') }
    : platform === 'darwin' ? { third: join(home, 'Library', 'Application Support', 'Claude-3p'), usual: join(home, 'Library', 'Application Support', 'Claude') }
      : { third: join(env.XDG_CONFIG_HOME ?? join(home, '.config'), 'Claude-3p'), usual: join(env.XDG_CONFIG_HOME ?? join(home, '.config'), 'Claude') };
  return { ...base, packages: platform === 'win32' ? join(local, 'Packages') : undefined, codex: join(env.CODEX_HOME || join(home, '.codex'), 'config.toml') };
}
/** An app from a Windows package can keep its files in a folder of the package. Those are changed too. */
async function claudeFolders(p) {
  const out = [{ third: p.third, usual: p.usual, main: true }];
  if (p.packages) for (const n of await readdir(p.packages).catch(() => [])) {
    if (!/^Claude_[a-z0-9]+$/i.test(n)) continue;
    const c = join(p.packages, n, 'LocalCache'), third = join(c, 'Local', 'Claude-3p'), usual = join(c, 'Roaming', 'Claude');
    if (await there(third) || await there(usual)) out.push({ third, usual });
  }
  return out;
}
/** Settings given by an organization win over a person's own, so then nothing is changed. */
export async function managed({ platform = process.platform, run = execFile } = {}) {
  if (platform === 'linux') return there('/etc/claude-desktop/managed-settings.json');
  if (platform === 'darwin') return (await Promise.all([there('/Library/Managed Preferences/com.anthropic.claudefordesktop.plist'), readdir('/Library/Managed Preferences').then(async (l) => (await Promise.all(l.map((u) => there(join('/Library/Managed Preferences', u, 'com.anthropic.claudefordesktop.plist'))))).some(Boolean), () => false)])).some(Boolean);
  const reg = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
  for (const hive of ['HKLM', 'HKCU']) if (await new Promise((ok) => run(reg, ['query', `${hive}\\SOFTWARE\\Policies\\Claude`, '/s'], { windowsHide: true, timeout: 10_000 }, (e, out) => ok(!e && /REG_/.test(String(out)))))) return true;
  return false;
}

const object = (b, path) => {
  if (!b || !text(b).trim()) return {};
  try { const o = JSON.parse(text(b)); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch { /* told below */ }
  throw new Error(`The settings file ${path} cannot be read, so nothing was changed. Mend it or move it away first.`);
};
const json = (o) => Buffer.from(`${JSON.stringify(o, null, 2)}\n`);

/** What Claude is told: where to ask, with which key, and the names of the models. */
export const claudeProfile = ({ address, key, models }) => ({
  inferenceProvider: 'gateway', inferenceGatewayBaseUrl: address, inferenceGatewayApiKey: key, inferenceGatewayAuthScheme: 'bearer', modelDiscoveryEnabled: false,
  inferenceModels: models.map((m) => ({ name: m.id, labelOverride: m.label, ...(m.tier ? { anthropicFamilyTier: m.tier } : {}) })), chatTabEnabled: true, isClaudeCodeForDesktopEnabled: true,
});
async function planClaude(p, link) {
  const out = [], id = link.profile ?? randomUUID();
  for (const f of await claudeFolders(p)) {
    const lib = join(f.third, 'configLibrary'), meta = join(lib, '_meta.json'), was = await bytes(meta), m = object(was, meta), entries = Array.isArray(m.entries) ? m.entries.filter((e) => e?.id !== id) : [];
    out.push({ path: join(lib, `${id}.json`), was: null, now: json(claudeProfile(link)), kind: 'own' });
    out.push({ path: meta, was, now: json({ ...m, appliedId: id, entries: [...entries, { id, name: NAME }] }), kind: 'meta', id, before: m.appliedId });
    for (const c of [join(f.third, 'claude_desktop_config.json'), join(f.usual, 'claude_desktop_config.json')]) {
      const b = await bytes(c); if (!b && !(f.main && c.startsWith(f.third))) continue; // the usual file is only changed where there is one
      const o = object(b, c); out.push({ path: c, was: b, now: json({ ...o, deploymentMode: '3p' }), kind: 'mode', before: o.deploymentMode });
    }
  }
  return { files: out, profile: id };
}

const KEYS = ['model', 'model_provider', 'model_catalog_json', 'web_search'];
const FROM = `# >>> ${NAME}: these lines are its own and go away when you disconnect`, TO = `# <<< ${NAME}`;
/** config.toml with other values for a few keys at its top and one provider more. All other text stays. */
export function editToml(before, { values, provider }) {
  const nl = before.includes('\r\n') ? '\r\n' : '\n', lines = before.split(/\r?\n/), first = lines.findIndex((l) => /^\s*\[/.test(l)), end = first < 0 ? lines.length : first;
  const top = lines.slice(0, end).filter((l) => !KEYS.some((k) => new RegExp(`^\\s*(${k}|"${k}"|'${k}')\\s*=`).test(l)) || !Object.keys(values).some((k) => new RegExp(`^\\s*["']?${k}["']?\\s*=`).test(l)));
  while (top.length && !top.at(-1).trim()) top.pop();
  const rest = lines.slice(end); while (rest.length && !rest.at(-1).trim()) rest.pop();
  const v = (x) => (typeof x === 'string' ? JSON.stringify(x) : String(x)), row = (o) => Object.entries(o).map(([k, x]) => `${k} = ${v(x)}`);
  const out = [FROM, ...row(values), TO, ...(top.length ? ['', ...top] : []), ...(rest.length ? ['', ...rest] : []), '', FROM, `[model_providers.${PROVIDER}]`, ...row(provider), TO, ''].join(nl);
  let a, b; try { a = parse(before); } catch { throw new Error('Codex\'s settings file cannot be read, so nothing was changed. Mend it or move it away first.'); }
  // The proof that nothing else changed: read back, both files say the same apart from these keys.
  try { b = parse(out); } catch { b = {}; }
  const { [PROVIDER]: mine, ...others } = b.model_providers ?? {}, left = { ...b }; delete left.model_providers; if (Object.keys(others).length || a.model_providers) left.model_providers = others;
  const plain = { ...a }; for (const k of Object.keys(values)) { delete plain[k]; delete left[k]; }
  if (plain.model_providers) { plain.model_providers = { ...plain.model_providers }; delete plain.model_providers[PROVIDER]; }
  if (!isDeepStrictEqual(JSON.parse(JSON.stringify(plain)), JSON.parse(JSON.stringify(left))) || !isDeepStrictEqual({ ...mine }, provider)) throw new Error('Codex\'s settings file is written in a way this app does not change safely, so it was left as it is.');
  return out;
}
/** Our own lines taken out of a file that was changed by someone else since, with the old values back. */
export function takeOut(now, before) {
  const nl = now.includes('\r\n') ? '\r\n' : '\n', out = []; let inside = false;
  for (const l of now.split(/\r?\n/)) { if (l === FROM) { inside = true; continue; } if (inside) { if (l === TO) inside = false; continue; } out.push(l); }
  while (out.length && !out[0].trim()) out.shift();
  while (out.length && !out.at(-1).trim()) out.pop();
  const old = before.split(/\r?\n/), end = old.findIndex((l) => /^\s*\[/.test(l)), has = new Set(Object.keys(parse(out.join('\n'))));
  const back = old.slice(0, end < 0 ? old.length : end).filter((l) => KEYS.some((k) => !has.has(k) && new RegExp(`^\\s*["']?${k}["']?\\s*=`).test(l)));
  const text = [...back, ...(back.length && /^\s*\[/.test(out[0] ?? '') ? [''] : []), ...out, ''].join(nl); parse(text); return text;
}
/** The list of models Codex shows, in the form its maker gives for a list of one's own. */
export const catalog = (models) => ({
  models: models.map((m, i) => ({
    slug: m.id, display_name: m.label, description: m.source === 'hub' ? 'Runs at Hugging Face' : 'Runs on this computer', base_instructions: 'You are a coding agent working in the user\'s folder on their computer. Help them with their task: read before you change, keep changes small, run what proves them, and say plainly what you did.',
    supported_reasoning_levels: [], shell_type: 'shell_command', visibility: 'list', supported_in_api: true, priority: i, support_verbosity: false, truncation_policy: { mode: 'tokens', limit: 10_000 }, experimental_supported_tools: [], ...(m.context ? { context_window: m.context } : {}),
  })),
});
async function planCodex(p, link, dir) {
  const list = join(dir, 'codex-models.json'), was = await bytes(p.codex);
  const now = editToml(was ? text(was) : '', {
    values: { model: link.models[0].id, model_provider: PROVIDER, model_catalog_json: list, web_search: 'disabled' },
    provider: { name: NAME, base_url: `${link.address}/v1`, wire_api: 'responses', experimental_bearer_token: link.key },
  });
  return { files: [{ path: list, was: null, now: json(catalog(link.models)), kind: 'own' }, { path: p.codex, was, now: Buffer.from(now), kind: 'toml' }] };
}

async function put(path, data) {
  await mkdir(dirname(path), { recursive: true });
  const mode = await stat(path).then((s) => s.mode & 0o777, () => 0o600), fresh = `${path}.${randomBytes(4).toString('hex')}.new`;
  try { await writeFile(fresh, data, { mode }); await rename(fresh, path); } catch (e) { await rm(fresh, { force: true }); throw e; }
}

/** dir is a folder of this app, where the old files are kept until they are put back. */
export function createOtherApps({ dir, where = places(), isManaged = managed }) {
  const file = join(dir, 'connected.json');
  const load = async () => { const b = await bytes(file); if (!b) return {}; try { return JSON.parse(b.toString('utf8')); } catch { return {}; } };
  const save = async (s) => put(file, JSON.stringify(s, null, 2));
  async function undoFiles(files) {
    const kept = [];
    for (const f of [...files].reverse()) {
      const now = await bytes(f.path), was = f.kept ? await bytes(join(dir, f.kept)) : null;
      if (f.kept && !was) throw new Error(`The kept copy of ${f.path} is gone, so that file was left as it is.`);
      if (f.kind === 'own') { await rm(f.path, { force: true }); continue; }
      if (now && sum(now) === f.sum) { if (was) await put(f.path, was); else await rm(f.path, { force: true }); continue; }
      if (!now) { continue; } // the person or the app took it away, and that stands
      // Changed since: only what is ours goes, so that nothing written later is lost.
      if (f.kind === 'toml') { await put(f.path, takeOut(text(now), was ? text(was) : '')); kept.push(f.path); continue; }
      const o = object(now, f.path);
      if (f.kind === 'meta') { o.entries = (Array.isArray(o.entries) ? o.entries : []).filter((e) => e?.id !== f.id); if (o.appliedId === f.id) { if (f.before && o.entries.some((e) => e?.id === f.before)) o.appliedId = f.before; else delete o.appliedId; } }
      if (f.kind === 'mode' && o.deploymentMode === '3p') { if (f.before === undefined) delete o.deploymentMode; else o.deploymentMode = f.before; }
      await put(f.path, json(o)); kept.push(f.path);
    }
    return kept;
  }
  let line = Promise.resolve(); const serial = (f) => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
  const undo = async (app) => { const s = await load(), c = s[app]; if (!c) return { changed: [] }; const changed = await undoFiles(c.files); delete s[app]; await save(s); for (const f of c.files) if (f.kept) await rm(join(dir, f.kept), { force: true }); return { changed }; };
  return {
    list: load,
    /** The files a connection would touch, before anything is written. */
    async look(app) { const s = (await load())[app]; if (s) return s.files.map((f) => ({ path: f.path, own: f.kind === 'own' })); const link = { address: 'http://127.0.0.1:1', key: 'x', models: [{ id: 'm', label: 'm' }] }; return (app === 'claude' ? await planClaude(where, link) : await planCodex(where, link, dir)).files.map((f) => ({ path: f.path, own: f.kind === 'own', there: !!f.was })); },
    undo: (app) => serial(() => undo(app)),
    connect: (app, link) => serial(async () => {
      if (app === 'claude' && await isManaged()) throw new Error('An organization manages the settings of Claude on this computer, so they cannot be changed from here.');
      await undo(app);
      const { files, profile } = app === 'claude' ? await planClaude(where, link) : await planCodex(where, link, dir), done = [];
      try {
        for (const f of files) {
          const kept = f.was ? `kept-${app}-${randomBytes(6).toString('hex')}` : undefined;
          if (kept) await put(join(dir, kept), f.was);
          done.push({ path: f.path, kind: f.kind, id: f.id, before: f.before, kept, sum: sum(f.now) });
          await put(f.path, f.now);
        }
        await save({ ...(await load()), [app]: { key: link.key, port: Number(new URL(link.address).port), models: link.models, at: Date.now(), profile, files: done } });
      } catch (e) { await undoFiles(done).catch(() => {}); throw e; }
      return done.map((f) => f.path);
    }),
  };
}
