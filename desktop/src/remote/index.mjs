// Web control: this computer hosts a page, or joins one that another computer hosts, and answers
// what the page asks. What may be asked is decided here, on the computer itself: nothing, looking
// only, or control. Coding agents are answered here, everything else by the app's own window.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { hostname, release, totalmem } from 'node:os';
import { dirname, join as path } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHosting } from './host.mjs';
import { createLink, join, lookAt, newComputerKey, readAddress } from './link.mjs';

/** What may be asked of a computer that only lets itself be looked at. */
export const READS = /^(chat\.(read|models)|agents\.(read|choices|changes|diff)|models\.search)$/;
const LEVELS = ['off', 'look', 'control'], TOPICS = ['now', 'models', 'chats', 'chat', 'settings', 'brief'], WINDOWS = /^(work\.(pause|resume|stop)|models\.(start|stop|search|get)|chat\.(read|models|new|send|stop|tool|again|edit|model|name|archive|remove)|plan\.pick|settings\.set)$/;
const WORDS = {
  away: 'The page could not be reached. Look whether it runs, and whether the address is right.', changed: 'The page shows another key than before. Somebody may stand in between, or it was made anew. Compare the code again.', wrong: 'That username and password do not go together.', wait: 'Too many wrong tries. Wait a while before the next one.', busy: 'A lot is going on there right now. Try again in a moment.',
  nobody: 'Nobody has registered on that page yet. Open it on the computer that hosts it first.', many: 'That page has as many computers as it can hold.', name: 'Another computer has that name.', odd: 'What answers there is not a page of this app.', username: 'Use letters and numbers for the username, up to 40 of them. Dots, spaces and dashes may stand in between.', short: 'Use at least 10 characters for the password.', long: 'The password is longer than 200 characters.', easy: 'That password is too easy to guess. A few words that do not belong together work well.',
};
const said = (e) => WORDS[e?.code] ?? (e instanceof Error && e.message !== e.code ? e.message : 'That did not work. Try again.');
const systemName = () => (process.platform === 'win32' ? (Number(release().split('.')[2]) >= 22_000 ? 'Windows 11' : 'Windows 10') : process.platform === 'darwin' ? 'macOS' : 'Linux');

export function createRemote({ dir, files, vault, coding, need, version, emit, cards = async () => [], hosting, pace }) {
  const file = path(dir, 'web-control-settings.json'), host = hosting ?? createHosting({ files, need, version });
  let s = { name: hostname().slice(0, 60) || 'Computer', level: 'control', keep: true, place: null, page: null }, link, state = { is: 'none' }, secret = '', job, system = '', watched = new Set(), brief = { running: 0, notes: [] }, n = 0, seen = { at: 0 }, offCoding, over = false, late;
  const asked = new Map(), was = new Map(), questions = new Map(), shared = (f) => import(pathToFileURL(path(files.server, 'shared', f)).href);
  let queue = Promise.resolve(); const save = () => { const text = JSON.stringify(s, null, 1); queue = queue.then(async () => { await mkdir(dirname(file), { recursive: true }); await writeFile(`${file}.part`, text, { mode: 0o600 }); await rename(`${file}.part`, file); }).catch(() => {}); return queue; };
  const tell = () => emit({ state: view() });
  const view = () => ({ name: s.name, level: s.level, keep: s.keep, place: s.place, page: s.page ? { address: s.page.address, own: !!s.page.own } : null, link: state, unkept: !!s.page && !s.page.kept, job: job && { steps: job.steps, done: job.done, error: job.error, needs: job.needs, kept: job.kept, where: job.where, stopped: job.stopped }, seen, topics: [...watched] });

  // What the coding agents say. The page gets it in the words it already knows.
  const outside = () => coding?.(), row = (x) => ({ id: x.id, tool: x.tool, title: x.title, folder: x.folder, model: x.model?.label ?? String(x.model ?? ''), state: x.state, error: x.error, rights: x.rights, yolo: !!x.yolo, at: x.at, archived: x.archived, yes: x.yes, tokens: x.tokens, plan: x.plan });
  const flat = (r) => (r.ok ? r : { ok: false, code: r.needs === 'yolo' ? 'yolo' : r.code, error: r.error, needs: r.needs });
  const list = async () => { const r = await outside()?.list(); return r?.ok ? r.sessions : []; };
  async function asking(l) {
    const out = [];
    for (const x of l.filter((v) => v.state === 'asking')) { let q = questions.get(x.id); if (q?.seq !== x.seq || x.seq === undefined) { const r = await outside().read(x.id), i = r.ok ? r.items.filter((v) => v.kind === 'ask' && v.open).at(-1) : undefined; q = { seq: x.seq, item: i?.id, text: i?.line ?? i?.text ?? i?.questions?.[0]?.text ?? x.title }; questions.set(x.id, q); } out.push({ id: x.id, tool: x.tool === 'codex' ? 'Codex' : 'OpenCode', title: x.title, text: String(q.text).slice(0, 300), item: q.item }); }
    return out;
  }
  let soon; const later = () => { soon ??= setTimeout(() => { soon = undefined; void sum(); }, 120); };
  async function sum() { if (!link || s.level === 'off') return; const l = await list().catch(() => []); if (watched.has('agents')) link?.news('agents', l.map(row), true); link?.news('brief', { ...brief, asking: await asking(l).catch(() => []) }, true); }
  function hear(e) {
    if (!e.id) return; if (e.session) { const old = was.get(e.id); was.set(e.id, e.session.state); if (['working', 'asking', 'starting'].includes(old) && ['idle', 'failed'].includes(e.session.state)) link?.alert({ kind: e.session.state === 'idle' ? 'done' : 'failed', tool: e.session.tool === 'codex' ? 'Codex' : 'OpenCode', title: e.session.title, text: e.session.error ?? '', to: `#/agents/${encodeURIComponent(e.id)}` }); }
    if (!link || s.level === 'off') return; if (watched.has('agent') && (e.item || e.more || e.gone)) link.news('agent', { id: e.id, seq: e.seq, ...(e.item ? { item: e.item } : e.more ? { more: e.more } : { gone: true }) }); if (e.session || e.gone || e.item?.kind === 'ask') later();
  }
  const AGENTS = {
    choices: async (o) => { const [t, m, f] = await Promise.all([o.tools(), o.models(), o.folders()]); return !t.ok ? t : { ok: true, tools: t.tools, models: m.ok ? m.models : [], folders: f.ok ? f.folders : [] }; },
    read: async (o, a) => { const r = await o.read(a.id, Number(a.after) || 0); return r.ok ? { ok: true, session: row(r.session), seq: r.seq, items: r.items } : { ok: false, code: 'gone' }; },
    start: (o, a) => (['read', 'ask', 'edit'].includes(a.rights ?? 'ask') ? o.start({ tool: String(a.tool), folder: String(a.folder), model: a.model, text: String(a.text ?? ''), rights: a.rights ?? 'ask' }) : { ok: false, code: 'app' }),
    say: (o, a) => o.say(a.id, String(a.text ?? '')), answer: (o, a) => o.answer(a.id, a.item, a.choice, a.answers), stop: (o, a) => o.stop(a.id), 'ask-again': (o, a) => o.yoloOff(a.id),
    yes: (o, a) => (Number.isInteger(a.n) && a.n > 0 && a.n <= 25 ? o.giveYes(a.id, a.n) : { ok: false, error: 'Give between 1 and 25 yes credits at a time.' }), 'yes-back': (o, a) => o.takeYes(a.id),
    changes: (o, a) => o.changes(a.id), diff: (o, a) => o.diff(a.id, a.turn, a.path), back: (o, a) => o.takeBack(a.id, a.turn),
  };
  /** Everything the page asks comes through here first. */
  async function door(op, args, who) {
    if (s.level === 'off') return { ok: false, code: 'off' }; if (s.level === 'look' && !READS.test(op)) return { ok: false, code: 'look' };
    if (op.startsWith('agents.')) { const f = Object.hasOwn(AGENTS, op.slice(7)) ? AGENTS[op.slice(7)] : undefined, o = outside(); return f && o ? flat(await f(o, args)) : { ok: false, code: 'app' }; }
    if (!WINDOWS.test(op)) return { ok: false, code: 'app' };
    return new Promise((ok) => { const id = ++n, t = setTimeout(() => { asked.delete(id); ok({ ok: false, code: 'slow' }); }, 45_000); asked.set(id, (v) => { clearTimeout(t); asked.delete(id); ok(v); }); emit({ ask: { id, op, args, who } }); });
  }
  function look(topics) { const more = topics.some((t) => !watched.has(t) && t === 'agents'); watched = new Set(topics); emit({ watch: s.level === 'off' ? [] : [...watched] }); if (more) later(); }

  function call() {
    link?.stop(); link = undefined; if (!s.page || !secret) return;
    const mine = createLink({ entry: { ...s.page, secret }, about: () => ({ level: s.level, version, system }), ask: door, watch: look, pace, state: (x) => { if (link && link !== mine) return; state = { ...x, at: Date.now() }; if (x.is === 'joined') { emit({ watch: [...watched] }); later(); } if (x.is === 'removed') { s.page = null; secret = ''; void vault.remove('computer').catch(() => {}); void save(); } tell(); } }); link = mine;
  }
  async function belong(page, key) { s.page = { ...page, kept: await vault.put('computer', key).catch(() => false) }; secret = key; await save(); call(); }
  async function leave() { const l = link; link = undefined; if (l) await l.leave().catch(() => {}); s.page = null; secret = ''; state = { is: 'none' }; watched = new Set(); emit({ watch: [] }); await vault.remove('computer').catch(() => {}); await save(); tell(); }
  /** The computer that hosts the page joins it by itself. Docker carries its key, so no password is needed. */
  async function joinOwn(where, p) {
    const address = where ? `https://${host.names(where)[0]}:${p.far}` : `http://127.0.0.1:${p.here}`, print = where ? p.state.print : 'here';
    if (s.page && s.page.of === p.state.of && p.state.computers.some((c) => c.id === s.page.id)) { s.page = { ...s.page, address, print }; await save(); call(); return; }
    if (s.page) await leave(); const pair = newComputerKey(), r = await host.desk(where, { do: 'computer', name: s.name, key: pair.key, system }); await belong({ address, print, id: r.id, of: r.of, server: r.key, own: true }, pair.secret);
  }
  /** This computer hosts the page and could not keep its key, as on a Linux desktop without a safe for them. Docker gives it a new one. */
  async function own(id, tries = 20) {
    const place = s.place; if (over || !place || s.page) return;
    try { const l = await host.look(place.where); if (!l.state) throw new Error('not yet'); await host.desk(place.where, { do: 'computer-out', id }); await joinOwn(place.where, { here: l.box?.here || place.here, far: l.box?.far || place.far, state: l.state }); }
    catch { if (tries > 0) { late = setTimeout(() => void inTurn(() => own(id, tries - 1)), 15_000); late.unref?.(); } else { state = { is: 'forgotten' }; tell(); } }
  }
  async function owner(o) { const name = String(o?.username ?? '').trim(), word = String(o?.password ?? ''); if (!name && !word) return undefined; const { refuse } = await shared('rules.mjs'), c = refuse(name, word); if (c) throw Object.assign(new Error(c), { code: c }); return { username: name, word: await (await shared('words.mjs')).scramble(word) }; }
  const where = () => { if (!s.place) throw new Error('This computer hosts no page.'); return s.place.where; };
  async function peek() {
    if (!s.place) return seen; const w = s.place.where, l = await host.look(w); if (!s.place) return seen; const x = l.state; if (l.box?.here && (l.box.here !== s.place.here || l.box.far !== s.place.far)) { s.place = { ...s.place, here: l.box.here, far: l.box.far }; void save(); }
    const { groups } = await shared('code.mjs'), far = l.box?.far, home = far ? host.names(w).map((h) => `https://${h}:${far}`) : [];
    seen = { at: Date.now(), docker: l.docker, why: l.why, box: l.box && { state: l.box.state, since: l.box.since, version: l.box.version }, here: w ? '' : l.box?.here ? `http://localhost:${l.box.here}` : '', home, page: x && { owner: x.owner, computers: x.computers.map(({ brief: _b, ...c }) => ({ ...c, me: c.id === s.page?.id })), devices: x.devices, code: groups(x.print), print: x.fingerprint, maker: x.maker, until: x.until } }; return seen;
  }
  let turn = Promise.resolve(); const inTurn = (f) => { const p = turn.then(f, f); turn = p.catch(() => {}); return p; }; // Docker is changed one step at a time

  const OPS = {
    now: async (o) => { if (o.look && !(job && !job.done)) await peek(); return view(); },
    host: async (o) => {
      if (job && !job.done) throw new Error('The page is being put up already.'); const w = host.place(o.where === undefined ? s.place?.where ?? '' : String(o.where)), who = await owner(o.owner), num = (v) => { if (v === undefined || v === '' || v === null) return undefined; const p = Number(v); if (!Number.isInteger(p) || p < 1024 || p > 65535) throw new Error('Choose a port between 1024 and 65535.'); return p; }, here = num(o.here), far = num(o.far);
      if (s.place && s.place.where !== w) throw new Error('This app hosts a page elsewhere already. Take that one away first.'); if (o.open && !w && !who && !(s.place && (await peek()).page?.owner)) throw Object.assign(new Error('Somebody has to register first. Until then only this computer reaches the page.'), { needs: 'owner' });
      const j = job = { where: w, steps: [], done: false, tell }; tell();
      void inTurn(async () => { const p = await host.host({ where: w, here, far, owner: who, open: !!o.open }, j); s.place = { where: w, here: p.here, far: p.far }; await save(); await joinOwn(w, p); await peek(); }).catch((e) => { j.error = said(e); j.needs = e.needs; for (const x of j.steps) if (x.state === 'running') x.state = 'failed'; }).finally(() => { j.done = true; tell(); });
      return view();
    },
    'host-stop': () => { if (job && !job.done) { job.stopped = true; job.kill?.(); } return view(); }, 'host-seen': () => { if (job?.done) job = undefined; return view(); },
    start: () => inTurn(async () => { await host.start(where()); link?.retry(); await peek(); return view(); }), stop: () => inTurn(async () => { await host.stop(where()); await peek(); return view(); }),
    remove: () => inTurn(async () => { await host.remove(where()); const own = s.page?.own; s.place = null; seen = { at: 0 }; job = undefined; await save(); if (own) { link?.stop(); link = undefined; s.page = null; secret = ''; state = { is: 'none' }; await vault.remove('computer').catch(() => {}); await save(); } tell(); return view(); }),
    home: (o) => inTurn(async () => { const p = await host.open(where(), o.on === true, {}); s.place = { ...s.place, ...p }; await save(); link?.retry(); await peek(); return view(); }),
    /** A new owner in place of the one before, for a forgotten password. Left empty, the next person on this computer registers. */
    reset: (o) => inTurn(async () => { const w = where(), who = await owner(o); if (w && !who) throw new Error('On another computer the new owner is chosen here. Type a username and a password.'); await host.desk(w, who ? { do: 'owner', username: who.username, word: who.word, again: true } : { do: 'reset' }); if (!who && s.place.far) { const p = await host.open(w, false); s.place = { ...s.place, ...p }; await save(); } await peek(); return view(); }),
    out: async (o) => { await host.desk(where(), { do: 'computer-out', id: String(o.id) }); await peek(); return view(); },
    look: async (o) => { const a = readAddress(o.address); if (!a) throw new Error('Paste the link that the app on the other computer shows. It begins with https.'); const print = await lookAt(a); return { address: a, print, code: print === 'here' ? undefined : (await shared('code.mjs')).groups(print) }; },
    join: async (o) => { const a = readAddress(o.address); if (!a || typeof o.print !== 'string') throw new Error('Look at the page first.'); const name = String(o.name ?? '').trim().slice(0, 60) || s.name; if (LEVELS.includes(o.level)) s.level = o.level; const e = await join({ address: a, print: o.print, username: String(o.username ?? '').trim(), password: String(o.password ?? ''), name, system }); s.name = name; const { secret: k, ...page } = e; if (s.page) await leave(); await belong(page, k); return view(); },
    leave: async () => { await leave(); return view(); }, again: () => { link?.retry(); return view(); },
    level: async (o) => { if (!LEVELS.includes(o.level)) throw new Error('That action is not allowed.'); s.level = o.level; await save(); link?.level(s.level); emit({ watch: s.level === 'off' ? [] : [...watched] }); if (s.level === 'off') { for (const t of [...TOPICS, 'agents']) link?.news(t, null, true); } else later(); tell(); return view(); },
    keep: async (o) => { s.keep = o.on === true; await save(); tell(); return view(); },
    // The window's half of the answers.
    driver: () => ({ watch: link && s.level !== 'off' ? [...watched] : [], joined: state.is === 'joined' }),
    answer: (o) => { asked.get(o.id)?.(o.value && typeof o.value === 'object' ? o.value : { ok: false, code: 'broken' }); return {}; },
    news: (o) => { if (!link || s.level === 'off' || !TOPICS.includes(o.topic)) return {}; if (o.topic === 'brief') { brief = { running: Number(o.value?.running) || 0, notes: Array.isArray(o.value?.notes) ? o.value.notes.slice(0, 5) : [] }; later(); } else if (watched.has(o.topic)) link.news(o.topic, o.value, o.keep === true); return {}; },
    alert: (o) => { if (s.level !== 'off' && ['done', 'failed', 'download'].includes(o.kind)) link?.alert({ kind: o.kind, title: o.title, text: o.text, to: o.to }); return {}; },
  };
  return {
    async run(o) { try { const f = Object.hasOwn(OPS, o?.op ?? '') ? OPS[o.op] : undefined; if (!f) throw new Error('That action is not allowed.'); return { ok: true, value: (await f(o)) ?? {} }; } catch (e) { return { ok: false, error: said(e), needs: e?.needs, code: e?.code, wait: e?.wait }; } },
    /** Calls the page again when the app starts. Nothing happens before somebody has set this up. */
    async start() { over = false;
      try { const v = JSON.parse(await readFile(file, 'utf8')); s = { ...s, ...v, level: LEVELS.includes(v.level) ? v.level : 'look' }; } catch (e) { if (e.code !== 'ENOENT') s.level = 'off'; }
      const l = await cards().catch(() => []); system = [systemName(), l.find((c) => !c.shared)?.name, `${Math.round(totalmem() / 2 ** 30)} GB`].filter(Boolean).join(', ');
      offCoding = outside()?.on(hear); if (s.page) { secret = (await vault.get('computer').catch(() => null)) ?? ''; if (secret) call(); else { const old = s.page; s.page = null; state = { is: old.own && s.place ? 'calling' : 'forgotten' }; if (old.own && s.place) void inTurn(() => own(old.id)); } } tell();
    },
    /** Whether the app stays beside the clock when its window is closed. */
    keeps: () => s.keep && !!s.page && s.level !== 'off', joined: () => !!link, close() { over = true; clearTimeout(late); offCoding?.(); link?.stop(); link = undefined; job?.kill?.(); }, view,
  };
}
