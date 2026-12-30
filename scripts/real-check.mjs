// Run by the "Real use check" workflow, on Windows, with no account: node scripts/real-check.mjs search|chat
// It uses the app's own code against the real Hugging Face and the real llama.cpp.
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHub } from '../desktop/src/hf/hub.mjs';
import { findModels } from '../ui/src/hub/find.ts';

const part = process.argv[2], dir = await mkdtemp(join(tmpdir(), 'real-')), heard = [];
process.env.MHF_DATA = dir;
// Shared runners use up GitHub's hourly limit for people without a name, so the runner's own is used for GitHub alone.
const plain = globalThis.fetch;
globalThis.fetch = (u, o = {}) => plain(u, String(u).startsWith('https://api.github.com/') && process.env.GITHUB_TOKEN ? { ...o, headers: { ...o.headers, authorization: `Bearer ${process.env.GITHUB_TOKEN}` } } : o);
const hub = await createHub({ dir: join(dir, 'app'), home: dir, env: { HF_HOME: join(dir, 'hf') }, emit: (n, v) => heard.push([n, v]) });
let bad = 0; const check = (ok, what) => { console.log(`${ok ? 'ok ' : 'NOT OK '} ${what}`); if (!ok) bad++; };
const get = async (op, v) => { const clean = Object.fromEntries(Object.entries(v ?? {}).filter(([, x]) => x !== undefined && x !== '')); const r = await hub.call(op, clean); if (!r.ok) throw new Error(`${op}: ${r.error}`); return r.data; };
const GB = (n) => `${(n / 1e9).toFixed(2)} GB`;

if (part === 'search') {
  // What was typed, and what has to be among the first three.
  const WANT = [['qwen3 8b', 'Qwen/Qwen3-8B'], ['llama 3.1 8b', 'meta-llama/Llama-3.1-8B-Instruct'], ['https://huggingface.co/Qwen/Qwen3-8B', 'Qwen/Qwen3-8B'], ['ollama run hf.co/Qwen/Qwen3-8B-GGUF:Q4_K_M', 'Qwen/Qwen3-8B-GGUF'], ['quen 3 8b', 'Qwen/Qwen3-8B'], ['qwen3 8b gguf', 'Qwen/Qwen3-8B-GGUF'], ['gpt oss', 'openai/gpt-oss-20b'], ['gemma 3 4b it', 'google/gemma-3-4b-it'], ['whisper large', 'openai/whisper-large-v3'], ['deepsek r1', 'deepseek-ai/DeepSeek-R1'], ['stable diffusion xl', 'stabilityai/stable-diffusion-xl-base-1.0'], ['mistral 7b instruct', 'mistralai/Mistral-7B-Instruct-v0.3'], ['Qwne3.5-9B', 'Qwen/Qwen3.5-9B'], ['https://huggingface.co/gpt2', 'openai-community/gpt2'], ['huggingface.co/Qwen/Qwen3-0.6B', 'Qwen/Qwen3-0.6B']];
  for (const [text, want] of WANT) { const at = Date.now(), r = await findModels(text, { limit: 36 }, get), top = r.items.slice(0, 5).map((m) => m.id); check(top.slice(0, 3).includes(want), `${text} (${Date.now() - at} ms): ${top.join(' | ')}`); }
  for (const text of ['small chat model', 'best model for translation', 'text to speech', 'draw', 'qwen under4b']) { const r = await findModels(text, { limit: 36 }, get); check(r.items.length >= 10 && r.items.slice(0, 5).every((m) => (m.downloads ?? 0) > 100), `${text}: ${r.items.slice(0, 5).map((m) => `${m.id} (${m.downloads}, ${((m.safetensors?.total ?? m.gguf?.total ?? 0) / 1e9).toFixed(1)}B)`).join(' | ')}`); }
  const some = (await findModels('qwen3', { limit: 20 }, get)).items; check(some.filter((m) => m.safetensors?.total || m.gguf?.total).length > 12, `${some.filter((m) => m.safetensors?.total || m.gguf?.total).length} of ${some.length} say how large they are`);
  // The price list that the AI plan reckons with, read the way the app does it, without an account.
  { const { createPlan } = await import('../desktop/src/local/plan.mjs'), plan = createPlan({ prices: async () => { const r = await hub.call('router.models'); if (!r.ok) throw new Error(r.error); return { list: Array.isArray(r.data) ? r.data : r.data?.data, source: 'router' }; } });
    const l = (await plan.priceList()).list; check(l.length >= 20 && l.every((x) => x.in >= 0 && x.in + x.out < 2000), `${l.length} models have a published price`);
    for (const name of ['Qwen/Qwen3-8B', 'bartowski/Llama-3.1-8B-Instruct-GGUF', 'qwen3:8b', 'gemma3:4b', 'Qwen3.5-9B-Q4_K_M.gguf']) { const t = await plan.enter({ kind: 'chat', name }); await t.done({ in: 1e6, out: 1e6 }); const u = (await plan.now()).list[0]; console.log(`   ${name}: ${u.price ? `$${u.usd.toFixed(3)} for a million in and out, as ${u.price.model} at ${u.price.provider}` : 'no price'}`); } await plan.stop(); }
  // The two groups, for a few kinds of computers.
  const { gather, sorted } = await import('../desktop/src/hf/fits.mjs'), all = new Map(), v = { filter: ['gguf'], sort: 'downloads', limit: 100, expand: ['gguf', 'downloads', 'likes', 'pipeline_tag', 'tags', 'gated', 'lastModified'] };
  let r = await hub.call('models.list', v); for (let i = 0; i < 6 && r.ok; i++) { for (const m of r.data) all.set(m.id, m); if (!r.next) break; r = await hub.page(r.next); }
  const models = gather([...all.values()]), { variants } = await import('../desktop/src/hf/variants.mjs'); let off = 0;
  for (const m of models.slice(0, 60)) { const t = await hub.call('repo.tree', { repo_type: 'model', repo_id: m.id, recursive: true }); if (t.ok) { m.versions = variants(t.data.filter((f) => f.type === 'file')).filter((v) => v.kind === 'gguf'); if (!m.versions.length) off++; } }
  check(off < 10, `the real files of ${60 - off} of 60 were read`); check(models.length > 100, `${models.length} chat models among the ${all.size} most used packed ones`);
  // What one press fetches is the model itself, not a small file beside it.
  { const { pick } = await import('../desktop/src/hf/variants.mjs'), odd = models.filter((m) => m.versions?.length).map((m) => ({ m, v: pick(m.versions) })).filter(({ m, v }) => v && (v.size * 8) / m.total < 1); check(odd.length <= 1, `one press fetches the model itself${odd.map(({ m, v }) => `\n    not for ${m.id}: ${v.first} ${GB(v.size)} of ${GB(m.total)} parameters`).join('')}`); }
  // Whether a model is made of experts is told by its settings. What the app reads from names has to agree.
  const { experts, share } = await import('../desktop/src/hf/fits.mjs'); const bases = new Map(); for (const m of models) if (m.base && m.total > 1.2e10 && !bases.has(m.base)) bases.set(m.base, m); let same = 0; const differ = [];
  for (const [base, m] of [...bases].slice(0, 90)) { const res = await fetch(`https://huggingface.co/${base}/raw/main/config.json`).catch(() => undefined); if (!res?.ok) continue; const c = await res.json().catch(() => undefined); if (!c) continue; const t = c.text_config ?? c.llm_config ?? c, n = t.num_experts ?? t.num_local_experts ?? t.n_routed_experts ?? t.moe_num_experts ?? 0, name = share(m.id, m.total, m.kind, m.base), w = name < 1 ? name : (m.works = experts(c)); if ((n > 1) === (w < 1)) same++; else differ.push(`${m.id} ${JSON.stringify(Object.fromEntries(Object.entries(t).filter(([k]) => /expert|moe/i.test(k))))} [${m.kind}] from ${base}: ${n} experts, the app says ${w}`); }
  check(same > 20 && differ.length <= 3, `experts told right for ${same} models${differ.map((d) => `\n    not for ${d}`).join('')}`);
  for (const [name, pc] of [['16 GB, no card', { memory: 17e9, cards: [], disk: 2e11 }], ['32 GB, card of 8 GB', { memory: 34e9, cards: [{ memory: 8.6e9 }], disk: 5e11 }], ['80 GB, card of 8 GB', { memory: 80e9, free: 38e9, cards: [{ memory: 8.59e9, free: 7e9 }], disk: 3.4e11 }], ['64 GB, card of 24 GB', { memory: 68e9, cards: [{ memory: 25.7e9 }], disk: 9e11 }]]) { const s = sorted(models, pc), t = (l) => l.slice(0, 14).map((m) => `${m.name} ${m.quant} ${GB(m.size)} ${m.why}`).join(' | '); if (/80 GB/.test(name)) for (const m of [...s.well, ...s.push].filter((x) => x.why !== 'card').slice(0, 120)) console.log(`    ${m.group} ${m.why.padEnd(9)} ${m.id} [${m.kind}] ${GB(m.total)} ${m.quant} ${GB(m.size)} ${m.words?.toFixed(1)} words a second`); check(s.well.length > 10 && s.push.length > 3, `${name}: ${s.well.length} well, ${s.push.length} push, ${s.no.length} too large\n    well: ${t(s.well)}\n    push: ${t(s.push)}`); }
  { const m = await get('repo.info', { repo_type: 'model', repo_id: 'gpt2' }); check(m.id === 'openai-community/gpt2', `an old address without an owner leads to ${m.id}`); }
} else if (part === 'resets') {
  // One read of each address of the Codex reset meter's source, the way the app does it.
  const { createResets, readEvents, kindOf } = await import('../desktop/src/local/resets.mjs'), raw = {}, r = createResets({ file: join(dir, 'r.json'), fetcher: async (u, o) => { const x = await fetch(u, o), t = await x.text(); console.log(`     ${u}: ${x.status}, ${t.length} characters, ${x.headers.get('cache-control')}`); try { raw[u.split('/').pop()] = JSON.parse(t); } catch { console.log('     it is not JSON'); } return new Response(t, { status: x.status, headers: { 'cache-control': x.headers.get('cache-control') ?? '' } }); } }), x = await r.now();
  check(!x.away, `the source answers ${x.away}`); check(!!x.last, `the last reset: ${x.last && new Date(x.last).toISOString()}`); check(!!x.chance, `the estimate: ${JSON.stringify(x.chance)}`); check(x.events.length > 5, `${x.events.length} events are kept`);
  const all = raw.timeline?.events ?? [], tally = (f) => JSON.stringify(all.reduce((o, e) => { const k = String(f(e)); o[k] = (o[k] ?? 0) + 1; return o; }, {})); console.log(`     kinds: ${tally(kindOf)}\n     group: ${tally((e) => e.group)}\n     type: ${tally((e) => e.type)}\n     state: ${tally((e) => e.announcement_state)}\n     banked: ${tally((e) => e.banked_grant)}\n     largest group of kept: ${readEvents(raw.timeline, Date.now()).map((e) => e.kind).join(' ')}`);
} else if (part === 'nvidia') {
  // The build for NVIDIA cards and NVIDIA's own files, fetched for real. This computer has no such card, so the program
  // has to start and see none, and the app has to step back to the build for every card.
  const { createLlama, planFiles } = await import('../desktop/src/local/llama.mjs'), { fetchProgram, findIn } = await import('../desktop/src/local/published.mjs'), { execFileSync } = await import('node:child_process');
  for (const platform of ['win32', 'linux']) for (const cuda of [12, 13]) { const l = await planFiles('nvidia', { platform, arch: 'x64', cuda }).catch((e) => e); check(Array.isArray(l) && l.length === 2, `${platform}, CUDA ${cuda}: ${Array.isArray(l) ? l.map((f) => `${f.name} ${GB(f.size)}`).join(' + ') : l.message}`); }
  const find = (root) => findIn(join(root, 'now'), 'llama-server.exe'), own = await fetchProgram(join(dir, 'cuda'), await planFiles('nvidia', { cuda: 13 }), { who: 'llama.cpp', licence: '', source: '', find });
  const said = (...w) => { try { return execFileSync(own.command, w, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `ended with ${e.status}: ${e.stdout}${e.stderr}`; } };
  check(!said('--version').startsWith('ended'), 'the build for NVIDIA cards starts with the files beside it'); console.log(said('--list-devices'));
  const { readdir } = await import('node:fs/promises'); console.log((await readdir(join(dir, 'cuda', 'now'), { recursive: true })).filter((f) => /cu(da|blas|rt)/i.test(f)).join(', '));
  const l = createLlama({ root: () => join(dir, 'step'), graphics: async () => [{ name: 'A card that is not here', driver: '621.47', nvidia: 8.6 }] }), ask = async (op, more) => { const r = await l.run({ op: `llama-${op}`, ...more }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
  check((await ask('state')).kinds[0] === 'nvidia', 'it is offered first for such a card'); await ask('get', { kind: 'nvidia' }); let s; do { await new Promise((r) => setTimeout(r, 1000)); s = await ask('state'); } while (s.job?.state === 'running');
  check(s.job.state === 'done' && s.kind === 'card' && s.kinds[0] === 'card', `without the card the app steps back to the other build: ${s.job.state} ${s.job.error ?? ''} ${s.kind}`);
} else {
  const { createReady } = await import('../desktop/src/local/ready.mjs'), { llama } = await import('../desktop/src/local/llama.mjs'), { runOllama } = await import('../desktop/src/local/ollama.mjs');
  const { readFile } = await import('node:fs/promises');
  const ready = createReady({ ollama: runOllama, llama, hub: () => hub }), run = async (op, more = {}) => { const r = await ready.run({ op, ...more }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
  console.log('computer', JSON.stringify(await run('here-computer')));
  { const c = await run('here-computer'); check(c.disk > 1e9 && typeof c.slow === 'boolean', `the disk for downloads: ${GB(c.disk)} free, ${c.slow ? 'slow' : 'not slow'}`); }
  // Every model the app suggests has to be there, in the size it says.
  const list = [...(await readFile(new URL('../ui/src/hub/chat/who.ts', import.meta.url), 'utf8')).matchAll(/repo: '([^']+)', name: '[^']+', size: ([\d.e]+)/g)];
  for (const [, repo, size] of list) { const f = await run('here-find', { repo }).catch((e) => ({ error: e.message })); check(!f.error, `${repo}: ${f.error ?? `${f.file}, ${GB(f.size)}, ${f.of} versions; the app says ${GB(Number(size))}`}`); }
  const other = await run('here-find', { repo: 'Qwen/Qwen3-4B' }).catch((e) => ({ error: e.message })); check(!other.error, `Qwen/Qwen3-4B, published for other programs: ${JSON.stringify(other)}`);
  const go = async (what, during) => { let j = await run('here-go', { what }), last = ''; const at = Date.now(); while (j.state === 'running') { await new Promise((r) => setTimeout(r, 300)); j = (await run('here-state')).find((x) => x.key === j.key); if (j.step !== last) { last = j.step; console.log(`  ${((Date.now() - at) / 1000).toFixed(1)} s: ${last}`); } await during?.(j); } return j; };
  let paused = 0;
  const j = await go({ kind: 'repo', repo: 'Qwen/Qwen3-0.6B-GGUF' }, async (x) => {
    if (x.step !== 'model' || paused || !(x.done > 2e7)) return; paused = 1;
    await hub.downloads.pause(x.download); await new Promise((r) => setTimeout(r, 1500)); const d = (await hub.downloads.list())[0]; check(d.state === 'paused' && d.done > 1e7, `paused with ${GB(d.done)} of ${GB(d.total)} kept`); await hub.downloads.resume(x.download);
  });
  check(j.state === 'done', `the model is ready: ${j.error || j.answer.url}`); if (j.log) console.log(j.log);
  const say = async (text) => {
    const from = heard.length, r = hub.streams.chat({ server: j.answer.url, model: j.answer.model, messages: [{ role: 'user', content: text }], params: { max_tokens: 400 } }); if (!r.ok) return r;
    for (let i = 0; i < 1200; i++) { const e = heard.slice(from).find(([n, v]) => n === 'stream' && v.id === r.id && v.type === 'end'); if (e) return e[1]; await new Promise((k) => setTimeout(k, 100)); } return { error: 'no answer in two minutes' };
  };
  if (j.state === 'done') {
    const e = await say('What is the capital of France? Answer in one short sentence.'); check(e.ok && /paris/i.test(e.message.content), `it says: ${JSON.stringify(e.message?.content ?? e.error)} in ${e.ms} ms`);
    const l = await run('here-list'); check(l.some((x) => x.repo === 'Qwen/Qwen3-0.6B-GGUF' && x.running), `on this computer: ${JSON.stringify(l.map((x) => [x.name, x.from, x.running]))}`);
    const have = await run('here-find', { repo: 'Qwen/Qwen3-0.6B' }); check(have.here === true && have.repo === 'Qwen/Qwen3-0.6B-GGUF', `the model it was made from leads to the file that is here: ${JSON.stringify(have)}`);
    llama().stopAll(); await new Promise((r) => setTimeout(r, 1500)); const again = await go(j.answer.what); check(again.state === 'done', `started again after a stop: ${again.error || again.answer.url}`);
  }
  llama().stopAll();
}
await writeFile(join(dir, 'end'), ''); hub.close(); console.log(bad ? `${bad} NOT OK` : 'all ok'); process.exit(bad ? 1 : 0);
