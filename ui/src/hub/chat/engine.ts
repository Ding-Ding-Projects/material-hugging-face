// Asks the model and keeps the conversation up to date while the answer arrives. Any number of
// chats can be answering at once, and what is written meanwhile waits in line and goes by itself.
import { helperFor, helperSpecs, settingsOf } from './agents';
import { zh } from '../../cantonese';
import { hub } from '../api';
import { onStream } from '../state';
import { redraw } from '../../load';
import { provide } from '../../workbar';
import { notifications } from '../../notifications';
import { heldWords } from '../plan-state';
import { newChat, add, Chat, chats, Message, Params, Picture, ROOT, thread, ToolCall } from './store';
import { specs, TOOLS } from './tools';
import { serverTool, wake } from './servers';
import { here, hereOf, prepare, stepText } from './here';
import { canAct } from '../../bridge';

interface Live { stream?: number; chat: Chat; message: Message; started: number; thinking?: number; rounds: number; stopped?: boolean }
const live = new Map<string, Live>(); // by the id of the message being written
const MAX_ROUNDS = 8;
let looking = ''; // the chat on screen
export const lookAt = (id: string): void => { looking = id; const c = chats.get(id); if (c?.unread) { c.unread = 0; void chats.save(c); } };
export const isLive = (c: Chat): boolean => [...live.values()].some((l) => l.chat.id === c.id);
export const liveMessage = (id: string): boolean => live.has(id);
provide('replies', () => [...live.entries()].map(([id, l]) => ({ id: `c:${id}`, icon: 'forum', title: l.chat.title || l.chat.model, detail: l.message.model ?? l.chat.model, href: `#/chat/${l.chat.id}`, stop: () => stopChat(l.chat) })));
export const liveCount = (): number => live.size;

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
const userContent = (m: { text: string; pictures?: Picture[]; files?: { name: string; text: string }[] }): string | Part[] => {
  const text = [m.text, ...(m.files ?? []).map((f) => `\n\n[File: ${f.name}]\n${f.text}`)].join('');
  return m.pictures?.length ? [...m.pictures.map((p): Part => ({ type: 'image_url', image_url: { url: p.url } })), { type: 'text', text }] : text;
};
const called = (t: ToolCall) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: t.arguments || '{}' } });
const answered = (tools: ToolCall[]) => tools.map((t) => ({ role: 'tool', tool_call_id: t.id, content: t.result ?? '' }));

/** The request a chat would send for the messages up to and including `last`. */
export function requestFor(c: Chat, upTo?: Message): { server?: string; model: string; messages: any[]; params: Params & { tools?: any[] } } {
  const all = thread(c);
  const end = upTo ? all.findIndex((m) => m.id === upTo.id) : all.length;
  const kept = all.slice(0, end < 0 ? all.length : end).filter((m) => !(m.role === 'assistant' && !m.text && !m.tools?.length)).slice(-Math.max(1, c.keep));
  while (kept.length && kept[0].role !== 'user') kept.shift();
  const messages: any[] = c.system.trim() ? [{ role: 'system', content: c.system }] : [];
  for (const m of kept) {
    if (m.role === 'user') { messages.push({ role: 'user', content: userContent(m) }); continue; }
    for (const b of m.before ?? []) messages.push({ role: 'assistant', content: b.text, tool_calls: b.tools.map(called) }, ...answered(b.tools));
    if (m.text) messages.push({ role: 'assistant', content: m.text });
  }
  for (const b of upTo?.before ?? []) messages.push({ role: 'assistant', content: b.text, tool_calls: b.tools.map(called) }, ...answered(b.tools));
  const tools = specs(c.tools, c.custom, c.servers, c.helper ? [] : helperSpecs(c.helpers));
  const { tool_choice, ...params } = c.params;
  return { ...(c.server ? { server: c.server } : {}), model: c.server || !c.provider ? c.model : `${c.model}:${c.provider}`, messages, params: { ...params, ...(tools.length ? { tools, ...(tool_choice && tool_choice !== 'auto' ? { tool_choice } : {}) } : {}) } };
}

let timer: ReturnType<typeof setTimeout> | undefined;
const soon = () => { timer ??= setTimeout(() => { timer = undefined; redraw(); }, 60); };
let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  onStream((e) => {
    const l = [...live.values()].find((x) => x.stream === e.id);
    if (!l) return;
    const m = l.message;
    if (e.type === 'delta') {
      if (e.thought) { l.thinking ??= Date.now(); m.thought = (m.thought ?? '') + e.thought; }
      if (e.text) { if (l.thinking && !m.thoughtMs) m.thoughtMs = Date.now() - l.thinking; m.text += e.text; }
      soon();
    } else if (e.type === 'end') void finish(l, e);
  });
}

async function finish(l: Live, e: any): Promise<void> {
  const { chat: c, message: m } = l;
  const r = e.message;
  if (r) {
    if (!m.text && r.content) m.text = r.content;
    m.finish = r.finish; m.provider = r.provider ?? m.provider;
    if (r.usage) m.tokens = { in: (m.tokens?.in ?? 0) + (r.usage.prompt_tokens ?? 0), out: (m.tokens?.out ?? 0) + (r.usage.completion_tokens ?? 0) };
  }
  if (l.thinking && !m.thoughtMs) m.thoughtMs = Date.now() - l.thinking;
  m.first ??= e.first;
  m.ms = Date.now() - l.started;
  if (e.stopped || l.stopped) { m.stopped = true; m.held = e.held; } else if (!e.ok) { m.error = e.needs === 'plan' ? heldWords(e.held) : e.error; m.needs = e.needs; m.held = e.held; }
  const calls: ToolCall[] = (r?.tools ?? []).filter((t: any) => t?.name);
  if (e.ok && !l.stopped && calls.length) { m.tools = calls.map((t, i) => ({ ...t, id: t.id || `call-${i}-${m.id}` })); await runTools(l); return; }
  end(l);
}

/** Runs what the model asked for. Tools that are not ours, or need a yes, wait for the person. */
async function runTools(l: Live): Promise<void> {
  const m = l.message;
  await Promise.all(m.tools!.map(async (t) => {
    const tool = TOOLS.find((x) => x.id === t.name), far = serverTool(t.name);
    const other = helperFor(t.name), key = far?.server.name ?? other?.id ?? t.name;
    if (l.chat.ask?.includes(key) || (far ? !far.server.trusted : (!tool && !other) || !l.chat.auto)) { t.state = 'asking'; return; }
    await runTool(l.chat, t);
  }));
  void chats.save(l.chat);
  if (l.stopped) { m.stopped = true; end(l); return; }
  if (m.tools!.some((t) => t.state === 'asking')) { live.delete(m.id); redraw(); if (looking !== l.chat.id || document.hidden) notifications.add({ source: 'action', tone: 'info', title: `${l.chat.title || l.chat.model} waits for you`, href: `#/chat/${l.chat.id}` }); return; }
  await goOn(l.chat, m, l.rounds + 1, l.started);
}
const helping = new Map<string, Chat[]>(); // the chats of helpers, by the chat that asked them
const ended = new Map<string, (m: Message) => void>();
/** Another agent does one part of the work in a chat of its own, which can be opened like any other. */
async function runHelper(from: Chat, name: string, task: string): Promise<string> {
  const a = helperFor(name)!, c = newChat({ ...settingsOf(a), ...(a.model ? { here: undefined } : { model: from.model, provider: from.provider, server: from.server, here: from.here }), title: `${a.name}: ${task}`.replace(/\s+/g, ' ').slice(0, 80), named: true, helper: true, helpers: [], archived: true, folder: from.folder });
  chats.put(c); helping.set(from.id, [...(helping.get(from.id) ?? []), c]);
  try {
    const done = new Promise<Message>((ok) => ended.set(c.id, ok));
    await send(c, task); c.archived = true; void chats.save(c);
    const m = await done;
    if (m.error) throw new Error(m.error); if (m.stopped) throw new Error('It was stopped.');
    return m.text || 'It gave no answer.';
  } finally { ended.delete(c.id); helping.set(from.id, (helping.get(from.id) ?? []).filter((x) => x !== c)); }
}
async function runTool(c: Chat, t: ToolCall): Promise<void> {
  const tool = TOOLS.find((x) => x.id === t.name), far = serverTool(t.name);
  const from = Date.now();
  t.state = 'running'; soon();
  try {
    const args = JSON.parse(t.arguments || '{}');
    if (far) { const r = await hub()!.mcpCall(far.server.name, far.tool.name, args); if (!r.ok) throw new Error(r.error); t.result = r.text.slice(0, 60_000); t.state = r.failed ? 'failed' : 'done'; }
    else if (helperFor(t.name)) { t.result = (await runHelper(c, t.name, String(args.task ?? ''))).slice(0, 60_000); t.state = 'done'; }
    else { const v = await tool!.run(args); t.result = (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 30_000); t.state = 'done'; }
  }
  catch (e) { t.result = `Error: ${(e as Error).message}`; t.state = 'failed'; }
  t.ms = Date.now() - from; soon();
}
/** Answers one waiting tool call: run it, give a result by hand, or say no. */
export async function answerTool(c: Chat, m: Message, t: ToolCall, how: 'run' | 'no' | { result: string }): Promise<void> {
  if (how === 'run') await runTool(c, t);
  else if (how === 'no') { t.state = 'declined'; t.result = 'The person declined this call.'; }
  else { t.state = 'done'; t.result = how.result; }
  void chats.save(c); redraw();
  if (!m.tools!.some((x) => x.state === 'asking' || x.state === 'running')) await goOn(c, m, (m.before?.length ?? 0) + 1, Date.now());
}
async function goOn(c: Chat, m: Message, rounds: number, started: number): Promise<void> {
  m.before = [...(m.before ?? []), { text: m.text, tools: m.tools! }];
  m.tools = undefined; m.text = ''; m.error = undefined;
  const most = c.rounds ?? MAX_ROUNDS;
  if (rounds > most) { m.error = `Stopped after ${most} rounds of tools.`; end({ chat: c, message: m, started, rounds }); return; }
  const used = (m.tokens?.in ?? 0) + (m.tokens?.out ?? 0), over = c.tokens && used >= c.tokens ? `Stopped after ${used} tokens, because ${c.tokens} is the most it may use for one answer.` : c.minutes && Date.now() - started >= c.minutes * 60_000 ? `Stopped after ${c.minutes} minutes, the longest it may work on one answer.` : '';
  if (over) { m.error = over; end({ chat: c, message: m, started, rounds }); return; }
  await start(c, m, rounds, started);
}

function end(l: Live): void {
  const { chat: c, message: m } = l;
  live.delete(m.id);
  if (c.server && !m.error && canAct()) void here<{ share?: number }>('here-use', { url: c.server, model: c.model }).then((u) => { if (u.share !== undefined) { m.card = u.share; void chats.save(c); redraw(); } }, () => {});
  c.at = Date.now();
  const told = ended.get(c.id); if (told) { ended.delete(c.id); void chats.save(c); told(m); redraw(); return; }
  if (looking !== c.id || document.hidden) { c.unread = (c.unread ?? 0) + 1; if (!m.stopped) notifications.add({ source: 'action', tone: m.error ? 'error' : 'info', title: m.error ? `${c.title || c.model} could not answer` : `${c.title || c.model} answered`, detail: m.error, href: `#/chat/${c.id}` }); }
  void chats.save(c);
  redraw();
  if (!m.error && !m.stopped && !c.named && !c.title) void name(c);
  const next = !m.error && c.waiting.shift();
  if (next) void send(c, next.text, next.pictures, next.files);
}

async function start(c: Chat, m: Message, rounds = 0, started = Date.now()): Promise<void> {
  listen();
  const l: Live = { chat: c, message: m, started, rounds };
  live.set(m.id, l);
  redraw();
  if (c.servers?.length) { const bad = await wake(c.servers); if (bad) { m.error = bad; m.ms = 0; end(l); return; } if (l.stopped) { m.stopped = true; end(l); return; } }
  const w = canAct() ? hereOf(c) : undefined;
  if (w) {
    // Fetched and started when needed, so a chat goes on answering after the app was closed.
    try {
      const j = await prepare(w, (x) => { m.step = { text: stepText(x), share: x.total ? x.done / x.total : undefined }; soon(); }, () => !!l.stopped);
      m.step = undefined;
      if (l.stopped || j.state === 'stopped') { m.stopped = true; end(l); return; }
      if (j.state !== 'done' || !j.answer) { m.error = zh(j.error || 'The model could not be started.'); m.needs = j.needs ?? 'here'; m.ms = 0; end(l); return; }
      c.server = j.answer.url; c.model = m.model = j.answer.model; if (j.answer.what) c.here = j.answer.what; else c.here = w;
      l.started = Date.now(); void chats.save(c);
    } catch (e) { m.step = undefined; m.error = (e as Error).message; m.needs = (e as any).needs ?? 'here'; m.ms = 0; end(l); return; }
  }
  const r = await hub()!.chat(requestFor(c, m));
  if (r.ok) { l.stream = r.id; if (l.stopped) void hub()!.stopStream(r.id); }
  else { m.error = r.error; m.needs = r.needs; m.ms = 0; end(l); }
}

/** Sends a message, or puts it in line while the model is still busy with the one before. */
export async function send(c: Chat, text: string, pictures?: Picture[], files?: { name: string; text: string }[]): Promise<void> {
  if (isLive(c)) { c.waiting.push({ text, pictures, files }); void chats.save(c); redraw(); return; }
  const hook = await runBridge0(text);
  const last = thread(c).at(-1);
  add(c, { parent: last?.id ?? null, role: 'user', text: hook, ...(pictures?.length ? { pictures } : {}), ...(files?.length ? { files } : {}) });
  if (!c.title) c.title = (text || files?.[0]?.name || pictures?.[0]?.name || '').replace(/\s+/g, ' ').slice(0, 60);
  c.archived = false;
  answer(c);
}
/** Extensions may tidy a message before it goes; with none switched on it is sent as written. */
async function runBridge0(text: string): Promise<string> {
  if (!(globalThis as any).materialHuggingFace?.bridge || !text) return text;
  try { const r = await (globalThis as any).materialHuggingFace.bridge.run({ op: 'ext-run', hook: 'chat.message', input: { message: text } }); const list = r.ok ? JSON.parse(r.output).results : []; return list.reduce((t: string, x: any) => (typeof x.answer?.message === 'string' && x.answer.message ? x.answer.message : t), text); } catch { return text; }
}
export function answer(c: Chat): void {
  const last = thread(c).at(-1);
  if (!last) return;
  const m = add(c, { parent: last.id, role: 'assistant', text: '', model: c.model });
  chats.put(c);
  void start(c, m);
}
/** Another answer to the same question; the first one stays as a version. */
export function again(c: Chat, m: Message, model?: string): void {
  if (isLive(c)) return;
  const n = add(c, { parent: m.parent, role: 'assistant', text: '', model: model ?? c.model });
  void start(c, n);
}
/** The same place with other words; what followed the old words stays as a version. */
export function rewrite(c: Chat, m: Message, text: string): void {
  if (isLive(c)) return;
  add(c, { parent: m.parent, role: 'user', text, pictures: m.pictures, files: m.files });
  answer(c);
}
export function choose(c: Chat, m: Message, to: Message): void { c.pick[m.parent ?? ROOT] = to.id; void chats.save(c); redraw(); }
export function stopChat(c: Chat): void { for (const h of helping.get(c.id) ?? []) stopChat(h); for (const l of live.values()) if (l.chat.id === c.id) { l.stopped = true; if (l.stream) void hub()!.stopStream(l.stream); } }

/** A chat is named after its first words; asking the model for a better name is up to the person. */
async function name(c: Chat): Promise<void> { c.title ||= thread(c)[0]?.text.slice(0, 60) ?? ''; void chats.save(c); }
export function askForName(c: Chat): void {
  const first = thread(c).slice(0, 4).map((m) => `${m.role}: ${m.text.slice(0, 600)}`).join('\n');
  let text = '', id = -1;
  const off = onStream((e) => { if (e.id !== id) return; if (e.type === 'delta') text += e.text ?? ''; if (e.type === 'end') { off(); const t = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim().split('\n').pop()!.replace(/^["'*#\s]+|["'*.\s]+$/g, '').slice(0, 80); if (t) { c.title = t; c.named = true; void chats.save(c); redraw(); } } });
  void hub()!.chat({ ...(c.server ? { server: c.server } : {}), model: c.server ? c.model : `${c.model}:${c.provider}`, messages: [{ role: 'user', content: `Give this conversation a title of at most six words, in its own language. Answer with the title only.\n\n${first}` }], params: { max_tokens: 400 } }).then((r) => { if (r.ok) id = r.id; else off(); });
}

