// The list of everything Codex and OpenCode can do and can be set to, as their makers give it: settings,
// commands with their options, slash commands and keys. The app carries it for when the network is away.
//   node scripts/coding-known.mjs            writes desktop/src/coding/known/ for the newest versions
//   node scripts/coding-known.mjs --check    says what is new or gone since then, and ends with 1 if so
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgents } from '../desktop/src/coding/get.mjs';
import { openServer } from '../desktop/src/coding/opencode.mjs';
import { readAll } from '../desktop/src/coding/commands.mjs';
import { shorten } from '../desktop/src/coding/schema.mjs';
import { closeTrees } from '../desktop/src/coding/tree.mjs';

const out = new URL('../desktop/src/coding/known/', import.meta.url), check = process.argv.includes('--check'), base = mkdtempSync(join(tmpdir(), 'known-'));
const env = { ...process.env, HOME: base, USERPROFILE: base, CODEX_HOME: join(base, 'codex'), XDG_CONFIG_HOME: join(base, 'config'), XDG_DATA_HOME: join(base, 'data'), XDG_STATE_HOME: join(base, 'state'), XDG_CACHE_HOME: join(base, 'cache') }; mkdirSync(env.CODEX_HOME);
const agents = createAgents({ root: process.env.AGENTS_ROOT ?? join(base, 'programs'), env });
const get = async (repo, tag, path) => { const r = await fetch(`https://raw.githubusercontent.com/${repo}/${tag}/${path}`); if (!r.ok) throw new Error(`${path} ${r.status}`); return r.text(); };
const program = async (id) => { const v = await agents.latest(id).catch(() => undefined); if (v) await agents.install(id, { version: v, tell: () => {} }).catch((e) => console.log(e.message)); const l = await agents.look(id); return { v: l.running, program: l.program }; };
const lines = (text, re) => [...text.matchAll(re)];

async function codex() {
  const { v, program: p } = await program('codex'), tag = `rust-v${v}`;
  const slash = await get('openai/codex', tag, 'codex-rs/tui/src/slash_command.rs'), about = slash.slice(slash.indexOf('fn description')), names = {};
  // The names as typed: kebab case unless the maker wrote another one above it.
  const list = slash.slice(slash.indexOf('pub enum SlashCommand')); for (const m of lines(list.slice(0, list.indexOf('\n}')), /((?:\s*#\[[^\]]*\]\s*)*)\n?\s*([A-Z]\w+),/g)) names[m[2]] = /(?:to_string|serialize) = "([^"]+)"/.exec(m[1])?.[1] ?? m[2].replace(/(?!^)[A-Z]/g, (c) => `-${c}`).toLowerCase();
  const said = {}; for (const m of lines(about.slice(0, about.indexOf('\n    }')), /((?:SlashCommand::\w+\s*\|?\s*)+)=>\s*\{?\s*"((?:[^"\\]|\\.)*)"/g)) for (const k of lines(m[1], /::(\w+)/g)) said[k[1]] = m[2];
  return { version: v, settings: shorten(JSON.parse(await get('openai/codex', tag, 'codex-rs/core/config.schema.json'))), commands: await readAll(p, 'codex', { env }), slash: Object.entries(names).filter(([k]) => said[k] && !/DO NOT USE/.test(said[k])).map(([k, n]) => [n, said[k]]) };
}
/** The slash commands are written beside what they do, each with its title. */
async function slashes(tag) {
  const all = new Map([['init', 'create or bring up to date an AGENTS.md file'], ['review', 'review changes']]);
  for (const f of ['app.tsx', 'routes/session/index.tsx', 'component/prompt/index.tsx']) { const t = await get('anomalyco/opencode', tag, `packages/tui/src/${f}`); for (const m of [...lines(t, /slashName: "([\w-]+)"/g), ...lines(t, /slash: \{\s*name: "([\w-]+)"/g)]) { const title = /.*title: (?:[^"\n]*\? )?"([^"]+)"/s.exec(t.slice(Math.max(0, m.index - 700), m.index))?.[1]; if (m[1] !== 'slash') all.set(m[1], title ?? ''); } }
  return [...all];
}
async function opencode() {
  const { v, program: p } = await program('opencode'), tag = `v${v}`, s = await openServer({ program: p, cwd: base, env, args: ['--pure'] }), doc = await s.call('GET', '/doc'); await s.end();
  const keys = Object.fromEntries(lines(await get('anomalyco/opencode', tag, 'packages/tui/src/config/keybind.ts'), /^ {2}(\w+): keybind\((?:"([^"]*)"|\[?([^)]*?)\]?|LeaderDefault),\s*\n?\s*"([^"]*)",?\s*\)/gm).map((m) => [m[1], { t: 's', d: m[4], ...(m[2] ? { v: m[2] } : {}) }])); keys.leader = { t: 's', d: 'Leader key for keybind combinations', v: 'ctrl+x' };
  const look = { t: 'g', f: { theme: { t: 's', d: 'Name of a theme' }, keybinds: { t: 'g', d: 'Keys', f: keys }, plugin: { t: 'l', i: { t: 'a' } }, plugin_enabled: { t: 'm', x: { t: 'b' } }, leader_timeout: { t: 'i', lo: 1, v: 2000, d: 'Leader key timeout in milliseconds' }, attention: { t: 'g', d: 'Attention notification and sound settings', f: { enabled: { t: 'b', v: false }, notifications: { t: 'b', v: true }, sound: { t: 'b', v: true }, volume: { t: 'n', lo: 0, hi: 1, v: 0.4 }, sound_pack: { t: 's' }, sounds: { t: 'g', f: Object.fromEntries(['default', 'question', 'permission', 'error', 'done', 'subagent_done'].map((k) => [k, { t: 's' }])) } } }, prompt: { t: 'g', d: 'Prompt size settings', f: { max_height: { t: 'i', lo: 1 }, max_width: { t: 'o', o: [{ t: 'i', lo: 1 }, { t: 'c', c: [['auto']] }] } } }, scroll_speed: { t: 'n', lo: 0.001, d: 'TUI scroll speed' }, scroll_acceleration: { t: 'g', f: { enabled: { t: 'b', d: 'Enable scroll acceleration' } } }, diff_style: { t: 'c', c: [['auto'], ['stacked']], d: 'auto adapts to terminal width, stacked always shows single column' }, cursor: { t: 'g', d: 'Terminal cursor settings', f: { style: { t: 'c', c: [['block'], ['underline'], ['line'], ['default']] }, blinking: { t: 'b' } } }, mouse: { t: 'b', v: true, d: 'Enable or disable mouse capture' } }, x: { t: 'a' } };
  const seen = (await get('anomalyco/opencode', tag, 'packages/tui/src/config/index.tsx')).split('export const Info =')[1].split('})\n')[0]; for (const [, k] of lines(seen, /^ {2}(\w+):/gm)) if (!look.f[k]) { console.log(`The look of OpenCode has a new setting: ${k}`); look.f[k] = { t: 'a' }; }
  return { version: v, settings: shorten(doc, '#/components/schemas/Config'), look: { root: look, defs: {} }, commands: await readAll(p, 'opencode', { env }), slash: await slashes(tag) };
}
const flat = (o) => { const l = new Set(), node = (n, at, deep, defs) => { if (!n || deep > 9) return; if (n.t === 'r') return void (at.includes(`(${n.n})`) || node(defs[n.n], `${at}(${n.n})`, deep, defs)); l.add(at.replace(/\([^)]*\)/g, '')); for (const [k, v] of Object.entries(n.f ?? {})) node(v, `${at}.${k}`, deep + 1, defs); if (n.x) node(n.x, `${at}.*`, deep + 1, defs); for (const x of n.o ?? []) node(x, at, deep + 1, defs); if (n.i) node(n.i, at, deep + 1, defs); }; for (const k of ['settings', 'look']) if (o[k]) node(o[k].root, k, 0, o[k].defs); const c = (x, at) => { l.add(at); for (const p of x.options ?? []) l.add(`${at} ${p.flags[0]}`); for (const s of x.commands ?? []) c(s, `${at} ${s.name}`); }; c(o.commands, 'command'); for (const [n] of o.slash) l.add(`/${n}`); return l; };
let news = 0;
for (const [id, make] of [['codex', codex], ['opencode', opencode]]) {
  const o = await make(), file = new URL(`${id}.json`, out), now = flat(o);
  if (check) { const was = JSON.parse(readFileSync(file, 'utf8')), had = flat(was), more = [...now].filter((x) => !had.has(x)), gone = [...had].filter((x) => !now.has(x)); console.log(`${id}: the list is for ${was.version}, the newest is ${o.version}. ${more.length} new, ${gone.length} gone.`); for (const x of more) console.log(`  new   ${x}`); for (const x of gone) console.log(`  gone  ${x}`); news += more.length + gone.length; } else { mkdirSync(out, { recursive: true }); writeFileSync(file, `${JSON.stringify(o)}\n`); console.log(`${id} ${o.version}: ${now.size} things, ${JSON.stringify(o).length} characters`); }
}
closeTrees(); process.exit(check && news ? 1 : 0);
