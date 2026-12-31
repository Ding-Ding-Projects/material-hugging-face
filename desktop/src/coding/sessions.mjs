// The coding sessions of this app: who works in which folder with which model, what was said and
// done, what waits for a yes, and how to take changes back. Everything that shows or steers a
// session, inside the window or outside of it, goes through here.
import { randomBytes } from 'node:crypto';
import { appendFile, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse } from 'node:path';
import { AGENTS } from './get.mjs';
import { createCopies, LEFT_OUT } from './copies.mjs';
import { openCodex } from './codex.mjs';
import { openOpenCode } from './opencode.mjs';

export const LEVELS = ['read', 'ask', 'edit', 'folder', 'yolo'];
const ID = /^s-[0-9a-f]{12}$/, IDLE = 30 * 60_000, KEEP = 3000, LONG = 65_536;
const inGit = (p) => p === '.git' || p.startsWith('.git/');
const fail = (text, more = {}) => { throw Object.assign(new Error(text), more); };
const write = async (file, value) => { await mkdir(dirname(file), { recursive: true }); const t = `${file}.${randomBytes(4).toString('hex')}`; await writeFile(t, JSON.stringify(value)); await rename(t, file); };
/** The model as a person chose it, put right or refused. */
export function cleanModel(m) {
  if (m?.own) return { own: true, ...(m.name ? { name: String(m.name).slice(0, 200) } : {}), label: String(m.label ?? m.name ?? '').slice(0, 120) };
  const context = Number(m?.context) > 0 ? Math.min(2_000_000, Math.max(4096, Math.round(m.context))) : undefined;
  if (typeof m?.hub === 'string' && /^[\w.-]+\/[\w.-]+(:[\w.-]+)?$/.test(m.hub)) return { hub: m.hub, label: String(m.label ?? m.hub.split('/')[1]).slice(0, 120), ...(context ? { context } : {}) };
  const w = m?.what; if (['ollama', 'file', 'repo', 'server'].includes(w?.kind)) return { what: w, label: String(m.label ?? w.model ?? w.repo ?? basename(w.path ?? '')).slice(0, 120), context: context ?? 32_768 };
  return fail('Choose a model first.');
}

export function createSessions({ dir, agents, prepare, lend, unlend = () => {}, held = async () => undefined, version = '0', env = process.env, now = Date.now, open = { codex: openCodex, opencode: openOpenCode }, copies = createCopies({ root: join(dir, 'copies') }), idle = IDLE }) {
  const all = new Map(), listeners = new Set(), root = join(dir, 'sessions'), prefsFile = join(dir, 'choices.json');
  let prefs = { yolo: { always: false, folders: [] }, leave: LEFT_OUT, outside: { yolo: false }, last: {} };
  const emit = (e) => { for (const l of listeners) { try { l(e); } catch { /* a listener's own trouble */ } } };
  const savePrefs = () => write(prefsFile, prefs);
  const ready = (async () => {
    const p = await readFile(prefsFile, 'utf8').then(JSON.parse, () => null); if (p) prefs = { ...prefs, ...p, yolo: { ...prefs.yolo, ...p.yolo }, outside: { ...prefs.outside, ...p.outside } };
    for (const n of await readdir(root).catch(() => [])) { if (!ID.test(n)) continue; const a = await readFile(join(root, n, 'about.json'), 'utf8').then(JSON.parse, () => null); if (!a) continue; const s = { ...a, items: undefined, queue: [], live: undefined }; if (['starting', 'working', 'asking'].includes(s.state)) { s.state = 'idle'; s.cut = true; } s.step = undefined; s.yes = undefined; all.set(n, s); }
  })();
  const get = (id) => all.get(id) ?? fail('That session is not known.');
  async function items(s) { if (!s.items) { const l = await readFile(join(root, s.id, 'items.json'), 'utf8').then(JSON.parse, () => []); s.items ??= new Map(l.map((i) => [i.id, i.open ? { ...i, open: false } : ['running'].includes(i.state) ? { ...i, state: 'failed' } : i])); } return s.items; }
  const shown = (s) => ({ id: s.id, tool: s.tool, title: s.title, folder: s.folder, model: s.model, context: s.model?.context, rights: s.rights, yolo: s.rights === 'yolo', yoloSince: s.yoloSince, scope: s.scope, helper: s.helper, effort: s.effort, state: s.state, step: s.step, error: s.error, needs: s.needs, note: s.note, at: s.at, made: s.made, tokens: s.tokens, yes: s.yes, plan: s.plan, turns: s.turns.length, ran: s.ran, cut: s.cut, copies: s.copies !== false, left: s.left, share: s.share, live: !!s.live, files: s.files, seq: s.seq, archived: s.archived });
  const timers = new Map();
  function keep(s, soon = 700) { if (timers.has(s.id)) return; timers.set(s.id, setTimeout(() => { timers.delete(s.id); void flush(s); }, soon)); }
  const lines = new Map();
  const flush = (s) => { const p = (lines.get(s.id) ?? Promise.resolve()).then(async () => { if (s.gone) return; const { items: i, live, queue, seen, watch, ...a } = s; if (i) await write(join(root, s.id, 'items.json'), [...i.values()].slice(-KEEP)); await write(join(root, s.id, 'about.json'), a); }).catch(() => {}); lines.set(s.id, p); return p; };
  const change = (s, o = {}) => { Object.assign(s, o); s.seq++; emit({ id: s.id, seq: s.seq, session: shown(s) }); keep(s); };
  function put(s, item) { const was = s.items.get(item.id), i = { at: was?.at ?? item.at ?? now(), ...was, ...item, seq: ++s.seq }; for (const k of Object.keys(i)) if (i[k] === undefined) delete i[k]; s.items.set(i.id, i); if (i.kind === 'run' && !was) s.ran = (s.ran ?? 0) + 1; emit({ id: s.id, seq: s.seq, item: i }); keep(s); return i; }

  /** One yes from the ones a person gave ahead. It is counted down before the answer goes out, so there are never more yeses than were given. */
  function spend(s, live, id) {
    const i = s.items.get(id); if (!(s.yes?.left > 0) || !i?.open || i.what === 'question' || (i.beyond && !s.yes.beyond) || !i.choices.includes('once') || !live.agent) return false;
    const n = s.yes.used + 1; s.yes = { ...s.yes, left: s.yes.left - 1, used: n };
    put(s, { ...i, open: false, answer: 'once', credit: n }); const about = s.items.get(i.about); if (about) put(s, { ...about, credit: n });
    if (live.agent.answer(id, 'once') === false) { s.yes = { ...s.yes, left: s.yes.left + 1, used: n - 1 }; put(s, { ...i, open: false, answer: 'gone', credit: 0 }); }
    change(s, {}); return true;
  }
  /** What an open agent says, taken into the session. */
  const hear = (s, live) => (e) => {
    if (s.live !== live && !live.opening) return; s.seen = now();
    if (e.item) { if (e.item.kind === 'you') { if ([...s.items.values()].some((i) => i.echo === e.item.id)) return; const mine = [...s.items.values()].findLast((i) => i.kind === 'you' && i.mine && i.text === e.item.text && !i.met); if (mine) { mine.met = true; mine.echo = e.item.id; return; } } put(s, e.item); }
    if (e.more) { const i = s.items.get(e.more.item); if (!i) return; i[e.more.field] = ((i[e.more.field] ?? '') + e.more.text).slice(-4 * LONG); i.seq = ++s.seq; emit({ id: s.id, seq: s.seq, more: e.more }); keep(s, 3000); }
    if (e.ask) { if (s.rights === 'yolo' && e.ask.what !== 'question') { live.agent?.answer(e.ask.id, 'once'); return; } put(s, { kind: 'ask', open: true, ...e.ask, id: e.ask.id, about: e.ask.item }); if (!spend(s, live, e.ask.id)) change(s, { state: 'asking' }); }
    if (e.closed) { const i = s.items.get(e.closed); if (i?.open) put(s, { ...i, open: false, answer: i.answer ?? 'gone' }); if (s.state === 'asking' && ![...s.items.values()].some((x) => x.open)) change(s, { state: 'working' }); }
    if (e.plan) change(s, { plan: e.plan });
    if (e.note) change(s, { note: e.note });
    if (e.title && !s.named) change(s, { title: String(e.title).slice(0, 120), ...(e.share !== undefined ? { share: e.share } : {}) }); else if (e.share !== undefined) change(s, { share: e.share });
    if (e.tokens) { const t = e.tokens, was = s.tokens ?? { in: 0, out: 0 }; if (t.add) { live.used ??= new Map(); const o = live.used.get(t.add.id) ?? { in: 0, out: 0 }; live.used.set(t.add.id, { in: t.add.in, out: t.add.out }); change(s, { tokens: { in: was.in + t.add.in - o.in, out: was.out + t.add.out - o.out, now: t.now, window: t.window ?? was.window } }); } else change(s, { tokens: { in: t.in, out: t.out, now: t.now, window: t.window ?? was.window } }); }
    if (e.failed) live.failed = e.failed;
    if (e.turn === 'working') change(s, { state: 'working', error: undefined, note: undefined });
    if (e.turn === 'idle' || e.turn === 'failed') void turnOver(s, live, { error: e.error ?? live.failed, stopped: e.stopped });
    if (e.gone) { const was = s.live === live; if (was) s.live = undefined; unlend(s.id); if (was && (s.state === 'working' || s.state === 'asking' || live.opening)) void turnOver(s, live, { error: live.ended ? undefined : e.gone, stopped: live.ended }); else if (was) change(s, {}); }
  };
  async function turnOver(s, live, { error, stopped }) {
    if (live.closing) return; live.failed = undefined;
    for (const i of s.items.values()) { if (i.open) put(s, { ...i, open: false, answer: 'gone' }); if (i.state === 'running') put(s, { ...i, state: stopped ? 'refused' : 'done' }); }
    const t = s.turns.at(-1);
    if (t && !t.after && t.before) try { const c = await copies.take(s.folder, { leave: prefs.leave, before: t.before }); t.after = c.id; const l = await copies.compare(t.before, t.after); t.files = l.filter((f) => !inGit(f.path)).slice(0, 2000); t.git = l.some((f) => inGit(f.path)); s.left = c.left.slice(0, 50); } catch (e) { t.error = e.message; }
    if (t) t.end = now(); const first = s.turns.find((x) => x.before), last = s.turns.findLast((x) => x.after);
    if (first && last) s.files = (await copies.compare(first.before, last.after).catch(() => [])).filter((f) => !inGit(f.path)).slice(0, 2000);
    if (error) put(s, { id: `e-${s.seq}`, kind: 'error', text: error }); if (stopped) put(s, { id: `n-${s.seq}`, kind: 'note', what: 'stopped' });
    // A model may say that it changed something when it did not. The copies know, so it is told as it is.
    else if (!error && t?.files && !t.files.length && !t.git && s.rights !== 'read') { const l = [...s.items.values()]; if (l.slice(l.findLastIndex((i) => i.kind === 'you') + 1).some((i) => (i.kind === 'run' && i.state !== 'running') || i.kind === 'change')) put(s, { id: `n-${s.seq}`, kind: 'note', what: 'same' }); }
    if (stopped) s.yes = undefined; change(s, { state: error ? 'failed' : 'idle', error, at: now(), step: undefined }); void flush(s);
    const next = s.queue.shift(); if (next && !error) void turn(s, next).catch((e) => change(s, { state: 'failed', error: e.message }));
  }

  /** Makes everything ready that the session needs, and opens the agent. What is there already is passed over. */
  async function wake(s) {
    if (s.live) return s.live; const stop = new AbortController(), live = { opening: true, stop }; s.live = live; await items(s);
    const step = (what) => (t = {}) => change(s, { step: { what, detail: t.step ?? '', done: t.done ?? 0, total: t.total ?? 0 } });
    try {
      change(s, { state: 'starting', error: undefined, needs: undefined, cut: undefined });
      const a = await agents.need(s.tool, step('agent')); stop.signal.throwIfAborted(); let model = s.model;
      if (!model.own) { step('model')(); const list = await prepare(model, { signal: stop.signal, tell: step('model') }); stop.signal.throwIfAborted(); model = await lend(s.id, list); }
      step('open')(); const on = hear(s, live);
      const agent = await open[s.tool]({ program: a.program, folder: s.folder, model, own: s.model.own, rights: s.rights, resume: s.agent, copy: s.copyOf, dir: join(dir, 'models'), env, version, on, helper: s.helper, effort: s.effort });
      if (stop.signal.aborted) { live.ended = true; await agent.end(); throw new Error('Stopped.'); }
      live.agent = agent; live.opening = false; s.agent = agent.id; s.copyOf = undefined; s.with = { version: a.running }; live.own = await agent.tree.count().catch(() => 1); rest(s, live); change(s, { step: undefined }); return live;
    } catch (e) { s.live = undefined; live.closing = true; unlend(s.id); change(s, { state: stop.signal.aborted ? 'idle' : 'failed', step: undefined, error: stop.signal.aborted ? undefined : e.message, needs: e.needs }); throw e; }
  }
  /** An agent that has nothing to do is closed after a while, unless something it started still runs. */
  function rest(s, live) { live.timer = setInterval(async () => { if (s.live !== live) { clearInterval(live.timer); return; } if (s.state !== 'idle' && s.state !== 'failed') return; if (now() - (s.seen ?? 0) < idle || (await live.agent.tree.count().catch(() => 0)) > live.own) return; clearInterval(live.timer); await sleep(s); }, Math.min(60_000, idle)); live.timer.unref?.(); }
  async function sleep(s) { const l = s.live; if (!l?.agent) return; l.closing = true; l.ended = true; clearInterval(l.timer); s.live = undefined; unlend(s.id); await l.agent.end().catch(() => {}); change(s, {}); }

  async function turn(s, { text, files, pictures, how, id }) {
    const h = s.model.what ? await held() : undefined; if (h) { if (id) s.items.delete(id); fail(h.error, { needs: 'plan', held: h.held }); }
    const live = await wake(s);
    if (s.copies !== false) { change(s, { step: { what: 'copy', detail: '', done: 0, total: 0 } }); try { const c = await copies.take(s.folder, { leave: prefs.leave, before: s.turns.findLast((t) => t.after ?? t.before)?.after ?? s.turns.at(-1)?.before }); s.left = c.left.slice(0, 50); s.turns.push({ n: s.turns.length + 1, at: now(), before: c.id, count: c.count, size: c.size, text: text.slice(0, 200) }); } catch (e) { change(s, { state: 'failed', step: undefined, error: e.message, needs: 'copies' }); fail(e.message, { needs: 'copies' }); } } else s.turns.push({ n: s.turns.length + 1, at: now(), text: text.slice(0, 200) });
    if (s.live !== live) return; change(s, { state: 'working', step: undefined, at: now() });
    try { await (how ? how(live.agent) : live.agent.send(text, { files, pictures })); } catch (e) { if (s.live === live && s.state === 'working') await turnOver(s, live, { error: e.message }); else throw e; }
  }

  const folder = async (p) => { if (typeof p !== 'string' || !isAbsolute(p)) fail('Choose the folder it works in.'); const s = await stat(p).catch(() => undefined); if (!s?.isDirectory()) fail('That folder is not there.'); const r = await realpath(p); if (r === parse(r).root || r === await realpath(homedir()).catch(() => '')) fail('Choose a folder for this work, not a whole disk or your whole home folder.'); return r; };
  const level = (r) => (LEVELS.includes(r) ? r : 'ask');
  const always = (f) => (prefs.yolo.always ? 'always' : prefs.yolo.folders.includes(f) ? 'folder' : undefined);
  /** How long full trust holds, as the person chose with their yes. */
  const keepYolo = (scope, f) => { if (scope === 'folder' && !prefs.yolo.folders.includes(f)) prefs.yolo.folders.push(f); if (scope === 'always') prefs.yolo.always = true; return ['folder', 'always'].includes(scope) ? scope : 'session'; };
  const paths = (l) => (Array.isArray(l) ? l.map(String).filter((p) => isAbsolute(p)).slice(0, 50) : []);

  const api = {
    ready, copies, prefs: () => structuredClone(prefs), on: (f) => { listeners.add(f); return () => listeners.delete(f); },
    async list() { await ready; return [...all.values()].filter((s) => !s.gone).sort((a, b) => b.at - a.at).map(shown); },
    async read(id, after = 0) { await ready; const s = get(id), l = await items(s); return { session: shown(s), seq: s.seq, turns: s.turns, items: [...l.values()].filter((i) => (i.seq ?? 0) > after) }; },
    folders: () => [...new Set([...all.values()].sort((a, b) => b.at - a.at).map((s) => s.folder))].slice(0, 40),
    /** A new session. A person's own yes to full trust comes along as sure. */
    async start(o) {
      await ready; if (!Object.hasOwn(AGENTS, o.tool)) fail('Choose who works first.'); const f = await folder(o.folder), model = cleanModel(o.model), text = String(o.text ?? '').trim(); if (!text) fail('Write what should be done first.');
      const scope = always(f); let rights = o.rights === undefined ? (scope ? 'yolo' : 'ask') : level(o.rights); if (rights === 'yolo' && !scope && o.sure !== true) fail('Full yolo needs a yes of its own.', { needs: 'yolo' });
      const held = rights === 'yolo' ? scope ?? keepYolo(o.scope, f) : undefined;
      const s = { id: `s-${randomBytes(6).toString('hex')}`, tool: o.tool, folder: f, title: text.split('\n')[0].slice(0, 80), model, rights, ...(rights === 'yolo' ? { yoloSince: now(), scope: held } : {}), helper: o.helper || undefined, effort: o.effort || undefined, copies: o.copies === false ? false : undefined, state: 'starting', at: now(), made: now(), seq: 0, ran: 0, turns: [], items: new Map(), queue: [] };
      all.set(s.id, s); prefs.last = { tool: s.tool, model, rights: rights === 'yolo' ? 'ask' : rights, folder: f }; void savePrefs();
      if (rights === 'yolo') void trail(s, 'on');
      put(s, { id: `you-${s.seq}`, kind: 'you', mine: true, text, files: [...paths(o.files), ...paths(o.pictures)] }); change(s, {}); await flush(s);
      void turn(s, { text, files: paths(o.files), pictures: paths(o.pictures) }).catch((e) => { if (s.state !== 'failed') change(s, { state: 'failed', error: e.message, needs: e.needs, ...(e.held ? { held: e.held } : {}) }); });
      return { id: s.id };
    },
    async say(id, text, o = {}) {
      await ready; const s = get(id); text = String(text ?? '').trim(); if (!text) fail('Write something first.'); await items(s);
      const h = s.model.what ? await held() : undefined; if (h) fail(h.error, { needs: 'plan', held: h.held });
      const mine = put(s, { id: `you-${s.seq}`, kind: 'you', mine: true, text, files: [...paths(o.files), ...paths(o.pictures)] }), what = { text, files: paths(o.files), pictures: paths(o.pictures), id: mine.id };
      if (s.state === 'starting') { s.queue.push(what); return {}; }
      if (['working', 'asking'].includes(s.state) && s.live?.agent) { await s.live.agent.send(text, what); return {}; }
      void turn(s, what).catch((e) => change(s, { state: 'failed', error: e.message, needs: e.needs })); return {};
    },
    /** Goes on after something was missing: an account, a model, room for the copies. */
    async again(id, o = {}) { const s = get(id); await items(s); if (!['failed', 'idle'].includes(s.state)) return {}; if (o.copies === false) s.copies = false; const last = [...s.items.values()].findLast((i) => i.kind === 'you'); if (!last) return {}; void turn(s, { text: s.agent && last.met ? 'Go on.' : last.text, files: [], pictures: [] }).catch((e) => change(s, { state: 'failed', error: e.message, needs: e.needs })); return {}; },
    async answer(id, item, choice, answers, next = 0) {
      const s = get(id), i = s.items?.get(item); if (!i?.open || !s.live?.agent) fail('That question is over.'); if (!i.choices.includes(choice)) fail('That is not one of the answers.');
      put(s, { ...i, open: false, answer: choice, ...(answers && i.questions?.some((q) => q.secret) ? {} : answers ? { answers } : {}) }); if (!s.live.agent.answer(item, choice, answers)) fail('That question is over.');
      if (choice === 'no' && typeof answers?.why === 'string' && answers.why.trim() && s.tool === 'codex') await s.live.agent.send(answers.why.trim()).catch(() => {});
      if (choice === 'once' && next) await api.yes(id, { add: next }); if (s.state === 'asking' && ![...s.items.values()].some((x) => x.open)) change(s, { state: 'working' }); return {};
    },
    /** Yes credits: the next so many asks of this session are answered with yes. They end with the session, or when it is stopped. */
    async yes(id, { add = 0, take = false, beyond, most = 1000 } = {}) {
      await ready; const s = get(id); if (take) { change(s, { yes: undefined }); return shown(s); } if (s.rights === 'yolo') fail('In full yolo nothing asks, so there is nothing to give a yes for.');
      add = Number(add); if (!Number.isInteger(add) || add < 0 || add > most || (!add && beyond === undefined)) fail(`Give a number from 1 to ${most}.`); const was = s.yes ?? { left: 0, used: 0, beyond: false }; if (was.left + add > 1000) fail('A session holds up to 1000 yes credits.');
      s.yes = { left: was.left + add, used: was.used, beyond: typeof beyond === 'boolean' ? beyond : was.beyond }; change(s, {}); await items(s);
      if (s.live?.agent) for (const i of [...s.items.values()]) if (i.open) spend(s, s.live, i.id);
      if (s.state === 'asking' && ![...s.items.values()].some((x) => x.open)) change(s, { state: 'working' }); return shown(s);
    },
    /** Asks the agent to stop. When it does not, or when everything should end, the agent and all it started are ended. */
    async stop(id, { all: every = false } = {}) {
      const s = get(id), l = s.live; if (s.yes) change(s, { yes: undefined }); if (!l) return {}; s.queue.length = 0;
      if (l.opening) { l.stop.abort(); return {}; }
      if (!every && s.rights !== 'yolo') { const over = new Promise((ok) => { const off = api.on((e) => { if (e.id === id && e.session && !['working', 'asking'].includes(e.session.state)) { off(); ok(true); } }); setTimeout(() => { off(); ok(false); }, 6000).unref?.(); }); if (!['working', 'asking'].includes(s.state)) return {}; await l.agent.stop().catch(() => {}); if (await over) return {}; }
      l.ended = true; const busy = ['working', 'asking'].includes(s.state); clearInterval(l.timer); await l.agent.end().catch(() => {}); if (s.live === l) s.live = undefined; unlend(s.id); if (busy && ['working', 'asking'].includes(s.state)) await turnOver(s, l, { stopped: true }); else change(s, {}); return {};
    },
    async stopAll() { await Promise.all([...all.values()].filter((s) => s.live).map((s) => api.stop(s.id, { all: true }).catch(() => {}))); },
    async rights(id, r, o = {}) {
      await ready; const s = get(id); r = level(r); if (r === s.rights) return shown(s);
      if (r === 'yolo') {
        if (o.sure !== true) fail('Full yolo needs a yes of its own.', { needs: 'yolo' });
        const scope = keepYolo(o.scope, s.folder); await savePrefs();
        s.rights = r; await s.live?.agent?.rights(r); change(s, { yoloSince: now(), scope, yes: undefined }); void trail(s, 'on');
        for (const i of [...(await items(s)).values()]) if (i.open && i.what !== 'question') await api.answer(id, i.id, 'once').catch(() => {});
      } else { if (s.rights === 'yolo') { if (s.scope === 'folder') prefs.yolo.folders = prefs.yolo.folders.filter((f) => f !== s.folder); if (s.scope === 'always') prefs.yolo.always = false; await savePrefs(); void trail(s, 'off'); } s.rights = r; await s.live?.agent?.rights(r); change(s, { yoloSince: undefined, scope: undefined }); }
      return shown(s);
    },
    async setPrefs(o) { await ready; if (Array.isArray(o.leave)) prefs.leave = o.leave.map((x) => String(x).trim().replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')).filter((x) => x && !x.includes('..')).slice(0, 200); if (typeof o.outsideYolo === 'boolean') prefs.outside.yolo = o.outsideYolo; if (o.yoloOff) { prefs.yolo = { always: false, folders: [] }; } if (typeof o.yoloFolderOff === 'string') prefs.yolo.folders = prefs.yolo.folders.filter((f) => f !== o.yoloFolderOff); await savePrefs(); return prefs; },
    async changes(id) { await ready; const s = get(id); return { turns: s.turns.map((t) => ({ n: t.n, at: t.at, text: t.text, count: t.count, size: t.size, files: t.files ?? [], git: t.git, back: t.back, error: t.error, open: !!t.before && !t.after })), files: s.files ?? [], left: s.left ?? [] }; },
    async diff(id, n, path) { const s = get(id), [a, b] = span(s, n); return copies.diff(a, b, String(path)); },
    async patch(id, n) { const s = get(id), [a, b] = span(s, n); return copies.patch(a, b); },
    /** Takes back one file or a whole turn; n = 0 is everything since the start. A copy of how it is now comes first. */
    async takeBack(id, n, path) {
      await ready; const s = get(id); if (['starting', 'working', 'asking'].includes(s.state)) fail('Stop it first, or wait until it is done.'); const [a, b] = span(s, n);
      const is = await copies.take(s.folder, { leave: prefs.leave, before: s.turns.findLast((t) => t.after)?.after }), l = n === 0 ? await copies.compare(a, is.id) : await copies.compare(a, b);
      const want = path ? l.filter((f) => f.path === path) : l; if (!want.length) fail('There is nothing to take back.');
      // A file somebody changed after that turn is only taken back when it is asked for by name.
      const later = n === 0 || path ? [] : (await copies.compare(b, is.id)).map((f) => f.path), take = want.filter((f) => !later.includes(f.path) || path); if (!take.length) fail('These files were changed again since. Take them back one by one, or go back to the start.', { needs: 'later' });
      const r = await copies.back(a, take.map((f) => f.path)), after = await copies.take(s.folder, { leave: prefs.leave, before: is.id }), files = (await copies.compare(is.id, after.id)).filter((f) => !inGit(f.path));
      s.turns.push({ n: s.turns.length + 1, at: now(), end: now(), before: is.id, after: after.id, count: after.count, size: after.size, files, back: n === 0 ? 'start' : n, text: path ?? '' }); s.files = (await copies.compare(s.turns.find((t) => t.before).before, after.id)).filter((f) => !inGit(f.path)); await items(s);
      put(s, { id: `n-${s.seq}`, kind: 'note', what: 'back', text: files.map((f) => f.path).slice(0, 20).join('\n') }); change(s, {}); await flush(s); return { done: r.done, failed: r.failed, later: later.filter((p) => want.some((f) => f.path === p)) };
    },
    async rename(id, title) { const s = get(id), t = String(title).trim().slice(0, 120); if (!t) fail('Give it a name.'); await s.live?.agent?.rename?.(t).catch(() => {}); change(s, { title: t, named: true }); return shown(s); },
    /** A second session that goes on from here, so that both ways can be tried. */
    async copy(id) { await ready; const s = get(id); if (!s.agent) fail('It has not begun yet.'); const l = await items(s), n = { ...structuredClone({ ...s, items: undefined, live: undefined, queue: undefined }), id: `s-${randomBytes(6).toString('hex')}`, title: `${s.title} (2)`, named: true, state: 'idle', at: now(), made: now(), copyOf: true, turns: [], files: [], items: new Map([...l].map(([k, v]) => [k, { ...v }])), queue: [], rights: s.rights === 'yolo' ? 'ask' : s.rights, yoloSince: undefined, scope: undefined, yes: undefined }; all.set(n.id, n); change(n, {}); await flush(n); return { id: n.id }; },
    async set(id, o) { const s = get(id); if (['starting', 'working', 'asking'].includes(s.state)) fail('Stop it first, or wait until it is done.'); if (o.model) s.model = cleanModel(o.model); if (o.helper !== undefined) s.helper = o.helper || undefined; if (o.effort !== undefined) s.effort = o.effort || undefined; await sleep(s); change(s, {}); return shown(s); },
    /** What an agent can do beside answering: its own commands, a shorter history, a review, a command of the person's own. */
    async act(id, what, value) {
      await ready; const s = get(id); await items(s); if (['starting', 'working', 'asking'].includes(s.state)) fail('Stop it first, or wait until it is done.');
      const how = { shorten: (a) => a.shorten(), review: (a) => a.review?.(value ?? { type: 'uncommittedChanges' }) ?? a.command('review', ''), shell: (a) => a.shell(String(value)), command: (a) => a.command?.(value.name, value.args) }[what];
      if (what === 'share' || what === 'unshare') { const l = await wake(s); change(s, { state: 'idle' }); if (!l.agent[what]) fail('This agent cannot do that.'); const r = await l.agent[what](); change(s, { share: what === 'share' ? r?.share?.url : undefined }); return { url: s.share }; }
      if (!how) fail('That action is not allowed.'); if (what === 'shell' && !String(value ?? '').trim()) fail('Write a command first.');
      const text = what === 'shell' ? `! ${value}` : what === 'command' ? `/${value.name} ${value.args ?? ''}`.trim() : `/${what === 'shorten' ? 'compact' : what}`; put(s, { id: `you-${s.seq}`, kind: 'you', mine: true, met: true, text }); void turn(s, { text, how }).catch((e) => change(s, { state: 'failed', error: e.message, needs: e.needs })); return {};
    },
    async archive(id, on = true) { const s = get(id); change(s, { archived: on || undefined }); return shown(s); },
    async remove(id) { await ready; const s = get(id); await api.stop(id, { all: true }); s.gone = true; clearTimeout(timers.get(id)); timers.delete(id); await lines.get(id); all.delete(id); await rm(join(root, id), { recursive: true, force: true }); emit({ id, gone: true }); void copies.drop(s.turns.flatMap((t) => [t.before, t.after]).filter((c) => c && ![...all.values()].some((x) => x.turns.some((t) => t.before === c || t.after === c)))); return {}; },
    async export(id, as = 'md') { const s = get(id), l = [...(await items(s)).values()]; if (as === 'json') return JSON.stringify({ session: shown(s), turns: s.turns.map(({ before, after, ...t }) => t), items: l }, null, 2); if (as === 'runs') return l.filter((i) => i.kind === 'run').map((i) => `${new Date(i.at).toISOString()}\t${i.state}${i.code !== undefined ? ` (${i.code})` : ''}\t${i.line.replaceAll('\n', ' ⏎ ')}`).join('\n'); return toMarkdown(s, l); },
    /** The names under which the agents themselves know the sessions of this app. */
    ours: () => new Set([...all.values()].map((s) => s.agent).filter(Boolean)),
    size: () => copies.size(), live: () => [...all.values()].some((s) => s.live), working: () => [...all.values()].some((s) => ['starting', 'working', 'asking'].includes(s.state)),
    close: async () => { await api.stopAll(); for (const s of all.values()) { clearTimeout(timers.get(s.id)); timers.delete(s.id); if (s.items) await flush(s); } },
  };
  const span = (s, n) => { const t = n === 0 ? undefined : s.turns.find((x) => x.n === Number(n)), a = n === 0 ? s.turns.find((x) => x.before)?.before : t?.before, b = n === 0 ? s.turns.findLast((x) => x.after)?.after : t?.after; if (!a || !b) fail('There is no copy of that turn.'); return [a, b]; };
  /** When full trust was on, for whom and where, in a file that only grows. */
  const trail = (s, what) => mkdir(dir, { recursive: true }).then(() => appendFile(join(dir, 'full-trust.log'), `${new Date(now()).toISOString()}\t${what}\t${s.tool}\t${s.id}\t${s.folder}\n`)).catch(() => {});
  return api;
}

const fence = (t, l = '') => { const n = Math.max(3, ...[...String(t).matchAll(/`+/g)].map((m) => m[0].length + 1)), f = '`'.repeat(n); return `${f}${l}\n${String(t).replace(/\n$/, '')}\n${f}`; };
/** A session as a text that can be read anywhere. */
export function toMarkdown(s, l) {
  const out = [`# ${s.title}`, `${AGENTS[s.tool].name} in ${s.folder}, ${s.model.label}`];
  for (const i of l) {
    if (i.kind === 'you') out.push(`## You\n\n${i.text}`); else if (i.kind === 'text') out.push(i.text);
    else if (i.kind === 'run') out.push(`Ran (${i.state}${i.code !== undefined ? `, ${i.code}` : ''}):\n\n${fence(i.line, 'sh')}${i.output ? `\n\n${fence(i.output)}` : ''}`);
    else if (i.kind === 'change') out.push(`Changed (${i.state}):\n\n${i.files.map((f) => `- ${f.how} ${f.path} +${f.add ?? 0} -${f.del ?? 0}${f.diff ? `\n\n${fence(f.diff, 'diff')}` : ''}`).join('\n')}`);
    else if (i.kind === 'use') out.push(`Used ${i.name}: ${i.about ?? ''}`); else if (i.kind === 'ask') out.push(`Asked: ${i.line ?? i.text ?? ''} (${i.answer ?? 'open'})`); else if (i.kind === 'error') out.push(`Error: ${i.text}`);
  }
  return `${out.join('\n\n')}\n`;
}
