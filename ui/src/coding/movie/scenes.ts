// What a coding session did, cut into scenes. Every scene stands for steps that really happened, in their
// order; nothing is added to fill a gap. No drawing here, so the app, the hosted page and the tests share it.
export interface MFile { path: string; to?: string; how?: string; add?: number; del?: number; diff?: string; text?: string }
export interface MItem { id: string; seq?: number; at?: number; kind: string; text?: string; line?: string; folder?: string; output?: string; code?: number; took?: number; state?: string; files?: any[]; name?: string; about?: string; looks?: string[]; what?: string; choices?: string[]; open?: boolean; answer?: string; beyond?: boolean; credit?: number }
export interface MSession { outside?: boolean; id: string; tool: string; title: string; folder: string; model?: any; state: string; error?: string; yolo?: boolean; rights?: string; at?: number; yes?: { left: number; used: number }; plan?: { text: string; state?: string }[]; tokens?: { in: number; out: number; now?: number; window?: number } }

export type Kind = 'task' | 'say' | 'think' | 'look' | 'write' | 'run' | 'web' | 'helper' | 'tool' | 'note' | 'end';
export interface Row { kind: ' ' | '+' | '-' | '@'; n: number | ''; text: string }
export interface Tests { pass: number; fail: number }
export interface Scene {
  key: string; kind: Kind; at: number; until: number; ids: string[]; running: boolean; bad?: boolean; refused?: boolean; credit?: number;
  /** Files or folders this scene goes to, written with forward slashes from the folder of the session. */
  places: string[]; text?: string; file?: MFile; rows?: Row[]; more?: number; line?: string; output?: string; code?: number; tests?: Tests; name?: string;
}

/** A unified diff as numbered lines. */
export function rowsOf(f: MFile): Row[] {
  if (f.diff === undefined) return (f.text ?? '').replace(/\n$/, '').split('\n').map((text, i) => ({ kind: f.how === 'delete' ? '-' : '+', n: i + 1, text }));
  const out: Row[] = []; let a = 1, b = 1;
  for (const l of f.diff.replace(/\n$/, '').split('\n')) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l); if (m) { a = +m[1]; b = +m[2]; if (out.length) out.push({ kind: '@', n: '', text: '' }); continue; }
    if (/^(---|\+\+\+|diff |index |\\ No newline|new file|deleted file|similarity|rename )/.test(l)) continue;
    if (l[0] === '+') out.push({ kind: '+', n: b++, text: l.slice(1) }); else if (l[0] === '-') out.push({ kind: '-', n: a++, text: l.slice(1) }); else { out.push({ kind: ' ', n: b++, text: l.slice(1) }); a++; }
  }
  return out;
}

export const bare = (s = ''): string => s.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').replace(/\r(?!\n)/g, '\n');
/** How many tests a program says it ran. Only what it says itself counts; without such words there is no number. */
export function testsOf(output = ''): Tests | undefined {
  const t = bare(output).slice(-20_000), last = (r: RegExp) => { const m = [...t.matchAll(r)].at(-1); return m ? Number(m[1]) : undefined; };
  const two = (p?: number, f?: number): Tests | undefined => (p === undefined && f === undefined ? undefined : { pass: p ?? 0, fail: f ?? 0 });
  const tap = last(/^(?:#|ℹ) pass (\d+)\s*$/gm); if (tap !== undefined) return two(tap, last(/^(?:#|ℹ) fail (\d+)\s*$/gm));
  const rust = [...t.matchAll(/^test result: \w+\. (\d+) passed; (\d+) failed/gm)]; if (rust.length) return two(rust.reduce((n, m) => n + +m[1], 0), rust.reduce((n, m) => n + +m[2], 0));
  const net = /Failed:\s+(\d+), Passed:\s+(\d+)/.exec(t); if (net) return two(+net[2], +net[1]);
  const line = [...t.matchAll(/^\s*(?:Tests:?\s.*|=*\s*(?:\d+ (?:passed|failed|skipped|errors?|warnings?|xfailed|xpassed|deselected)(?:, )?)+ in [\d.]+s.*)$/gm)].at(-1)?.[0]; if (line) { const p = /(\d+) passed/.exec(line), f = /(\d+) failed/.exec(line); if (p || f) return two(p ? +p[1] : undefined, f ? +f[1] : undefined); }
  return two(last(/^\s*(\d+) passing\b/gm), last(/^\s*(\d+) failing\b/gm));
}

const slashes = (p: string, folder = '') => { const s = p.replaceAll('\\', '/'), f = folder.replaceAll('\\', '/').replace(/\/$/, ''); return (f && (s === f || s.startsWith(`${f}/`)) ? s.slice(f.length + 1) || '.' : s).replace(/^\.\//, '').replace(/\/$/, ''); };
const LOOKS = new Set(['read', 'find', 'picture', 'skill', 'lsp']);
/** Whether words name a file or folder, and not a search or a sentence. */
export const isPath = (p: string): boolean => !!p && p.length < 260 && !/[\n*?"<>|{}()]/.test(p) && (/[\\/]/.test(p) || /^[\w .@+-]+\.\w{1,12}$/.test(p) || /^\.[\w.-]+$/.test(p) || /^(?:Makefile|Dockerfile|LICENSE|README)$/.test(p)) && !/^\w+:\/\//.test(p);

/** Cuts the steps of a session into scenes. A step may give several, one for each file it changed. */
export function cut(items: MItem[], session: MSession): Scene[] {
  const out: Scene[] = [], list = items.filter((i) => i.kind !== 'ask');
  let clock = list[0]?.at ?? session.at ?? 0;
  list.forEach((i, n) => {
    const at = Math.max(clock, i.at ?? clock), next = list[n + 1]?.at, until = Math.max(at, i.took ? at + i.took : next ?? at); clock = at;
    const running = i.state === 'running', base = { at, until, ids: [i.id], running, bad: i.state === 'failed', refused: i.state === 'refused', credit: i.credit || undefined, places: [] as string[] };
    const add = (kind: Kind, more: Partial<Scene> = {}, key = i.id) => { out.push({ ...base, key, kind, ...more }); };
    const look = (seen: string[], text?: string) => {
      const places = (text === undefined ? seen : []).filter(isPath).map((p) => slashes(p, session.folder)), last = out.at(-1), words = text ?? seen.filter((p) => !isPath(p)).join(', ');
      if (last?.kind === 'look' && last.places.length + places.length <= 6 && !last.running && !last.bad && !base.bad && !base.refused) { last.ids.push(i.id); last.until = until; last.running = running; last.places.push(...places.filter((p) => !last.places.includes(p))); if (words) last.text = [last.text, words].filter(Boolean).join(', '); return; }
      add('look', { places, text: words || undefined });
    };
    switch (i.kind) {
      case 'you': add('task', { text: i.text }); break;
      case 'text': if (i.text?.trim()) add('say', { text: i.text }); break;
      case 'thought': if (i.text?.trim()) add('think', { text: i.text }); break;
      case 'run': if (i.looks?.length && !base.bad && !base.refused) look(i.looks); else add('run', { line: i.line, output: i.output, code: i.code, text: i.about, tests: running ? undefined : testsOf(i.output) }); break;
      case 'change': {
        const files = (i.files ?? []) as MFile[], most = 6;
        files.slice(0, most).forEach((f, k) => add('write', { file: f, rows: rowsOf(f), places: [slashes(f.path, session.folder)], more: k === most - 1 ? Math.max(0, files.length - most) : 0 }, k ? `${i.id} ${k}` : i.id)); break;
      }
      case 'use': if (LOOKS.has(i.name ?? '')) look([i.about ?? ''], i.name === 'find' && !/[\\/]/.test(i.about ?? '') ? i.about : undefined); else if (i.name === 'web') add('web', { text: i.about }); else if (i.name === 'helper') add('helper', { text: i.about }); else if (i.name !== 'plan') add('tool', { name: i.name, text: i.about }); break;
      default: if (i.text || i.kind === 'error') add('note', { text: i.text, name: i.what, bad: i.kind === 'error' });
    }
  });
  return out;
}

/** What stands at the end of a session, counted from its own steps. */
export interface Sum { files: number; commands: number; failed: number; tests?: Tests; work: number }
export function sumOf(items: MItem[]): Sum {
  const files = new Set<string>(); let commands = 0, failed = 0, tests: Tests | undefined, work = 0, from = 0, last = 0;
  for (const i of items) {
    if (i.kind === 'you') { if (from) work += last - from; from = i.at ?? 0; last = from; }
    if (i.kind === 'change' && i.state !== 'refused' && i.state !== 'failed') for (const f of i.files ?? []) files.add(f.path);
    if (i.kind === 'run' && i.state !== 'refused') { commands++; if (i.state === 'failed') failed++; tests = testsOf(i.output) ?? tests; }
    if (i.at) last = Math.max(last, i.at + (i.took ?? 0));
  }
  if (from) work += last - from; return { files: files.size, commands, failed, tests, work: Math.max(0, work) };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** How long a scene needs to be understood, at normal speed. */
export function playFor(s: Scene): number {
  switch (s.kind) {
    case 'task': return clamp(1800 + (s.text?.length ?? 0) * 22, 2400, 6000);
    case 'say': return clamp(1300 + (s.text?.length ?? 0) * 20, 1800, 6500);
    case 'think': return clamp(1200 + (s.text?.length ?? 0) * 6, 1600, 3500);
    case 'look': return clamp(700 + Math.max(1, s.places.length) * 1000, 1500, 6500);
    case 'write': return clamp(1500 + Math.min(s.rows?.length ?? 0, 40) * 150, 2200, 7500);
    case 'run': return clamp(1700 + Math.min((s.output ?? '').split('\n').length, 24) * 90 + (s.tests ? 1700 : 0), 2200, 6500);
    case 'end': return 4000;
    default: return clamp(1500 + (s.text?.length ?? 0) * 10, 1900, 3600);
  }
}
/** How long it takes when real waits are kept: as long as it really took, and never too short to see. */
export const lasts = (s: Scene, real: boolean): number => (real ? Math.max(playFor(s), s.until - s.at) : playFor(s));

/** How fast to show what is behind, so that live stays live. Above the last mark, scenes are left out of the picture and told in one line. */
export const hurry = (behind: number): number => (behind < 1500 ? 1 : behind < 5000 ? 1.6 : behind < 10_000 ? 3 : 5);
export const TOO_FAR = 16_000;
