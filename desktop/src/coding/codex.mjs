// Codex, driven through its own door for other programs: `codex app-server`, one JSON line for each
// message. What it says is turned into the few kinds of item that this app shows for every agent.
import { createInterface } from 'node:readline';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { catalog } from '../local/other-apps.mjs';
import { startTree } from './tree.mjs';

const PROVIDER = 'material_hugging_face';
/** What each level of trust means in Codex's own words. The app itself answers what a level already allows. */
export const RIGHTS = {
  read: { approvalPolicy: 'never', sandbox: 'read-only' },
  ask: { approvalPolicy: 'untrusted', sandbox: 'workspace-write' },
  edit: { approvalPolicy: 'untrusted', sandbox: 'workspace-write' },
  folder: { approvalPolicy: 'on-request', sandbox: 'workspace-write' },
  yolo: { approvalPolicy: 'never', sandbox: 'danger-full-access' },
};
const POLICY = { 'read-only': { type: 'readOnly', networkAccess: false }, 'workspace-write': { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false }, 'danger-full-access': { type: 'dangerFullAccess' } };

/** One running app-server: requests, answers, and what it says by itself. */
export async function openServer({ program, cwd, env = process.env, version = '0', args = [], heard = () => {}, asked = () => {}, gone = () => {} }) {
  const tree = startTree(program, ['app-server', ...args], { cwd, env }), { child } = tree, wait = new Map(); let n = 0, over = false, err = '';
  const end = (e) => { if (over) return; over = true; for (const w of wait.values()) w.no(e); wait.clear(); gone(e); };
  child.stderr.on('data', (d) => { err = (err + d).slice(-6000); });
  child.once('error', () => end(new Error('Codex could not be started.')));
  child.once('exit', (code) => end(new Error(`Codex ended${code ? ` (${code})` : ''}. ${err.trim().split('\n').at(-1)?.replace(/\x1b\[[\d;]*m/g, '').slice(0, 400) ?? ''}`.trim())));
  const send = (o) => { if (!over) child.stdin.write(`${JSON.stringify(o)}\n`); };
  const call = (method, params) => new Promise((ok, no) => { if (over) return no(new Error('Codex is not running.')); const id = ++n; wait.set(id, { ok, no }); send({ id, method, params }); });
  createInterface({ input: child.stdout }).on('line', (l) => {
    let o; try { o = JSON.parse(l); } catch { return; }
    if (o.method === undefined) { const w = wait.get(o.id); wait.delete(o.id); if (w) (o.error ? w.no(Object.assign(new Error(String(o.error.message ?? 'Codex refused that.').slice(0, 2000)), { code: o.error.code })) : w.ok(o.result)); return; }
    if (o.id !== undefined) asked(o, (result) => send({ id: o.id, result }), (message) => send({ id: o.id, error: { code: -32601, message } })); else heard(o.method, o.params ?? {});
  });
  try { await tree.ready; await call('initialize', { clientInfo: { name: 'material_hugging_face', title: 'Material Hugging Face', version }, capabilities: { experimentalApi: true } }); send({ method: 'initialized' }); } catch (e) { await tree.end(); throw e; }
  return { call, tree, over: () => over, end: () => tree.end(), log: () => err };
}

const plain = (c) => { const m = /^(?:\S*\/)?(?:ba|z|da)?sh -l?c (['"])([\s\S]*)\1$/.exec(c) ?? /^(?:"[^"]*(?:powershell|pwsh)(?:\.exe)?"|\S*(?:powershell|pwsh)(?:\.exe)?) (?:-\w+ )*-Command (['"])([\s\S]*)\1$/i.exec(c); return m ? m[2].replace(m[1] === "'" ? /'\\''|''/g : /\\(["\\$`])/g, m[1] === "'" ? "'" : '$1') : c; };
const STATE = { inProgress: 'running', completed: 'done', failed: 'failed', declined: 'refused' };
const count = (d, kind) => { let add = 0, del = 0; for (const l of String(d).split('\n')) { if (kind === 'add') { add++; continue; } if (kind === 'delete') { del++; continue; } if (/^\+(?!\+\+ )/.test(l)) add++; else if (/^-(?!-- )/.test(l)) del++; } const whole = /\n$/.test(d) && kind !== 'edit' ? 1 : 0; return { add: Math.max(0, add - (kind === 'add' ? whole : 0)), del: Math.max(0, del - (kind === 'delete' ? whole : 0)) }; };
const words = (x) => (typeof x === 'string' ? x : JSON.stringify(x));
/** One thing Codex did, as an item of this app. Unknown kinds come through as a note, so nothing is hidden. */
export function toItem(i, folder = '') {
  const at = i.startedAtMs ?? undefined, id = i.id, short = (p) => (folder && String(p).startsWith(folder) ? String(p).slice(folder.length).replace(/^[\\/]/, '') : String(p)).replaceAll('\\', '/');
  switch (i.type) {
    case 'userMessage': return { id, at, kind: 'you', text: i.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), files: i.content.filter((c) => c.path).map((c) => short(c.path)) };
    case 'agentMessage': return { id, at, kind: 'text', text: i.text };
    case 'plan': return { id, at, kind: 'text', text: i.text };
    case 'reasoning': return { id, at, kind: 'thought', text: [...(i.summary ?? []), ...(i.content ?? [])].join('\n\n') };
    case 'commandExecution': { const seen = i.commandActions ?? [], looks = seen.length && seen.every((a) => ['read', 'listFiles', 'search'].includes(a.type)); return { id, at, kind: 'run', line: plain(i.command), folder: short(i.cwd), output: (i.aggregatedOutput ?? '').slice(-65_536), code: i.exitCode ?? undefined, took: i.durationMs ?? undefined, state: i.status === 'completed' && i.exitCode ? 'failed' : STATE[i.status] ?? 'running', ...(looks ? { looks: seen.map((a) => (a.path ? short(a.path) || '.' : a.query ?? a.name)).filter(Boolean).slice(0, 8) } : {}) }; }
    case 'fileChange': return { id, at, kind: 'change', state: STATE[i.status] ?? 'running', files: i.changes.map((c) => { const how = c.kind?.type === 'update' ? 'edit' : c.kind?.type ?? 'edit'; return { path: short(c.path), how, diff: how === 'edit' ? c.diff : undefined, text: how === 'edit' ? undefined : c.diff, ...(c.kind?.move_path ? { to: short(c.kind.move_path) } : {}), ...count(c.diff ?? '', how) }; }) };
    case 'mcpToolCall': return { id, at, kind: 'use', name: `${i.server}: ${i.tool}`, about: words(i.arguments ?? '').slice(0, 2000), output: i.error ? i.error.message : (i.result?.content ?? []).map((c) => c.text ?? '').join('\n').slice(-65_536), state: STATE[i.status] ?? 'running', took: i.durationMs ?? undefined };
    case 'webSearch': return { id, at, kind: 'use', name: 'web', about: i.query ?? '', state: 'done' };
    case 'imageView': return { id, at, kind: 'use', name: 'picture', about: short(i.path), state: 'done' };
    case 'contextCompaction': return { id, at, kind: 'note', what: 'shorter' };
    case 'enteredReviewMode': case 'exitedReviewMode': return { id, at, kind: i.review ? 'text' : 'note', what: 'review', text: i.review ?? '' };
    case 'hookPrompt': return { id, at, kind: 'note', what: 'hook', text: (i.fragments ?? []).map((f) => f.text ?? '').join('\n') };
    default: return { id, at, kind: 'use', name: String(i.tool ?? i.name ?? i.type), about: words(i.arguments ?? i.prompt ?? '').slice(0, 2000), state: STATE[i.status] ?? 'done' };
  }
}

/**
 * Opens one session. on(event) hears { item }, { more: { item, field, text } }, { ask }, { closed: askId },
 * { turn: 'working' | 'idle' | 'failed', error, stopped }, { plan }, { tokens }, { title }, { gone }.
 */
export async function openCodex({ program, folder, model, rights, resume, copy, own, dir, env, version, on, more = [], helper, effort }) {
  let thread, turn, level = rights, server; const asks = new Map(), items = new Map(); let n = 0;
  const lent = model && !own, vars = { ...(env ?? process.env), ...(lent ? { MHF_MODEL_KEY: model.key } : {}) };
  const say = (item) => { items.set(item.id, item); on({ item }); };
  async function asked(o, answer, refuse) {
    const p = o.params ?? {}, id = `ask-${++n}`, open = (ask, reply) => { asks.set(id, { ...ask, id, reply, server: o.id }); on({ ask: { id, ...ask } }); };
    if (o.method === 'item/commandExecution/requestApproval') {
      const can = p.availableDecisions ?? ['accept', 'acceptForSession', 'decline'], net = p.networkApprovalContext;
      // A reason is only given for a step out of the sandbox. The ones it offers, and no in words of its own: a plain no lets it go on another way.
      return open({ what: 'run', item: p.itemId, line: p.command ? plain(p.command) : undefined, folder: p.cwd, text: p.reason ?? '', net: net ? `${net.protocol ?? ''}://${net.host}` : undefined, ...(net || p.reason || level === 'folder' ? { beyond: true } : {}), choices: ['once', 'session', 'no', 'stop'] }, (c) => answer({ decision: c === 'once' ? 'accept' : c === 'session' ? (can.includes('acceptForSession') || !can.some((x) => x?.acceptWithExecpolicyAmendment) ? 'acceptForSession' : 'accept') : c === 'stop' ? 'cancel' : 'decline' }));
    }
    if (o.method === 'item/fileChange/requestApproval') {
      const files = items.get(p.itemId)?.files ?? [];
      if (level === 'edit' && !p.grantRoot && files.length && files.every((f) => !/^([a-z]:|\/|\.\.)/i.test(f.path))) return answer({ decision: 'accept' });
      return open({ what: 'change', item: p.itemId, files, text: p.reason ?? '', ...(p.grantRoot || level === 'folder' || files.some((f) => /^([a-z]:|\/|\.\.)/i.test(f.path)) ? { beyond: true } : {}), choices: ['once', 'session', 'no', 'stop'] }, (c) => answer({ decision: { once: 'accept', session: 'acceptForSession', stop: 'cancel' }[c] ?? 'decline' }));
    }
    if (o.method === 'item/permissions/requestApproval') return open({ what: 'more', beyond: true, text: p.reason ?? '', line: words(p.permissions ?? {}), choices: ['once', 'session', 'no'] }, (c) => answer({ permissions: c === 'no' ? {} : p.permissions, scope: c === 'session' ? 'session' : 'turn' }));
    if (o.method === 'item/tool/requestUserInput') return open({ what: 'question', text: '', questions: (p.questions ?? []).map((q) => ({ id: q.id, text: q.question ?? q.header ?? '', options: (q.options ?? []).map((x) => ({ label: x.label, about: x.description ?? '' })), many: false, free: q.isOther !== false, secret: q.isSecret === true })), choices: ['once', 'no'] }, (c, a) => answer({ answers: c === 'no' ? {} : Object.fromEntries(Object.entries(a ?? {}).map(([k, v]) => [k, { answers: v }])) }));
    if (o.method === 'mcpServer/elicitation/request') { const f = p.requestedSchema?.properties ?? {}; return open({ what: 'question', text: p.message ?? '', from: p.serverName, url: p.url, questions: Object.entries(f).map(([k, v]) => ({ id: k, text: v.title ?? v.description ?? k, options: (v.enum ?? (v.type === 'boolean' ? ['true', 'false'] : [])).map((label) => ({ label: String(label), about: '' })), many: false, free: !v.enum && v.type !== 'boolean' })), choices: ['once', 'no'] }, (c, a) => answer(c === 'no' ? { action: 'decline', content: null } : { action: 'accept', content: Object.fromEntries(Object.entries(f).map(([k, v]) => { const x = a?.[k]?.[0] ?? ''; return [k, v.type === 'boolean' ? x === 'true' : /number|integer/.test(v.type) ? Number(x) : x]; })) })); }
    return refuse('This app does not do that.');
  }
  function heard(m, p) {
    if (p.threadId && thread && p.threadId !== thread) { if (m === 'item/completed' && p.item?.type === 'agentMessage') on({ item: { ...toItem(p.item, folder), id: `${p.threadId}:${p.item.id}`, kind: 'use', name: 'helper', about: '', output: p.item.text, state: 'done' } }); return; }
    if (m === 'item/started' || m === 'item/completed') { const i = toItem(p.item, folder), was = items.get(i.id); if (i.kind === 'run' && was?.kind === 'run' && !i.output) i.output = was.output; return say(i); }
    if (m === 'item/agentMessage/delta' || m === 'item/plan/delta') return on({ more: { item: p.itemId, field: 'text', text: p.delta } });
    if (m === 'item/reasoning/summaryTextDelta' || m === 'item/reasoning/textDelta') return on({ more: { item: p.itemId, field: 'text', text: p.delta } });
    if (m === 'item/commandExecution/outputDelta') return on({ more: { item: p.itemId, field: 'output', text: p.delta } });
    if (m === 'item/fileChange/patchUpdated') { const w = items.get(p.itemId); if (w) say({ ...w, files: toItem({ type: 'fileChange', id: p.itemId, changes: p.changes ?? [], status: 'inProgress' }, folder).files }); return; }
    if (m === 'turn/started') { turn = p.turn.id; return on({ turn: 'working' }); }
    if (m === 'turn/completed') { turn = undefined; for (const a of asks.values()) on({ closed: a.id }); asks.clear(); const e = p.turn.error; return on({ turn: p.turn.status === 'failed' ? 'failed' : 'idle', stopped: p.turn.status === 'interrupted', error: e ? [e.message, e.additionalDetails].filter(Boolean).join(' ').slice(0, 2000) : undefined }); }
    if (m === 'turn/plan/updated') return on({ plan: (p.plan ?? []).map((s) => ({ text: s.step, state: s.status === 'completed' ? 'done' : s.status === 'inProgress' ? 'running' : 'waiting' })) });
    if (m === 'thread/tokenUsage/updated') { const u = p.tokenUsage; return on({ tokens: { in: u.total.inputTokens, out: u.total.outputTokens, now: u.last.totalTokens, window: u.modelContextWindow ?? undefined } }); }
    if (m === 'thread/name/updated') return on({ title: p.threadName ?? p.name });
    if (m === 'serverRequest/resolved') { const a = [...asks.values()].find((x) => x.server === p.requestId); if (a) { asks.delete(a.id); on({ closed: a.id }); } return; }
    if (m === 'error' && !p.willRetry) return on({ item: { id: `e${++n}`, kind: 'error', text: p.error?.message ?? 'It failed.' } });
    if (m === 'error') return on({ note: p.error?.message });
    if ((m === 'warning' || m === 'guardianWarning') && !/Model metadata for/.test(p.message ?? '')) return on({ item: { id: `w${++n}`, kind: 'note', what: 'warning', text: p.message } });
    if (m === 'model/rerouted') return on({ item: { id: `w${++n}`, kind: 'note', what: 'warning', text: `${p.fromModel} → ${p.toModel}` } });
  }
  let list;
  if (lent) { await mkdir(dir, { recursive: true }); list = join(dir, `models-${randomBytes(5).toString('hex')}.json`); await writeFile(`${list}.new`, JSON.stringify(catalog(model.models))); await rename(`${list}.new`, list); }
  // A model of this computer reads slowly, so it is not told about tools that only OpenAI's own service has.
  const config = lent ? { model_providers: { [PROVIDER]: { name: 'Material Hugging Face', base_url: `${model.address}/v1`, wire_api: 'responses', env_key: 'MHF_MODEL_KEY', stream_idle_timeout_ms: 1_800_000, stream_max_retries: 1, request_max_retries: 1 } }, model_catalog_json: list, web_search: 'disabled', features: { multi_agent: false, goals: false, apps: false, image_generation: false } } : {};
  server = await openServer({ program, cwd: folder, env: vars, version, args: more, heard, asked: (...a) => void asked(...a), gone: (e) => on({ gone: e.message }) });
  const set = () => ({ approvalPolicy: RIGHTS[level].approvalPolicy, sandbox: RIGHTS[level].sandbox });
  try {
    const base = { cwd: folder, ...set(), config: { ...config, ...(effort ? { model_reasoning_effort: effort } : {}) }, ...(lent ? { model: model.models[0].id, modelProvider: PROVIDER } : model?.name ? { model: model.name } : {}) };
    const r = resume ? await server.call(copy ? 'thread/fork' : 'thread/resume', { threadId: resume, excludeTurns: true, ...base }) : await server.call('thread/start', { ...base, ...(helper ? { developerInstructions: helper } : {}) });
    thread = r.thread.id; return {
      id: thread, tree: server.tree, call: server.call, model: r.model,
      async send(text, { files = [], pictures = [] } = {}) {
        const input = [{ type: 'text', text, text_elements: [] }, ...pictures.map((path) => ({ type: 'localImage', path })), ...files.map((path) => ({ type: 'mention', name: path.split(/[\\/]/).pop(), path }))];
        if (turn) { await server.call('turn/steer', { threadId: thread, input, expectedTurnId: turn }); return; }
        const s = set(); await server.call('turn/start', { threadId: thread, input, approvalPolicy: s.approvalPolicy, sandboxPolicy: POLICY[s.sandbox] });
      },
      answer(id, choice, answers) { const a = asks.get(id); if (!a) return false; asks.delete(id); a.reply(choice, answers); on({ closed: id }); return true; },
      async stop() { if (turn) await server.call('turn/interrupt', { threadId: thread, turnId: turn }); },
      rights(next) { level = next; },
      shorten: () => server.call('thread/compact/start', { threadId: thread }),
      review: (target) => server.call('review/start', { threadId: thread, delivery: 'inline', target }),
      shell: (command) => server.call('thread/shellCommand', { threadId: thread, command }),
      rename: (name) => server.call('thread/name/set', { threadId: thread, name }),
      end: () => server.end(),
    };
  } catch (e) { await server.end(); throw e; }
}
