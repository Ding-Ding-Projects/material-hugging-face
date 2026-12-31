// Every command of Codex and OpenCode as a form: read from the program's own help, so a new version
// brings its new commands along. A command runs without a terminal, and all it starts ends with it.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
import { startTree } from './tree.mjs';

const bare = (s) => String(s).replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').replace(/\r/g, '');
const ask = (program, words, env) => new Promise((ok) => execFile(program, [...words, '--help'], { env: { ...env, NO_COLOR: '1', COLUMNS: '160', OPENCODE_DISABLE_AUTOUPDATE: '1' }, windowsHide: true, timeout: 60_000, maxBuffer: 1 << 22 }, (_e, out, err) => ok(bare(out || err))));
const tidy = (l) => l.map((x) => x.trim()).join(' ').replace(/\s+/g, ' ').trim();

/** The help of Codex: names on one line, their meaning on the lines below or beside them. */
function readClap(text) {
  const parts = { head: [] }; let at = 'head'; for (const l of text.split('\n')) { const m = /^([A-Z][A-Za-z ]*):$/.exec(l); if (m) parts[at = m[1]] ??= []; else if (/^Usage: /.test(l)) { at = 'Usage'; parts.Usage = [l]; } else (parts[at] ??= []).push(l); }
  const blocks = (ls = []) => { const out = []; for (const l of ls) { if (/^ {2,6}(-|\[|<|[a-z])/.test(l) && !/^ {10}/.test(l)) out.push({ name: l.trim(), more: [] }); else if (out.length && l.trim()) out.at(-1).more.push(l.trim()); } return out; };
  const said = (b) => { const [name, beside] = b.name.split(/ {2,}(.*)/s); return { name, lines: [...(beside ? [beside] : []), ...b.more] }; };
  const commands = blocks(parts.Commands).map(said).map((b) => ({ name: b.name, about: tidy(b.lines).replace(/\s*\[aliases?: [^\]]*\]/, '') })).filter((c) => c.name !== 'help');
  const args = blocks(parts.Arguments).map(said).map((b) => ({ name: b.name.replace(/\.\.\./g, '').replace(/^\[?<(.*)>\]?$|^\[(.*)\]$/, (_m, x, y) => x ?? y), about: tidy(b.lines), many: /\.\.\./.test(b.name), must: b.name.startsWith('<') }));
  const options = blocks(parts.Options).map(said).map((b) => {
    const flags = [...b.name.matchAll(/(?:^|[\s,])(--?[A-Za-z][\w-]*)/g)].map((m) => m[1]), takes = /<([^>]+)>|\[(?:=)?<?([A-Z_]+)>?\]/.exec(b.name.replace(/^.*?--?[\w-]+(?:, --[\w-]+)?/, '')), values = [], rest = []; let list = false;
    for (const l of b.lines) { const m = /\[possible values: ([^\]]+)\]/.exec(l); if (m) values.push(...m[1].split(',').map((v) => [v.trim()])); else if (/^Possible values:/.test(l)) list = true; else if (list && /^- /.test(l)) { const [, v, d] = /^- ([^:]+):?\s*(.*)$/.exec(l); values.push(d ? [v, d] : [v]); } else rest.push(l); }
    return { flags: flags.sort((a, c) => c.length - a.length), about: tidy(rest), ...(takes ? { takes: takes[1] ?? takes[2] } : {}), ...(values.length ? { choices: values } : {}), ...(/repeatable/i.test(tidy(rest)) || /\.\.\./.test(b.name) || /<key=value>|<KEY=VALUE>/i.test(b.name) ? { many: true } : {}) };
  }).filter((o) => o.flags.length && !['--help', '--version'].includes(o.flags[0]));
  return { about: tidy(parts.head), commands, args, options };
}
/** The help of OpenCode: a table, with the kind of value at the end of a line. */
function readYargs(text, words) {
  const parts = { head: [] }; let at = 'head'; for (const l of text.split('\n')) { const m = /^(Commands|Positionals|Options):$/.exec(l); if (m) parts[at = m[1]] = []; else parts[at].push(l); }
  const blocks = (ls = []) => { const out = []; for (const l of ls) { const m = /^( {1,8})(\S.*?)(?: {2,}(.*))?$/.exec(l); if (m && (/^-/.test(m[2]) || !/^ {9}/.test(l))) out.push({ name: m[2], more: [m[3] ?? ''] }); else if (out.length && l.trim()) out.at(-1).more.push(l.trim()); } return out; };
  const kind = (s) => ({ type: /\[(boolean|string|number|array|count)\]/.exec(s)?.[1], choices: /\[choices: ([^\]]*)\]/.exec(s)?.[1]?.split(',').map((v) => [v.trim().replace(/^"|"$/g, '')]), value: /\[default: ("(?:[^"]*)"|[^\]]*\]?)\]/.exec(s)?.[1]?.replace(/^"|"$/g, ''), must: /\[required\]/.test(s), about: s.replace(/\[(?:boolean|string|number|array|count|required|default|choices: [^\]]*|default: (?:"[^"]*"|\[\]|[^\]]*)|aliases: [^\]]*)\]/g, '').replace(/\s+/g, ' ').trim() });
  const lead = `opencode ${words.join(' ')}`.trim();
  // A command without a help of its own shows the first page instead.
  if (words.length && !parts.head.some((l) => l.trim().startsWith(lead))) return { about: '', commands: [], args: [], options: [] };
  const commands = blocks(parts.Commands).filter((b) => b.name.startsWith(`${lead} `)).map((b) => { const name = b.name.slice(lead.length + 1).split(' ')[0]; return { name, about: kind(tidy(b.more)).about }; }).filter((c) => c.name && !/^[[<]/.test(c.name));
  const args = blocks(parts.Positionals).map((b) => { const k = kind(tidy(b.more)); return { name: b.name, about: k.about, many: k.type === 'array', must: k.must }; });
  const options = blocks(parts.Options).map((b) => { const k = kind(tidy(b.more)); return { flags: b.name.split(', ').sort((a, c) => c.length - a.length), about: k.about, ...(k.type && k.type !== 'boolean' ? { takes: k.type } : {}), ...(k.choices ? { choices: k.choices } : {}), ...(k.type === 'array' ? { many: true } : {}), ...(k.value && k.value !== 'false' && k.value !== '[]' ? { v: k.value } : {}) }; }).filter((o) => !['--help', '--version'].includes(o.flags[0]));
  return { about: tidy((parts.head ?? []).filter((l) => !/[█▀▄⠀]/.test(l) && !l.trim().startsWith(lead))), commands, args, options };
}
export const readHelp = async (program, id, words = [], env = process.env) => { const t = await ask(program, words, env); return id === 'codex' ? readClap(t) : readYargs(t, words); };
/** Every command with all below it. The options that every command has are kept once, at the top. */
export async function readAll(program, id, { env = process.env } = {}) {
  const go = async (words, about) => { const h = await readHelp(program, id, words, env), under = []; if (words.length < 4) for (const c of h.commands) under.push({ ...(await go([...words, c.name], c.about)), name: c.name }); return { about: h.about || about, args: h.args, options: h.options, commands: under }; };
  const all = await go([]), key = (o) => JSON.stringify([o.flags, o.about]), some = all.commands.filter((c) => c.options.length), common = all.options.filter((o) => some.length > 3 && some.filter((c) => c.options.some((x) => key(x) === key(o))).length > some.length * 0.8), keys = new Set(common.map(key));
  const clean = (c) => { c.options = c.options.filter((o) => !keys.has(key(o))); c.commands.forEach(clean); }; clean(all); return { ...all, common };
}

const RISK = /^(delete|remove|uninstall|logout|upgrade|update|install|publish|drop|migrate-|queue|db$)/, TRUST = /dangerously|^--yolo$|^--auto$/;
/** What a command could do that is worth a question first. */
export function risks(words, options) { const l = []; if (options.some((o) => TRUST.test(o.flag)) || options.some((o) => o.flag === '--sandbox' && /danger/.test(o.value))) l.push('trust'); if (words.some((w) => RISK.test(w))) l.push('change'); return l; }

export function createCommands({ agents, env = process.env, home = homedir(), known = async (id) => JSON.parse(await readFile(new URL(`./known/${id}.json`, import.meta.url), 'utf8')), start = startTree, now = Date.now }) {
  const runs = new Map(), read = new Map(), listeners = new Set(), tell = (r) => { for (const l of listeners) l({ command: r.id }); };
  const program = async (id) => { const l = await agents.look(id); if (!l.program) throw Object.assign(new Error(`${l.name} is not on this computer yet.`), { needs: 'agent', tool: id }); return l; };
  /** The commands of the version that runs here. */
  async function list({ id }) {
    const l = await agents.look(id), mine = await known(id), all = { slash: mine.slash }; if (!l.program || l.running === mine.version) return { ...all, version: mine.version, commands: mine.commands };
    const k = `${id}@${l.running}`; if (!read.has(k)) { const p = readAll(l.program, id, { env }); read.set(k, p); p.catch(() => read.delete(k)); } return { ...all, version: l.running, commands: await read.get(k) };
  }
  const find = (top, words) => words.reduce((c, w) => c?.commands.find((x) => x.name === w), top);
  const shown = (r, whole) => ({ id: r.id, tool: r.tool, line: r.line, folder: r.folder, state: r.state, code: r.code, at: r.at, took: r.took, link: r.link, ...(whole ? { output: r.output } : {}) });
  async function run({ id, words = [], args = [], options = [], folder, sure, input }) {
    const l = await program(id), { commands } = await list({ id }), c = find(commands, words); if (!Array.isArray(words) || !c) throw new Error('That command is not known.');
    const place = folder ?? home; if (!isAbsolute(place) || !(await stat(place).catch(() => null))?.isDirectory()) throw new Error('That folder is not there.');
    const allowed = [...c.options, ...commands.common, ...commands.options], flags = [];
    for (const o of options) { const k = allowed.find((x) => x.flags.includes(o.flag)); if (!k) throw new Error('That option is not known.'); if (!k.takes) { flags.push(o.flag); continue; } const v = String(o.value ?? ''); if (/[\0]/.test(v)) throw new Error('That option is not known.'); flags.push(o.flag.startsWith('--') ? `${o.flag}=${v}` : o.flag, ...(o.flag.startsWith('--') ? [] : [v])); }
    const rest = args.map(String).filter((a) => a !== ''), risk = risks(words, options); if (risk.length && !sure) throw Object.assign(new Error('That needs a yes first.'), { needs: 'sure', risk });
    const all = [...words, ...flags, ...(rest.some((a) => a.startsWith('-')) ? ['--'] : []), ...rest], r = { id: `c-${randomBytes(5).toString('hex')}`, tool: id, line: [id, ...all].map((a) => (/^[\w./:=@,+-]+$/.test(a) ? a : `"${a.replaceAll('"', '\\"')}"`)).join(' '), folder: place, state: 'running', at: now(), output: '' };
    const tree = start(l.program, all, { cwd: place, env: { ...env, NO_COLOR: '1', TERM: 'dumb', OPENCODE_DISABLE_AUTOUPDATE: '1' } }); r.tree = tree; runs.set(r.id, r);
    let late; const add = (d) => { r.output = (r.output + bare(d)).slice(-400_000); r.link = /https:\/\/[^\s"'<>]+/.exec(r.output)?.[0]; late ??= setTimeout(() => { late = undefined; tell(r); }, 120); };
    tree.child.stdout.on('data', add); tree.child.stderr.on('data', add); if (input !== undefined) tree.child.stdin.write(`${input}\n`); tree.child.stdin.end();
    const over = (state, code) => { if (r.state !== 'running') return; r.state = state; r.code = code; r.took = now() - r.at; tell(r); void tree.end(); for (const old of [...runs.values()].filter((x) => x.state !== 'running').slice(0, -30)) runs.delete(old.id); };
    tree.child.once('error', () => over('failed')); tree.child.once('close', (code) => over(code ? 'failed' : 'done', code)); return shown(r);
  }
  return {
    list, run, runs: () => ({ list: [...runs.values()].reverse().map((r) => shown(r)) }), read: ({ run: k }) => { const r = runs.get(k); if (!r) throw new Error('That run is not known any more.'); return shown(r, true); },
    stop: async ({ run: k }) => { const r = runs.get(k); if (r?.state === 'running') { r.state = 'stopped'; r.took = now() - r.at; await r.tree.end(); tell(r); } return {}; },
    on: (f) => { listeners.add(f); return () => listeners.delete(f); }, busy: () => [...runs.values()].some((r) => r.state === 'running'), close: () => Promise.all([...runs.values()].filter((r) => r.state === 'running').map((r) => r.tree.end())),
  };
}
