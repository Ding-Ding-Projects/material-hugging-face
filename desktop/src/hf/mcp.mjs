// Tool servers a chat can use, over the Model Context Protocol: programs on this computer (talked to
// through their standard input and output) and addresses on the web. The page only ever sees names,
// descriptions and answers. Values a person typed for a program's environment stay here, encrypted.
import { spawn as start } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, win32 } from 'node:path';

const VERSION = '2025-06-18';
const KEEP = process.platform === 'win32' ? ['PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMFILES', 'PROCESSOR_ARCHITECTURE', 'TEMP', 'USERNAME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH'] : ['PATH', 'HOME', 'LANG', 'LOGNAME', 'SHELL', 'TERM', 'TMPDIR', 'USER'];
const LIMIT = 200_000;

/** Checks what a person typed for a server and returns only the parts that are kept. */
export function clean(s) {
  const name = String(s?.name ?? '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(name)) throw new Error('Give it a name of letters, numbers, - or _, up to 32.');
  const base = { name, trusted: s.trusted === true };
  if (s.kind === 'http') {
    let u; try { u = new URL(String(s.url)); } catch { throw new Error('That is not an address.'); }
    if (u.username || u.password) throw new Error('Leave the name and password out of the address.');
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname))) throw new Error('The address must start with https://');
    return { ...base, kind: 'http', url: u.href, account: s.account === true };
  }
  const command = String(s.command ?? '').trim();
  if (!command || /[\0\r\n]/.test(command)) throw new Error('Write the program to start.');
  const args = (Array.isArray(s.args) ? s.args : []).map(String);
  if (args.length > 60 || args.some((a) => /[\0]/.test(a) || a.length > 4000)) throw new Error('Those arguments cannot be used.');
  const env = Object.fromEntries(Object.entries(s.env ?? {}).map(([k, v]) => { if (!/^[A-Za-z_]\w*$/.test(k)) throw new Error(`"${k}" is not a name for a variable.`); return [k, String(v)]; }));
  return { ...base, kind: 'program', command, args, env };
}

/** Only Hugging Face itself and its Spaces may be sent the account's token. */
export const mayHaveToken = (url, hub) => { const u = new URL(url), h = new URL(hub); return u.origin === h.origin || (u.protocol === 'https:' && (u.hostname === 'huggingface.co' || u.hostname.endsWith('.hf.space'))); };

/** Reads the parts of an event stream until the answer with this id is there. */
async function fromEvents(body, id) {
  const reader = body.getReader(), dec = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    text += done ? '\n\n' : dec.decode(value, { stream: true });
    let cut;
    while ((cut = /\r?\n\r?\n/.exec(text))) {
      const block = text.slice(0, cut.index); text = text.slice(cut.index + cut[0].length);
      const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (!data) continue;
      let m; try { m = JSON.parse(data); } catch { continue; }
      if (m.id === id && ('result' in m || 'error' in m)) { void reader.cancel().catch(() => {}); return m; }
    }
    if (done) throw new Error('The server stopped before it answered.');
  }
}

function overHttp(s, { fetch: send, token, hub, version }) {
  let n = 0, session = '', agreed = '';
  const post = async (message, ms) => {
    const t = s.account && mayHaveToken(s.url, hub()) ? token() : undefined;
    const res = await send(s.url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(ms), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': `material-hugging-face/${version}`, ...(session ? { 'mcp-session-id': session } : {}), ...(agreed ? { 'mcp-protocol-version': agreed } : {}), ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(message) });
    session = res.headers.get('mcp-session-id') ?? session;
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'This server wants to know who you are.' : `The server answered ${res.status}. ${(await res.text().catch(() => '')).slice(0, 200)}`.trim());
    if (message.id === undefined) return undefined;
    return (res.headers.get('content-type') ?? '').includes('event-stream') ? fromEvents(res.body, message.id) : res.json();
  };
  return {
    ask: async (method, params, ms) => { const r = await post({ jsonrpc: '2.0', id: ++n, method, params }, ms); if (r?.error) throw new Error(r.error.message ?? 'The server refused.'); return r?.result; },
    tell: (method) => post({ jsonrpc: '2.0', method }, 15_000),
    agree: (v) => { agreed = v; },
    close: () => { if (session) void send(s.url, { method: 'DELETE', headers: { 'mcp-session-id': session } }).catch(() => {}); },
  };
}

/** The whole path of a program on Windows, looked for the way Windows does. Nothing when it is not there. */
export function onWindows(command, env, exists = existsSync) {
  const ends = /\.[a-z0-9]+$/i.test(command) ? [''] : [];
  ends.push(...String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean));
  const places = /[\\/]/.test(command) ? [''] : String(env.PATH ?? env.Path ?? '').split(';').map((p) => p.trim().replace(/^"|"$/g, '')).filter(Boolean);
  for (const p of places) for (const e of ends) { const full = p ? win32.join(p, command + e) : command + e; if (exists(full)) return full; }
  return '';
}
/** npx and friends are command files on Windows, which only the command prompt can start. */
export function launch(command, args, platform = process.platform, env = process.env, exists = existsSync) {
  if (platform !== 'win32') return [command, args];
  const full = onWindows(command, env, exists);
  if (!full) throw new Error(`"${command}" was not found on this computer.`);
  if (/\.(exe|com)$/i.test(full)) return [full, args];
  command = full;
  const bad = [command, ...args].find((a) => /["&|<>^%!\r\n]/.test(a));
  if (bad) throw new Error(`On Windows, ${JSON.stringify(bad)} cannot be passed on safely. Use the full path of an .exe file.`);
  return ['cmd.exe', ['/d', '/s', '/c', `"${[command, ...args].map((a) => (/[\s()]/.test(a) || !a ? `"${a}"` : a)).join(' ')}"`], { windowsVerbatimArguments: true }];
}

function overProgram(s, { spawn, env, onExit }) {
  let n = 0, rest = '', log = '', gone = '';
  const waiting = new Map();
  const [command, args, extra] = launch(s.command, s.args, process.platform, env);
  const child = spawn(command, args, { ...extra, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...Object.fromEntries(KEEP.filter((k) => env[k] !== undefined).map((k) => [k, env[k]])), ...s.env } });
  const stop = (why) => { if (gone) return; gone = why; for (const w of waiting.values()) w.no(new Error(why)); waiting.clear(); onExit(why); };
  child.on('error', (e) => stop(e.code === 'ENOENT' ? `"${s.command}" was not found on this computer.` : e.message));
  child.on('exit', (code) => stop(`The program ended${code === null ? '' : ` (${code})`}. ${log.trim().split('\n').slice(-3).join(' ').slice(0, 400)}`.trim()));
  child.stderr.on('data', (d) => { log = (log + d).slice(-4000); });
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    rest += d;
    if (rest.length > 20_000_000) { child.kill(); stop('The program sent far too much.'); return; }
    let cut;
    while ((cut = rest.indexOf('\n')) >= 0) {
      const line = rest.slice(0, cut).trim(); rest = rest.slice(cut + 1);
      if (!line) continue;
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.method && m.id !== undefined) { child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, ...(m.method === 'ping' ? { result: {} } : { error: { code: -32601, message: 'Not supported' } }) })}\n`); continue; }
      const w = waiting.get(m.id);
      if (w) { waiting.delete(m.id); if (m.error) w.no(new Error(m.error.message ?? 'The program refused.')); else w.ok(m.result); }
    }
  });
  return {
    ask: (method, params, ms) => new Promise((ok, no) => {
      if (gone) { no(new Error(gone)); return; }
      const id = ++n, t = setTimeout(() => { waiting.delete(id); no(new Error('The program did not answer in time.')); }, ms);
      waiting.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    }),
    tell: async (method) => { child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`); },
    agree: () => {},
    close: () => { gone ||= 'It was stopped.'; child.stdin.end(); setTimeout(() => child.kill(), 500).unref(); },
  };
}

/** What a tool sent back, as text a model can read. */
export function answerText(r) {
  const parts = (r?.content ?? []).map((p) => (p.type === 'text' ? p.text : p.type === 'resource' ? p.resource?.text ?? `[${p.resource?.uri ?? 'a file'}]` : p.type === 'resource_link' ? p.uri : `[${p.type}${p.mimeType ? `, ${p.mimeType}` : ''}]`));
  const text = parts.join('\n') || (r?.structuredContent ? JSON.stringify(r.structuredContent) : '');
  return text.length > LIMIT ? `${text.slice(0, LIMIT)}\n[cut here]` : text;
}

export async function createMcp({ file, fetch: send, token, hub, safeStorage, version = '0', env = process.env, spawn = start, need }) {
  let servers = [];
  const open = new Map(), problems = new Map();
  const canSeal = () => { try { return !!safeStorage?.isEncryptionAvailable(); } catch { return false; } };
  const session = new Map(); // environment values when this computer cannot encrypt: only until the app closes
  try {
    for (const s of JSON.parse(await readFile(file, 'utf8'))) {
      let secret = {};
      if (s.sealed) try { secret = JSON.parse(safeStorage.decryptString(Buffer.from(s.sealed, 'base64'))); } catch { problems.set(s.name, 'Its environment values can no longer be read. Type them again.'); }
      try { servers.push(clean({ ...s, env: { ...Object.fromEntries((s.names ?? []).map((k) => [k, ''])), ...secret } })); } catch { /* a damaged entry is left out */ }
    }
  } catch { /* none saved yet */ }
  const save = async () => {
    const out = servers.map(({ env: e, ...s }) => { const names = Object.keys(e ?? {}); return names.length ? { ...s, names, ...(canSeal() ? { sealed: safeStorage.encryptString(JSON.stringify(e)).toString('base64') } : {}) } : s; });
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.new`, JSON.stringify(out, null, 2), { mode: 0o600 });
    await rename(`${file}.new`, file);
  };
  const find = (name) => { const s = servers.find((x) => x.name === name); if (!s) throw new Error('That server is not in the list.'); return s; };
  const close = (name) => { open.get(name)?.then((c) => c.link.close(), () => {}); open.delete(name); };

  // Most tool servers are started by one of these. The one that is missing is brought along.
  const NEEDS = { node: 'node', npx: 'node', npm: 'node', uv: 'uv', uvx: 'uv', docker: 'docker' };
  async function connect(s) {
    const brings = s.kind !== 'http' && NEEDS[String(s.command).replace(/\.(exe|cmd)$/i, '')]; if (brings && need) await need(brings);
    const link = s.kind === 'http' ? overHttp(s, { fetch: send, token, hub, version }) : overProgram(s, { spawn, env, onExit: (why) => { open.delete(s.name); problems.set(s.name, why); } });
    try {
      const hello = await link.ask('initialize', { protocolVersion: VERSION, capabilities: {}, clientInfo: { name: 'material-hugging-face', version } }, 60_000);
      link.agree(hello?.protocolVersion ?? VERSION);
      await link.tell('notifications/initialized');
      const tools = [];
      let cursor;
      do { const r = await link.ask('tools/list', cursor ? { cursor } : {}, 30_000); tools.push(...(r?.tools ?? [])); cursor = r?.nextCursor; } while (cursor && tools.length < 500);
      problems.delete(s.name);
      return { link, title: hello?.serverInfo?.title ?? hello?.serverInfo?.name ?? s.name, tools: tools.map((t) => ({ name: String(t.name), title: String(t.title ?? t.annotations?.title ?? t.name), description: String(t.description ?? '').slice(0, 2000), parameters: t.inputSchema ?? { type: 'object', properties: {} }, reads: t.annotations?.readOnlyHint === true })) };
    } catch (e) { link.close(); throw e; }
  }
  const ready = (name) => {
    if (!open.has(name)) { const p = connect(find(name)); open.set(name, p); p.catch((e) => { if (open.get(name) === p) open.delete(name); problems.set(name, e.message); }); }
    return open.get(name);
  };
  const guard = (fn) => async (...a) => { try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { ok: false, error: e?.name === 'TimeoutError' ? 'The server did not answer in time.' : e?.cause?.code ? `The server could not be reached. (${e.cause.code})` : e.message }; } };

  return {
    list: () => servers.map(({ env: e, ...s }) => ({ ...s, names: Object.keys(e ?? {}), running: open.has(s.name), problem: problems.get(s.name) ?? '', kept: !Object.keys(e ?? {}).length || canSeal() })),
    save: guard(async (s, before) => {
      const old = servers.find((x) => x.name === before);
      const next = clean({ ...s, env: Object.fromEntries(Object.entries(s.env ?? {}).map(([k, v]) => [k, v === null ? old?.env?.[k] ?? '' : v])) });
      if (servers.some((x) => x.name === next.name && x.name !== before)) throw new Error('There is one with that name already.');
      if (before) close(before);
      problems.delete(before); problems.delete(next.name);
      servers = old ? servers.map((x) => (x === old ? next : x)) : [...servers, next];
      await save();
      return {};
    }),
    remove: guard(async (name) => { close(name); servers = servers.filter((x) => x.name !== name); problems.delete(name); await save(); return {}; }),
    tools: guard(async (name) => { const c = await ready(name); return { title: c.title, tools: c.tools }; }),
    call: guard(async (name, tool, args) => {
      const c = await ready(name);
      if (!c.tools.some((t) => t.name === tool)) throw new Error('That server has no such tool.');
      const r = await c.link.ask('tools/call', { name: tool, arguments: args && typeof args === 'object' ? args : {} }, 300_000);
      return { text: answerText(r), failed: r?.isError === true };
    }),
    stop: guard(async (name) => { close(name); return {}; }),
    closeAll: () => { for (const n of [...open.keys()]) close(n); },
  };
}
