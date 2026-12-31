// The coding agents of this app in one place: Codex and OpenCode, their sessions, and the one door
// through which another part of the app may follow and steer them from outside the window.
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { createAgents } from './get.mjs';
import { createSessions } from './sessions.mjs';
import { createSettings } from './settings.mjs';
import { createNotes } from './notes.mjs';
import { createCommands } from './commands.mjs';
import { createAccounts } from './accounts.mjs';
import { createFollow } from './follow.mjs';

/** What a person pressed for, so the agent it needs is fetched on the way. A page that only looks never fetches. */
const PRESSED = new Set(['code-conf-set', 'code-cmd-run', 'code-sign-in', 'code-server-in', 'code-plugin-set']);
const pause = (ms, signal) => new Promise((ok, no) => { const stop = () => { clearTimeout(t); no(new Error('Stopped.')); }, t = setTimeout(() => { signal?.removeEventListener('abort', stop); ok(); }, ms); if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true }); });
const text = (r) => { if (!r.ok) throw Object.assign(new Error(r.error || 'It did not work.'), { needs: r.needs }); return JSON.parse(r.output); };

/** act runs an action of this app's tools; links lends models; hubModels names the ones at Hugging Face. */
export function createCoding({ dir, act, links, plan, hubModels = async () => [], version = '0', env = process.env, agents = createAgents({ root: join(dir, 'agents'), env }), open, every = 400, home, browse, askKey = async () => { throw new Error('A key cannot be typed here.'); } }) {
  const op = async (name, o = {}) => text(await act({ op: name, ...o }));
  /** A model is made ready the way the chat does it: fetched, and started with room for a long text. */
  async function prepare(m, { signal, tell }) {
    if (m.hub) return [{ source: 'hub', model: m.hub, label: m.label, context: m.context }];
    const what = { ...m.what, context: m.context };
    if (what.kind === 'server') return [{ source: 'server', model: what.model, url: what.url, label: m.label, context: m.context }];
    let j = await op('here-go', { what }); const key = j.key, stop = () => void act({ op: 'here-stop', key }); signal.addEventListener('abort', stop, { once: true });
    try { while (j.state === 'running') { tell({ step: j.step, done: j.done, total: j.total }); await pause(every, signal); j = (await op('here-state')).find((x) => x.key === key) ?? { state: 'stopped' }; } } finally { signal.removeEventListener('abort', stop); }
    if (j.state !== 'done') throw Object.assign(new Error(j.error || 'The model was not made ready.'), { needs: j.needs });
    if (what.kind === 'ollama') { const can = (await op('ollama-show', { name: j.answer.model })).can; if (Array.isArray(can) && !can.includes('tools')) throw Object.assign(new Error(`${m.label} cannot use tools, and an agent needs that to read and change files. Choose another model.`), { needs: 'model' }); return [{ source: 'ollama', model: j.answer.model, label: m.label, context: m.context }]; }
    return [{ source: 'server', model: j.answer.model, url: j.answer.url, label: m.label, context: m.context }];
  }
  const sessions = createSessions({ dir, agents, prepare, version, env, lend: (id, list) => links().lend(id, list), unlend: (id) => links().unlend(id), held: async () => plan?.().held(), ...(open ? { open } : {}) });
  const listeners = new Set(), say = (e) => { for (const l of listeners) { try { l(e); } catch { /* a listener's own trouble */ } } };
  sessions.on(say); agents.watch((id, job) => say({ agent: id, job }));
  let newest = {}, asked = 0; const place = home ? { home } : {};
  const settings = createSettings({ dir, agents, env, version, ...place }), notes = createNotes({ settings, dir, env, ...place }), commands = createCommands({ agents, env, ...place }), accounts = createAccounts({ agents, env, version, browse, askKey, tell: (id) => say({ account: id }), ...place }), follow = createFollow({ dir, agents, env, version, ours: sessions.ours, emit: say, ...place }); commands.on(say);
  /** The helpers read the settings when they start, so after a change they start anew. */
  const after = (f) => async (o) => { const r = await f(o); await accounts.quit(o.id ?? o.name?.split('-')[0]); return r; };

  const ops = {
    'code-agents': async (o) => { if (o.newest || Date.now() - asked > 6 * 3600_000) { asked = Date.now(); void Promise.all(['codex', 'opencode'].map((id) => agents.latest(id).then((v) => { newest[id] = v; say({ agent: id }); }, () => {}))); } return (await agents.list()).map((a) => ({ ...a, newest: newest[a.id] })); },
    'code-get': async (o) => ({ version: await agents.install(o.id, { version: o.version }) }), 'code-get-stop': async (o) => { agents.stop(o.id); return {}; },
    'code-use': (o) => agents.use(o.id, { version: o.version, use: o.use }), 'code-drop': async (o) => { if ((await sessions.list()).some((s) => s.live && s.tool === o.id)) throw new Error('A session works with it. Stop that one first.'); return agents.remove(o.id, o.version); }, 'code-licence': async (o) => ({ text: await agents.licence(o.id) }),
    'code-list': async () => ({ list: await sessions.list(), prefs: sessions.prefs(), folders: sessions.folders() }), 'code-read': (o) => sessions.read(o.id, Number(o.after) || 0),
    'code-start': (o) => sessions.start(o), 'code-say': (o) => sessions.say(o.id, o.text, o), 'code-again': (o) => sessions.again(o.id, o), 'code-answer': (o) => sessions.answer(o.id, o.item, o.choice, o.answers, o.next), 'code-yes': (o) => sessions.yes(o.id, o), 'code-stop': (o) => sessions.stop(o.id, { all: o.all === true }), 'code-stop-all': () => sessions.stopAll().then(() => ({})),
    'code-rights': (o) => sessions.rights(o.id, o.rights, o), 'code-prefs': (o) => sessions.setPrefs(o), 'code-changes': (o) => sessions.changes(o.id), 'code-diff': (o) => sessions.diff(o.id, o.turn, o.path), 'code-patch': async (o) => ({ text: await sessions.patch(o.id, o.turn) }), 'code-back': (o) => sessions.takeBack(o.id, o.turn, o.path),
    'code-follow': follow.list, 'code-follow-set': follow.set, 'code-follow-read': follow.read, 'code-follow-watch': follow.watch,
    'code-conf': settings.look, 'code-conf-set': after(settings.set), 'code-conf-broken': settings.broken, 'code-conf-mend': after(settings.mend), 'code-conf-olds': settings.olds, 'code-conf-back': after(settings.putBack),
    'code-notes': notes.list, 'code-note-set': after(notes.set), 'code-note-drop': after(notes.drop),
    'code-cmds': commands.list, 'code-cmd-run': commands.run, 'code-cmd-runs': commands.runs, 'code-cmd-read': commands.read, 'code-cmd-stop': commands.stop,
    'code-account': accounts.look, 'code-sign-in': accounts.signIn, 'code-sign-code': accounts.code, 'code-sign-stop': accounts.stop, 'code-sign-out': accounts.signOut,
    'code-servers': accounts.servers, 'code-server-in': accounts.serverIn, 'code-plugins': accounts.plugins, 'code-plugin-set': accounts.pluginSet, 'code-hooks': accounts.hooks, 'code-sandbox': accounts.sandbox,
    'code-rename': (o) => sessions.rename(o.id, o.title), 'code-copy': (o) => sessions.copy(o.id), 'code-set': (o) => sessions.set(o.id, o), 'code-act': (o) => sessions.act(o.id, o.what, o.value), 'code-archive': (o) => sessions.archive(o.id, o.on !== false), 'code-remove': (o) => sessions.remove(o.id), 'code-export': async (o) => ({ text: await sessions.export(o.id, o.as) }), 'code-size': async () => ({ size: await sessions.size() }),
  };
  async function run(o) { try { const f = Object.hasOwn(ops, o?.op ?? '') ? ops[o.op] : undefined; if (!f) throw new Error('That action is not allowed.'); const go = async () => ({ ok: true, output: JSON.stringify((await f(o)) ?? {}) }); try { return await go(); } catch (e) { if (e.needs !== 'agent' || !PRESSED.has(o.op)) throw e; await agents.install(e.tool); return await go(); } } catch (e) { return { ok: false, output: '', error: e.message, needs: e.needs, held: e.held }; } }

  // What may be done from outside the window. Nothing here widens what an agent may do.
  const safe = (f) => async (...a) => { try { return { ok: true, ...(await f(...a)) }; } catch (e) { return { ok: false, error: e.message, needs: e.needs }; } };
  const known = new Map(); // the models offered from outside, by a name that says nothing about this computer's folders
  const outside = {
    tools: safe(async () => ({ tools: (await agents.list()).map((a) => ({ id: a.id, name: a.name, ready: !!a.program, version: a.running })) })),
    models: safe(async () => {
      const here = await op('here-list').catch(() => []), far = await hubModels().catch(() => []), list = [
        ...here.filter((m) => !m.half).map((m) => ({ source: m.what.kind === 'ollama' ? 'ollama' : 'server', model: m.name, label: m.name, hint: m.from, here: true, choice: { what: m.what, label: m.name } })),
        ...far.map((m) => ({ source: 'hub', model: m.id, label: m.id.split('/').pop(), hint: 'Hugging Face', here: false, choice: { hub: m.id, label: m.id.split('/').pop(), context: m.context } })),
      ];
      return { models: list.map(({ choice, ...m }) => { const id = `${m.source}:${m.hint}:${m.model}`; known.set(id, choice); return { id, ...m }; }) };
    }),
    folders: safe(async () => { await sessions.ready; return { folders: sessions.folders() }; }),
    list: safe(async () => ({ sessions: await sessions.list() })),
    read: safe((id, after) => sessions.read(id, after)),
    start: safe(async ({ tool, folder, model, text: words, rights = 'ask' } = {}) => {
      if (!['read', 'ask', 'edit'].includes(rights)) throw new Error('That much trust is only given in the app itself.'); await sessions.ready; const place = await realpath(String(folder)).catch(() => ''); if (!place || !sessions.folders().includes(place)) throw new Error('Choose a folder that was used in the app before.');
      const id = typeof model === 'string' ? model : model?.id ?? `${model?.source}:${model?.hint}:${model?.model}`; if (!known.has(id)) await outside.models(); if (!known.has(id)) throw new Error('Choose a model first.');
      return sessions.start({ tool, folder: place, model: known.get(id), text: words, rights });
    }),
    say: safe(async (id, words) => { await sessions.ready; const s = (await sessions.list()).find((x) => x.id === id); if (s?.yolo && !sessions.prefs().outside.yolo) throw new Error('This session is in full yolo. From outside it can only be stopped, unless you allow more in the app.'); return sessions.say(id, words); }),
    // From afar at most 25 yeses at a time, and never for what goes beyond the session's rights.
    yes: safe(async (id) => { await sessions.ready; const s = (await sessions.list()).find((x) => x.id === id); if (!s) throw new Error('That session is not known.'); return { left: s.yes?.left ?? 0, used: s.yes?.used ?? 0, beyond: !!s.yes?.beyond }; }),
    giveYes: safe(async (id, n) => { if (!(n >= 1)) throw new Error('Give a number from 1 to 25.'); const r = await sessions.yes(id, { add: n, most: 25 }); return { left: r.yes?.left ?? 0 }; }), takeYes: safe(async (id) => { await sessions.yes(id, { take: true }); return { left: 0 }; }),
    answer: safe((id, item, choice, answers) => sessions.answer(id, item, choice, answers)), stop: safe(async (id) => { const s = (await sessions.list()).find((x) => x.id === id); return sessions.stop(id, { all: !!s?.yolo }); }),
    yoloOff: safe(async (id) => { const s = (await sessions.list()).find((x) => x.id === id); if (s?.yolo) await sessions.rights(id, 'ask'); return {}; }),
    changes: safe((id) => sessions.changes(id)), diff: safe((id, turn, path) => sessions.diff(id, turn, path)), takeBack: safe((id, turn, path) => { if (!(Number(turn) > 0)) throw new Error('Taking everything back is only done in the app itself.'); return sessions.takeBack(id, turn, path); }),
    on: (f) => sessions.on(f),
  };
  return { run, outside, sessions, agents, on: (f) => { listeners.add(f); return () => listeners.delete(f); }, busy: () => sessions.working() || commands.busy(), live: () => sessions.live() || commands.busy(), close: () => Promise.all([sessions.close(), commands.close(), accounts.close(), follow.close()]) };
}
