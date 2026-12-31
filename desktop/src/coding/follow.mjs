// Sessions that a person started in a terminal of their own, only to look at. The maker's own program
// reads its own sessions, by the calls it has for that; nothing is sent to them, nothing in them is
// changed, and nothing runs before the person switched this on. A step is seen once it is over,
// because only then does the program write it down.
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { openServer as openCodex, toItem as fromCodex } from './codex.mjs';
import { openServer as openOther, toItem as fromOther } from './opencode.mjs';

const ID = /^o-(codex|opencode)-([\w-]{6,80})$/, LATE = 10 * 60_000, NEW = 14 * 24 * 3600_000, STAY = 3 * 60_000;
const OFF = 'Switch on following your own terminal first.';

/** The messages of an OpenCode session as items of this app. */
export function itemsOf(messages, folder = '') {
  const out = [];
  for (const m of messages) {
    if (m.info?.role === 'user') { const text = (m.parts ?? []).filter((p) => p.type === 'text' && !p.synthetic && !p.ignored).map((p) => p.text).join('\n'); if (text) out.push({ id: m.info.id, at: m.info.time?.created, kind: 'you', text }); continue; }
    for (const p of m.parts ?? []) { const i = fromOther(p, folder); if (i && (i.text === undefined || i.text.trim())) out.push({ at: m.info?.time?.created, ...i }); }
    if (m.info?.error && m.info.error.name !== 'MessageAbortedError') out.push({ id: `${m.info.id}-e`, at: m.info.time?.created, kind: 'error', text: String(m.info.error.data?.message ?? m.info.error.name).slice(0, 2000) });
  }
  return out;
}

export function createFollow({ dir, agents, env = process.env, version = '0', home = homedir(), ours = () => new Set(), emit = () => {}, now = Date.now, every = 1200, rest = 90_000, open = { codex: openCodex, opencode: openOther } }) {
  const file = join(dir, 'follow.json'), running = new Map(), seen = new Map(), watched = new Map(), last = new Map(); let on = false;
  const ready = readFile(file, 'utf8').then((t) => { on = JSON.parse(t).on === true; }, () => {});
  /** The person's own program comes first, since those are its own files; another version might want to rearrange them. */
  async function server(tool) {
    let s = running.get(tool); if (s && (await s.ready.then((r) => r.over(), () => true))) { running.delete(tool); s = undefined; }
    if (!s) { const p = agents.look(tool).then((a) => { const program = a.own?.path ?? a.program; if (!program) throw Object.assign(new Error(`${a.name} is not on this computer yet.`), { needs: 'none' }); return open[tool]({ program, cwd: home, env, version }); }); s = { ready: p }; running.set(tool, s); p.catch(() => running.delete(tool)); }
    clearTimeout(s.timer); s.timer = setTimeout(() => { running.delete(tool); void s.ready.then((r) => r.end(), () => {}); }, rest); s.timer.unref?.(); return s.ready;
  }
  const quit = async () => { for (const w of watched.values()) clearInterval(w.timer); watched.clear(); const l = [...running.values()]; running.clear(); await Promise.all(l.map((s) => { clearTimeout(s.timer); return s.ready.then((r) => r.end(), () => {}); })); };
  const base = (id, tool, o) => ({ id, tool, outside: true, rights: 'own', yolo: false, turns: 0, ran: 0, ...o });

  const codex = {
    row: (t) => base(`o-codex-${t.id}`, 'codex', { title: (t.name || t.preview || basename(t.cwd ?? '') || 'Codex').split('\n')[0].slice(0, 120), folder: t.cwd ?? '', model: { label: t.model ?? '', own: !t.model }, at: (t.updatedAt ?? 0) * 1000, state: now() - (t.updatedAt ?? 0) * 1000 < 60_000 ? 'working' : 'idle' }),
    async list() { const s = await server('codex'), r = await s.call('thread/list', { limit: 30, sortKey: 'updated_at', modelProviders: [], sourceKinds: ['cli', 'exec', 'vscode'] }), mine = ours(); return r.data.filter((t) => !mine.has(t.id) && !t.ephemeral).map((t) => { seen.set(t.id, t.path); return codex.row(t); }); },
    /** Nothing is read again while the file of the session stays as it was. */
    async changed(key, was) { const p = seen.get(key), s = p && (await stat(p).catch(() => undefined)); return !s || !was ? { go: true, mark: s && `${s.size} ${s.mtimeMs}` } : { go: `${s.size} ${s.mtimeMs}` !== was, mark: `${s.size} ${s.mtimeMs}` }; },
    async read(key) {
      const s = await server('codex'), { thread: t } = await s.call('thread/read', { threadId: key, includeTurns: true }); if (t.path) seen.set(key, t.path); const last = t.turns.at(-1), at = (t.updatedAt ?? 0) * 1000;
      const items = t.turns.flatMap((u) => { const l = u.items.map((i) => ({ at: (u.startedAt ?? 0) * 1000 || undefined, ...clean(fromCodex(i, t.cwd)) })); if (u.error?.message) l.push({ id: `${u.id}-e`, kind: 'error', text: u.error.message }); return l; });
      return { session: { ...codex.row(t), state: last && !last.completedAt && last.status !== 'completed' && last.status !== 'failed' && now() - at < LATE ? 'working' : 'idle' }, items };
    },
  };
  const clean = (i) => Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined));
  const other = {
    row: (t, state = now() - (t.time?.updated ?? 0) < 60_000 ? 'working' : 'idle') => base(`o-opencode-${t.id}`, 'opencode', { title: String(t.title || basename(t.directory ?? '') || 'OpenCode').slice(0, 120), folder: t.directory ?? '', model: { label: t.model?.modelID ?? t.model?.id ?? '', own: !t.model }, at: t.time?.updated ?? 0, state }),
    async list() { const s = await server('opencode'), l = await s.call('GET', '/experimental/session?roots=true&limit=30'), mine = ours(); return l.filter((t) => !mine.has(t.id) && !t.parentID).map(other.row); },
    changed: async () => ({ go: true }),
    async read(key, part) {
      const s = await server('opencode'), t = await s.call('GET', `/session/${key}`), q = `directory=${encodeURIComponent(t.directory ?? '')}`, l = await s.call('GET', `/session/${key}/message?${q}${part ? '&limit=6' : ''}`), last = l.findLast((m) => m.info?.role === 'assistant'), todo = await s.call('GET', `/session/${key}/todo?${q}`).catch(() => []);
      const busy = (l.at(-1)?.info?.role === 'user' || (last && !last.info.time?.completed && !last.info.error) || last?.info?.finish === 'tool-calls') && now() - Math.max(t.time?.updated ?? 0, last?.info?.time?.created ?? 0) < LATE;
      return { session: { ...other.row(t, busy ? 'working' : 'idle'), ...(last?.info?.modelID ? { model: { label: last.info.modelID } } : {}), ...(todo?.length ? { plan: todo.map((x) => ({ text: x.content, state: { completed: 'done', in_progress: 'running', cancelled: 'refused' }[x.status] ?? 'waiting' })) } : {}) }, items: itemsOf(l, t.directory) };
    },
  };
  const of = { codex, opencode: other };
  const parse = (id) => { const m = ID.exec(String(id)); if (!m) throw new Error('That session is not known.'); if (!on) throw new Error(OFF); return { tool: m[1], key: m[2] }; };

  return {
    async list() {
      await ready; if (!on) return { on, list: [] }; const problems = {};
      const l = await Promise.all(['codex', 'opencode'].map((t) => of[t].list().catch((e) => { if (e.needs !== 'none') problems[t] = e.message; return []; }))); return { on, list: l.flat().filter((s) => now() - s.at < NEW).sort((a, b) => b.at - a.at).slice(0, 40), problems };
    },
    async set({ on: want }) { await ready; on = want === true; await mkdir(dirname(file), { recursive: true }); await writeFile(`${file}.new`, JSON.stringify({ on })); await rename(`${file}.new`, file); if (!on) await quit(); return { on }; },
    async read({ id }) { await ready; const { tool, key } = parse(id), r = await of[tool].read(key); last.set(id, { items: new Map(r.items.map((i) => [i.id, JSON.stringify(i)])), session: JSON.stringify(r.session) }); if (last.size > 20) last.delete(last.keys().next().value); return { ...r, seq: 1 }; },
    /** Looks again and again while a person watches, and tells only what is new. The watcher says every minute that it is still there. */
    async watch({ id, on: want = true }) {
      await ready; const w = watched.get(id); if (!want) { clearInterval(w?.timer); watched.delete(id); return {}; } if (w) { w.until = now() + STAY; return {}; }
      const { tool, key } = parse(id), me = { until: now() + STAY }; let mark, busy = false, at = 0; watched.set(id, me);
      me.timer = setInterval(async () => {
        if (busy) return; if (now() > me.until) { clearInterval(me.timer); watched.delete(id); return; } busy = true;
        try {
          const c = await of[tool].changed(key, mark); if (!c.go && now() - at < 15_000) return; mark = c.mark; at = now(); const was = last.get(id), r = await of[tool].read(key, !!was); if (watched.get(id) !== me) return;
          const items = was?.items ?? new Map(), session = JSON.stringify(r.session); for (const i of r.items) { const t = JSON.stringify(i); if (items.get(i.id) !== t) { items.set(i.id, t); emit({ id, item: i }); } } if (was?.session !== session) emit({ id, session: r.session }); last.set(id, { items, session });
        } catch (e) { if (/not (?:known|found)|no rollout/i.test(e.message)) { emit({ id, gone: true }); clearInterval(me.timer); watched.delete(id); } } finally { busy = false; }
      }, every); return {};
    },
    close: quit,
  };
}
