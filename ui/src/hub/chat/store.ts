// Conversations, kept in this app's own database on this computer. A conversation is a tree of
// messages: writing a message again or asking for another answer adds a branch and loses nothing.
export interface Picture { name: string; type: string; url: string }
import type { Held } from '../plan-state';
export interface ToolCall { id: string; name: string; arguments: string; state?: 'asking' | 'running' | 'done' | 'failed' | 'declined'; result?: string; ms?: number }
export interface Message {
  id: string; parent: string | null; role: 'user' | 'assistant'; at: number; text: string; pictures?: Picture[]; files?: { name: string; text: string }[];
  thought?: string; thoughtMs?: number; tools?: ToolCall[]; before?: { text: string; tools: ToolCall[] }[];
  model?: string; provider?: string; /** How much of a model of this computer was on the graphics card, from 0 to 1. */ card?: number; tokens?: { in: number; out: number }; ms?: number; first?: number; error?: string; needs?: string; /** What held it back, when that was the person's own AI plan. */ held?: Held; step?: { text: string; share?: number; held?: string }; stopped?: boolean; finish?: string; liked?: boolean;
}
export interface Params { temperature?: number; top_p?: number; max_tokens?: number; frequency_penalty?: number; presence_penalty?: number; seed?: number; stop?: string[]; reasoning_effort?: string; response_format?: any; tool_choice?: string; logprobs?: boolean; top_logprobs?: number }
export interface Chat {
  id: string; title: string; named?: boolean; made: number; at: number; pinned?: boolean; folder?: string; archived?: boolean; unread?: number;
  model: string; provider: string; server?: string; here?: import('./here').Here; system: string; params: Params; tools: string[]; custom?: string; servers?: string[]; rounds?: number; agent?: string; ask?: string[]; helpers?: string[]; tokens?: number; minutes?: number; helper?: boolean; keep: number; auto: boolean;
  messages: Record<string, Message>; pick: Record<string, string>; waiting: { text: string; pictures?: Picture[]; files?: { name: string; text: string }[] }[]; draft?: string;
}
export const ROOT = '';
export const uid = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const DEFAULTS_KEY = 'material-hugging-face.chat-defaults.v1';
export function chatDefaults(): Partial<Chat> { try { return JSON.parse(localStorage.getItem(DEFAULTS_KEY) ?? '{}'); } catch { return {}; } }
export function keepDefaults(c: Chat): void { localStorage.setItem(DEFAULTS_KEY, JSON.stringify({ model: c.model, provider: c.provider, server: c.server, here: c.here, system: c.system, params: c.params, tools: c.tools, custom: c.custom, keep: c.keep, auto: c.auto })); }
export function newChat(o: Partial<Chat> = {}): Chat {
  const d = chatDefaults();
  return { id: uid(), title: '', made: Date.now(), at: Date.now(), model: '', provider: 'fastest', system: '', params: {}, tools: [], keep: 40, auto: true, ...d, messages: {}, pick: {}, waiting: [], ...o };
}

/** The messages on screen: from the start, following the chosen branch at every fork. */
export function thread(c: Chat): Message[] {
  const out: Message[] = [];
  let at = c.pick[ROOT];
  while (at && c.messages[at] && out.length < 5000) { out.push(c.messages[at]); at = c.pick[at]; }
  return out;
}
export const siblings = (c: Chat, m: Message): Message[] => Object.values(c.messages).filter((x) => x.parent === m.parent && x.role === m.role).sort((a, b) => a.at - b.at);
export function add(c: Chat, m: Omit<Message, 'id' | 'at'> & { at?: number }): Message {
  const full = { at: Date.now(), ...m, id: uid() } as Message;
  c.messages[full.id] = full;
  c.pick[m.parent ?? ROOT] = full.id;
  c.at = full.at;
  return full;
}
/** Takes a message out together with everything that follows it. */
export function drop(c: Chat, id: string): void {
  const m = c.messages[id];
  if (!m) return;
  for (const x of Object.values(c.messages)) if (x.parent === id) drop(c, x.id);
  delete c.messages[id]; delete c.pick[id];
  const key = m.parent ?? ROOT;
  if (c.pick[key] === id) { const left = siblings(c, m).filter((x) => x.id !== id).pop(); if (left) c.pick[key] = left.id; else delete c.pick[key]; }
}

export function toMarkdown(c: Chat, o: { thought?: boolean; tools?: boolean } = {}): string {
  return `# ${c.title}\n\n${c.model}\n\n${c.system ? `> ${c.system.replace(/\n/g, '\n> ')}\n\n` : ''}${thread(c).map((m) => `## ${m.role === 'user' ? 'You' : m.model ?? 'Assistant'}\n\n${o.thought && m.thought ? `<details><summary>Thinking</summary>\n\n${m.thought}\n\n</details>\n\n` : ''}${o.tools ? (m.tools ?? []).map((t) => `\`${t.name}(${t.arguments})\`\n\n`).join('') : ''}${m.text}\n`).join('\n')}`;
}
/** Reads chats from a file this app or HuggingChat wrote, or a plain list of role and content. */
export function fromFile(text: string): Chat[] {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? (data.every((x) => x?.role && x.content !== undefined) ? [{ messages: data }] : data) : data.chats ?? data.conversations ?? [data];
  return list.map((x: any): Chat | null => {
    if (x?.messages && !Array.isArray(x.messages) && x.pick) return { ...newChat(), ...x, id: uid(), waiting: [], unread: 0 };
    if (!Array.isArray(x?.messages)) return null;
    const c = newChat({ title: String(x.title ?? ''), model: String(x.model ?? ''), named: !!x.title });
    let parent: string | null = null;
    for (const m of x.messages) {
      const role = m.role ?? m.from;
      const body = typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((p: any) => p.text ?? '').join('\n') : '';
      if (role === 'system') { c.system = body; continue; }
      if (role !== 'user' && role !== 'assistant') continue;
      parent = add(c, { parent, role, text: body, thought: m.reasoning, at: Date.parse(m.createdAt) || undefined as any }).id;
    }
    if (!c.title) c.title = thread(c)[0]?.text.slice(0, 60) ?? '';
    return Object.keys(c.messages).length ? c : null;
  }).filter((c: Chat | null): c is Chat => !!c);
}

// Storage
const memory = new Map<string, Chat>();
let database: Promise<IDBDatabase> | null = null;
const open = (): Promise<IDBDatabase> => (database ??= new Promise((ok, no) => {
  const r = indexedDB.open('material-hugging-face-chat', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('chats', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
}));
const has = () => typeof indexedDB !== 'undefined';
export const chats = {
  ready: false,
  error: '',
  async load(): Promise<void> {
    if (this.ready && !this.error) return; // read again, an answer that is being written would lose its chat
    if (has()) {
      try {
        const db = await open();
        const list = await new Promise<Chat[]>((ok, no) => { const r = db.transaction('chats').objectStore('chats').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
        for (const c of list) { for (const m of Object.values(c.messages)) if (m.role === 'assistant' && ((m.step = undefined), !m.text && !m.error && !m.ms)) m.error = 'The app closed before the answer was finished.'; for (const m of Object.values(c.messages)) for (const t of m.tools ?? []) if (t.state === 'running') t.state = 'asking'; memory.set(c.id, c); }
      } catch (e) { this.error = String((e as Error)?.message ?? e); }
    }
    this.ready = true;
  },
  all: (): Chat[] => [...memory.values()].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.at - a.at),
  get: (id: string): Chat | undefined => memory.get(id),
  put(c: Chat): void { memory.set(c.id, c); void this.save(c); },
  async save(c: Chat): Promise<void> {
    if (!has()) return;
    try { const db = await open(); await new Promise<void>((ok, no) => { const tx = db.transaction('chats', 'readwrite'); tx.objectStore('chats').put(structuredClone(c)); tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); }); this.error = ''; }
    catch (e) { this.error = String((e as Error)?.message ?? e); }
  },
  remove(id: string): void { memory.delete(id); if (has()) void open().then((db) => db.transaction('chats', 'readwrite').objectStore('chats').delete(id)); },
};
