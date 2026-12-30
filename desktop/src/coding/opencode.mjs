// OpenCode, driven through its own server: `opencode serve` on this computer only, behind a password
// that is made anew each time. What it says is turned into the same items as those of the other agent.
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { lineDiff } from './diff.mjs';
import { startTree } from './tree.mjs';

const PROVIDER = 'material-hugging-face', LOOKS = { read: 'allow', glob: 'allow', grep: 'allow', list: 'allow', lsp: 'allow', todowrite: 'allow', question: 'allow', skill: 'allow' };
/** What each level of trust means in OpenCode's own permissions. The last one is its own `--auto` for everything. */
export const PERMISSIONS = {
  read: { ...LOOKS, edit: 'deny', bash: 'deny', task: 'deny', webfetch: 'ask', websearch: 'ask', external_directory: 'ask', doom_loop: 'ask' },
  ask: { '*': 'ask', ...LOOKS },
  edit: { '*': 'ask', ...LOOKS, edit: 'allow' },
  folder: { '*': 'allow', external_directory: 'ask', doom_loop: 'ask' },
  yolo: { '*': 'allow', read: 'allow', edit: 'allow', bash: 'allow', external_directory: 'allow', doom_loop: 'allow', webfetch: 'allow', websearch: 'allow', task: 'allow', skill: 'allow' },
};
const rules = (level) => Object.entries(PERMISSIONS[level]).map(([permission, action]) => ({ permission, pattern: '*', action }));

/** One running server and how to ask it. */
export async function openServer({ program, cwd, env = process.env, config = {}, args = [], heard = () => {}, gone = () => {} }) {
  const password = randomBytes(24).toString('base64url');
  const tree = startTree(program, ['serve', '--port', '0', '--hostname', '127.0.0.1', ...args], { cwd, env: { ...env, OPENCODE_SERVER_PASSWORD: password, OPENCODE_SERVER_USERNAME: 'opencode', OPENCODE_CLIENT: 'app', OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_CONFIG_CONTENT: JSON.stringify({ autoupdate: false, ...config }) } }), { child } = tree;
  let out = '', over = false, base; const stop = new AbortController(); child.stdin.end();
  const why = () => out.trim().split('\n').at(-1)?.replace(/\x1b\[[\d;]*m/g, '').slice(0, 400) ?? '';
  const end = (e) => { if (over) return; over = true; stop.abort(); gone(e); };
  const up = new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('OpenCode did not start in time.')), 120_000), see = (d) => { out = (out + d).slice(-8000); const m = /listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m && !base) { base = m[1]; clearTimeout(t); ok(); } };
    child.stdout.on('data', see); child.stderr.on('data', see); child.once('error', () => { clearTimeout(t); no(new Error('OpenCode could not be started.')); end(new Error('OpenCode could not be started.')); });
    child.once('exit', (code) => { clearTimeout(t); const e = new Error(`OpenCode ended${code ? ` (${code})` : ''}. ${why()}`.trim()); no(e); end(e); });
  });
  const headers = { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`, 'content-type': 'application/json' };
  async function call(method, path, body, { ms = 60_000 } = {}) {
    if (over) throw new Error('OpenCode is not running.');
    let r; try { r = await fetch(base + path, { method, headers, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(ms)]), ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); } catch (e) { throw new Error(over ? 'OpenCode is not running.' : `OpenCode did not answer. ${e.name === 'TimeoutError' ? 'It took too long.' : ''}`.trim()); }
    const t = await r.text(); let j; try { j = t ? JSON.parse(t) : undefined; } catch { j = t; }
    if (!r.ok) throw Object.assign(new Error(String(j?.data?.message ?? j?.message ?? j?.error?.message ?? (typeof j === 'string' && j ? j : `OpenCode answered ${r.status}.`)).slice(0, 2000)), { status: r.status });
    return j;
  }
  try { await tree.ready; await up; } catch (e) { await tree.end(); throw e; }
  /** What it says by itself. The line is taken up again when it breaks. */
  let begun; const first = new Promise((ok) => { begun = ok; });
  (async () => {
    for (let tries = 0; !over && tries < 50; tries++) {
      try {
        const r = await fetch(`${base}/event`, { headers, signal: stop.signal }); let buf = ''; const read = new TextDecoder();
        for await (const c of r.body) { buf += read.decode(c, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const l = buf.slice(0, i).split('\n').filter((x) => x.startsWith('data:')).map((x) => x.slice(5).trim()).join(''); buf = buf.slice(i + 2); if (!l) continue; let o; try { o = JSON.parse(l); } catch { continue; } begun(); tries = 0; heard(o.type, o.properties ?? {}); } }
      } catch { if (over) return; }
      await new Promise((ok) => setTimeout(ok, 300));
    }
  })();
  await Promise.race([first, new Promise((ok) => setTimeout(ok, 5000))]);
  return { call, tree, over: () => over, end: async () => { over = true; stop.abort(); await tree.end(); }, log: () => out };
}

const NAMES = { read: 'read', glob: 'find', grep: 'find', list: 'find', webfetch: 'web', websearch: 'web', task: 'helper', skill: 'skill', lsp: 'read', todowrite: 'plan' };
const counts = (d) => { let add = 0, del = 0; for (const l of String(d ?? '').split('\n')) { if (/^\+(?!\+\+ )/.test(l)) add++; else if (/^-(?!-- )/.test(l)) del++; } return { add, del }; };
/** One part of an answer as an item of this app. */
export function toItem(p, folder = '') {
  const id = p.id, short = (x) => (folder && String(x).startsWith(folder) ? String(x).slice(folder.length).replace(/^[\\/]/, '') : String(x ?? '')).replaceAll('\\', '/'), s = p.state ?? {}, at = s.time?.start ?? p.time?.start, took = s.time?.end ? s.time.end - s.time.start : undefined;
  if (p.type === 'text') return p.synthetic || p.ignored ? undefined : { id, at, kind: 'text', text: p.text };
  if (p.type === 'reasoning') return { id, at, kind: 'thought', text: p.text };
  if (p.type === 'compaction') return { id, kind: 'note', what: 'shorter' };
  if (p.type === 'retry') return { id, kind: 'note', what: 'warning', text: p.error?.data?.message ?? p.error?.message ?? '' };
  if (p.type === 'subtask') return { id, kind: 'use', name: 'helper', about: p.description ?? p.prompt ?? '', state: 'running' };
  if (p.type !== 'tool' || s.status === 'pending') return undefined;
  const i = s.input ?? {}, m = s.metadata ?? {}, no = s.status === 'error' && /reject|denied|not allowed|prevents you from using/i.test(s.error ?? ''), state = no ? 'refused' : { running: 'running', completed: 'done', error: 'failed' }[s.status];
  if (p.tool === 'bash') return { id, call: p.callID, at, kind: 'run', line: i.command ?? '', about: i.description, folder: short(i.workdir ?? ''), output: String(s.error && !m.output ? s.error : m.output ?? s.output ?? '').replace(/^\(no output\)$/, '').slice(-65_536), code: m.exit ?? undefined, took, state: state === 'done' && m.exit ? 'failed' : state };
  if (p.tool === 'todowrite') return undefined;
  if (['edit', 'write', 'patch', 'apply_patch', 'multiedit'].includes(p.tool)) {
    const list = Array.isArray(m.files) && m.files.length ? m.files.map((f) => ({ path: short(f.relativePath ?? f.filePath ?? f.path), how: { add: 'add', delete: 'delete' }[f.type] ?? 'edit', diff: f.patch ?? f.diff ?? (typeof f.before === 'string' ? lineDiff(f.before, f.after ?? '').text : undefined) })) : [{ path: short(i.filePath ?? ''), how: p.tool === 'write' && m.exists === false ? 'add' : 'edit', diff: m.diff ?? (p.tool === 'edit' && typeof i.oldString === 'string' ? lineDiff(i.oldString, i.newString ?? '').text : undefined), ...(p.tool === 'write' && !m.diff ? { text: i.content } : {}) }];
    return { id, call: p.callID, at, kind: 'change', state, took, ...(s.error ? { error: s.error } : {}), files: list.map((f) => ({ ...f, ...(f.text !== undefined ? { add: String(f.text).replace(/\n$/, '').split('\n').length, del: 0 } : counts(f.diff)) })) };
  }
  return { id, call: p.callID, at, kind: 'use', name: NAMES[p.tool] ?? p.tool, about: String(s.title || short(i.filePath ?? i.path ?? '') || i.pattern || i.url || i.query || i.description || i.name || '').slice(0, 2000), output: String(s.error ?? s.output ?? '').slice(-20_000), took, state };
}

/** Opens one session. It hears and answers the same way as the one of Codex. */
export async function openOpenCode({ program, folder, model, rights, resume, copy, own, env, on, more = [], helper, effort }) {
  let session, level = rights, server, busy = false, stopped = false; const asks = new Map(), items = new Map(), roles = new Map(), waiting = new Map(), always = new Set(); let n = 0;
  const lent = model && !own, first = lent ? model.models[0] : undefined, main = lent ? { providerID: PROVIDER, modelID: first.id } : model?.name ? { providerID: model.name.split('/')[0], modelID: model.name.split('/').slice(1).join('/') } : undefined;
  const config = { permission: PERMISSIONS[level], ...(lent ? {
    provider: { [PROVIDER]: { npm: '@ai-sdk/openai-compatible', name: 'Material Hugging Face', options: { baseURL: `${model.address}/v1`, apiKey: model.key, timeout: false }, models: Object.fromEntries(model.models.map((m) => [m.id, { name: m.label, tool_call: true, ...(m.context ? { limit: { context: m.context, output: Math.min(8192, Math.round(m.context / 4)) } } : {}) }])) } },
    model: `${PROVIDER}/${first.id}`, small_model: `${PROVIDER}/${first.id}`,
  } : {}) };
  const part = (p) => { const role = roles.get(p.messageID); if (!role) { waiting.set(p.id, p); return; } if (role === 'user') { if (p.type === 'text' && !p.synthetic) { const i = { id: p.messageID, at: Date.now(), kind: 'you', text: p.text }; items.set(i.id, i); on({ item: i }); } return; } const i = toItem(p, folder); if (!i) return; items.set(i.id, i); on({ item: i }); };
  const reply = (id, r, message) => server.call('POST', `/permission/${id}/reply`, { reply: r, ...(message ? { message } : {}) }).catch(() => {});
  function asked(p) {
    const key = JSON.stringify([p.permission, p.always ?? p.patterns]); if (level === 'yolo' || always.has(key)) return void reply(p.id, 'once');
    const m = p.metadata ?? {}, call = p.tool?.callID, item = [...items.values()].find((i) => i.call === call)?.id, diff = m.diff ?? '', files = m.files?.length ? m.files.map((f) => ({ path: f.relativePath ?? f.filePath, how: { add: 'add', delete: 'delete' }[f.type] ?? 'edit', diff: f.patch ?? f.diff, ...counts(f.patch ?? f.diff) })) : [{ path: String(m.filepath ?? p.patterns?.[0] ?? '').replace(folder, '').replace(/^[\\/]/, '').replaceAll('\\', '/'), how: 'edit', diff, ...counts(diff) }];
    const ask = p.permission === 'bash' ? { what: 'run', line: m.command ?? p.patterns.join('\n'), folder } : p.permission === 'edit' ? { what: 'change', files } : { what: 'more', beyond: true, name: p.permission, line: String(m.url ?? m.filepath ?? m.query ?? p.patterns?.join('\n') ?? '') };
    asks.set(p.id, { reply: (c, a) => { if (c === 'session') always.add(key); if (c === 'stop') void stop(); return reply(p.id, c === 'once' || c === 'session' ? 'once' : 'reject', c === 'no' ? a?.why?.[0] ?? a?.why : undefined); } });
    on({ ask: { id: p.id, item, text: '', ...ask, choices: ['once', 'session', 'no', 'stop'] } });
  }
  const closed = (id) => { if (asks.delete(id)) on({ closed: id }); };
  function heard(type, p) {
    const sid = p.sessionID ?? p.info?.sessionID ?? p.part?.sessionID; if (!session || (sid && sid !== session && !/^(permission|question)\./.test(type))) return;
    if (type === 'message.updated') { const i = p.info; roles.set(i.id, i.role); for (const [k, w] of waiting) if (w.messageID === i.id) { waiting.delete(k); part(w); }
      if (i.role === 'assistant') { const t = i.tokens; if (t && (t.input || t.output)) on({ tokens: { add: { id: i.id, in: t.input + (t.cache?.read ?? 0), out: t.output + (t.reasoning ?? 0) }, now: t.input + (t.cache?.read ?? 0) + t.output, window: first?.context } }); if (i.error && i.error.name !== 'MessageAbortedError') on({ item: { id: `e-${i.id}`, kind: 'error', text: i.error.data?.message ?? i.error.name } }); } return; }
    if (type === 'message.part.updated') return part(p.part);
    if (type === 'message.part.delta') { if (roles.get(p.messageID) === 'assistant' && items.has(p.partID)) on({ more: { item: p.partID, field: 'text', text: p.delta } }); return; }
    if (type === 'permission.asked') return asked(p);
    if (type === 'permission.replied' || type === 'question.replied' || type === 'question.rejected') return closed(p.requestID);
    if (type === 'question.asked') { asks.set(p.id, { reply: (c, a) => (c === 'no' ? server.call('POST', `/question/${p.id}/reject`) : server.call('POST', `/question/${p.id}/reply`, { answers: p.questions.map((_q, k) => a?.[String(k)] ?? []) })).catch(() => {}) }); return on({ ask: { id: p.id, what: 'question', text: '', questions: p.questions.map((q, k) => ({ id: String(k), text: q.question, options: (q.options ?? []).map((o) => ({ label: o.label, about: o.description ?? '' })), many: q.multiple === true, free: q.custom !== false })), choices: ['once', 'no'] } }); }
    if (type === 'todo.updated') return on({ plan: p.todos.map((t) => ({ text: t.content, state: { completed: 'done', in_progress: 'running', cancelled: 'refused' }[t.status] ?? 'waiting' })) });
    if (type === 'session.updated' && p.info?.title && !/^New session - /.test(p.info.title)) return on({ title: p.info.title, share: p.info.share?.url });
    if (type === 'session.status') { const s = p.status?.type; if (s === 'busy' && !busy) { busy = true; stopped = false; on({ turn: 'working' }); } if (s === 'retry') on({ note: p.status.message }); return; }
    if (type === 'session.error') { if (p.error?.name !== 'MessageAbortedError') on({ failed: p.error?.data?.message ?? p.error?.name ?? 'It failed.' }); return; }
    if (type === 'session.idle' && busy) { busy = false; for (const id of [...asks.keys()]) closed(id); on({ turn: 'idle', stopped }); }
  }
  async function stop() { stopped = true; await server.call('POST', `/session/${session}/abort`); }
  server = await openServer({ program, cwd: folder, env, config, args: more, heard, gone: (e) => on({ gone: e.message }) });
  try {
    const s = resume ? (copy ? await server.call('POST', `/session/${resume}/fork`, {}) : await server.call('GET', `/session/${resume}`)) : await server.call('POST', '/session', { permission: rules(level) });
    session = s.id; if (resume) await server.call('PATCH', `/session/${session}`, { permission: rules(level) }).catch(() => {});
    return {
      id: session, tree: server.tree, call: server.call, model: first?.id ?? model?.name,
      async send(text, { files = [], pictures = [] } = {}) {
        await server.call('POST', `/session/${session}/prompt_async`, { ...(main ? { model: main } : {}), ...(helper ? { agent: helper } : {}), ...(effort ? { variant: effort } : {}), parts: [{ type: 'text', text }, ...[...files, ...pictures].map((path) => ({ type: 'file', mime: MIME[/\.(\w+)$/.exec(path)?.[1]?.toLowerCase()] ?? 'text/plain', filename: path.split(/[\\/]/).pop(), url: pathToFileURL(path).href }))] });
      },
      command: (name, args) => server.call('POST', `/session/${session}/command`, { command: name, arguments: args ?? '', ...(main ? { model: `${main.providerID}/${main.modelID}` } : {}), ...(helper ? { agent: helper } : {}) }, { ms: 3_600_000 }),
      answer(id, choice, answers) { const a = asks.get(id); if (!a) return false; asks.delete(id); void a.reply(choice, answers); on({ closed: id }); return true; },
      stop,
      rights(next) { level = next; return server.call('PATCH', `/session/${session}`, { permission: rules(next) }).catch(() => {}); },
      helper(name) { helper = name; },
      shorten: () => server.call('POST', `/session/${session}/summarize`, main ?? {}, { ms: 1_800_000 }),
      shell: (command) => server.call('POST', `/session/${session}/shell`, { command, agent: helper ?? 'build', ...(main ? { model: main } : {}) }, { ms: 1_800_000 }),
      rename: (title) => server.call('PATCH', `/session/${session}`, { title }),
      share: () => server.call('POST', `/session/${session}/share`), unshare: () => server.call('DELETE', `/session/${session}/share`),
      end: () => server.end(),
    };
  } catch (e) { await server.end(); throw e; }
}
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf' };
