// The tools that change a computer, tried for real on a throwaway one: virtual disks on Windows,
// and an Ollama that is fetched, started, given a tiny model, asked something and removed.
import { existsSync } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.CI) { console.log('This changes the computer it runs on, so it only runs in GitHub Actions.'); process.exit(1); }
const root = await mkdtemp(join(tmpdir(), 'mhf-check-'));
let bad = 0;
const step = async (what, f) => { const at = Date.now(); try { const r = await f(); console.log(`ok   ${what}${r === undefined ? '' : ` (${typeof r === 'string' ? r : JSON.stringify(r)})`} ${((Date.now() - at) / 1000).toFixed(1)}s`); return r; } catch (e) { bad++; console.log(`FAIL ${what}: ${e.message}`); return undefined; } };
const must = (x, why) => { if (!x) throw new Error(why); };

async function disks() {
  const { createMachines } = await import('../desktop/src/machines/index.mjs');
  const machines = createMachines({ appData: root, documents: root });
  const ask = async (op, more) => { const r = await machines({ op, ...more }); if (!r.ok) throw new Error(r.error); return r.value; };
  const at = (n) => join(root, n);
  if (process.argv.includes('--look')) {
    // What diskpart itself says to the same words, for finding out why it refuses.
    const { diskpartScript } = await import('../desktop/src/machines/disk-change.mjs');
    const { execFileSync } = await import('node:child_process');
    for (const lines of [[`create vdisk file="${at('look.vhd')}" maximum=1024 type=fixed`], [`create vdisk file="${at('look2.vhdx')}" maximum=1024 type=expandable`]]) {
      const script = diskpartScript(lines).replace(' | Out-Null; $code', '; $code');
      try { console.log(String(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')]))); } catch (e) { console.log('diskpart failed', e.status, String(e.stdout), String(e.stderr)); }
    }
  }
  const made = await step('a growing disk is made', () => ask('disk-create', { folder: root, name: 'grow', gigabytes: 1 }));
  const vhd = made?.path ?? made?.target ?? at('grow.vhd');
  await step('Windows attaches it', async () => { await ask('disk-attach', { path: vhd }); must((await ask('disk-state', { path: vhd })).attached === true, 'it is not attached'); });
  await step('Windows detaches it', async () => { await ask('disk-detach', { path: vhd }); must((await ask('disk-state', { path: vhd })).attached === false, 'it is still attached'); });
  await step('it grows to 2 GB', async () => { await ask('disk-resize', { path: vhd, name: 'bigger', gigabytes: 2 }); return ask('disk-inspect', { path: at('bigger.vhd') }); });
  await step('it becomes a VHDX', () => ask('disk-convert', { path: vhd, name: 'other', format: 'vhdx', fixed: false }));
  await step('it is made as small as it can be', () => ask('disk-compact', { path: vhd, name: 'small' }));
  await step('a fixed disk is made', async () => { const f = await ask('disk-create', { folder: root, name: 'fixed', gigabytes: 1, fixed: true }); const p = f?.path ?? f?.target ?? at('fixed.vhdx'); if (existsSync(p)) must((await stat(p)).size >= 1024 ** 3, 'it does not take its whole size'); return f; });
}

async function ollama() {
  process.env.MHF_DATA = root;
  const { runOllama } = await import('../desktop/src/local/ollama.mjs');
  const ask = async (op, more) => { const r = await runOllama({ op, ...more }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
  const wait = async (f, ms) => { const until = Date.now() + ms; while (Date.now() < until) { const r = await f(); if (r) return r; await new Promise((x) => setTimeout(x, 700)); } throw new Error('it took too long'); };
  await step('what would be fetched is known', () => ask('ollama-get-plan'));
  await step('Ollama is fetched, checked, unpacked and started', async () => { await ask('ollama-get'); const s = await wait(async () => { const x = await ask('ollama-status'); if (x.job?.state === 'failed') throw new Error(x.job.error); return x.job?.state === 'done' && x; }, 15 * 60_000); must(s.running && s.own && s.mine, 'it does not run'); return s.version; });
  const model = 'smollm2:135m';
  await step('sizes are read from the library and from Hugging Face', async () => { const a = await ask('ollama-size', { name: model }), b = await ask('ollama-size', { name: 'hf.co/bartowski/SmolLM2-135M-Instruct-GGUF:Q4_K_M' }); must(a.size > 5e7 && a.size < 1e9 && b.size > 5e7 && b.size < 1e9, JSON.stringify([a, b])); return `${a.size} and ${b.size}`; });
  await step('a tiny model is downloaded', async () => { await ask('ollama-pull', { name: model }); await wait(async () => { const d = (await ask('ollama-downloads')).find((x) => x.name === model); if (d?.state === 'failed') throw new Error(d.error); return d?.state === 'done'; }, 5 * 60_000); return (await ask('ollama-status')).models; });
  await step('it answers', async () => { const { id } = await ask('ollama-chat', { model, messages: [{ role: 'user', content: 'Say hello.' }] }); const a = await wait(async () => { const c = await ask('ollama-chat-poll', { id }); if (c.error) throw new Error(c.error); return c.done && c; }, 3 * 60_000); must(a.text.trim(), 'it said nothing'); return a.text.slice(0, 80); });
  await step('a model of your own is made from it, and answers in its own way', async () => { await ask('ollama-make', { name: 'mine', from: model, system: 'You are a parrot.', settings: { temperature: 0, context: 2048, stop: ['END'] } }); await wait(async () => { const m = await ask('ollama-making'); if (m.state === 'failed') throw new Error(m.error); return m.state === 'done'; }, 120_000); const s = await ask('ollama-show', { name: 'mine' }); must(s.system === 'You are a parrot.' && /num_ctx\s+2048/.test(s.parameters), JSON.stringify(s).slice(0, 400)); });
  await step('a GGUF file of your own is brought in', async () => { const { mkdtempSync, writeFileSync } = await import('node:fs'); const path = join(mkdtempSync(join(tmpdir(), 'gguf-')), 'tiny.gguf'); const r = await fetch('https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf'); must(r.ok, `the file answered ${r.status}`); writeFileSync(path, Buffer.from(await r.arrayBuffer())); await ask('ollama-make', { name: 'stories', file: path }); await wait(async () => { const m = await ask('ollama-making'); if (m.state === 'failed') throw new Error(m.error); return m.state === 'done'; }, 120_000); must((await ask('ollama-status')).models.some((m) => m.name.startsWith('stories')), 'it is not listed'); });
  await step('the server starts again with other settings and says so in its log', async () => { await ask('ollama-settings-save', { settings: { together: 2, awake: 7, context: 4096 } }); await ask('ollama-restart'); const log = (await ask('ollama-log')).join('\n'); must(/OLLAMA_NUM_PARALLEL:2/.test(log) && /OLLAMA_KEEP_ALIVE:7m/.test(log), log.slice(0, 900)); });
  await step('the names in the library are read', async () => { const l = (await ask('ollama-library')).list; const good = l.length > 80 && l.filter((x) => x.sizes.length).length > l.length * 0.6 && l[0].pulls; if (!good) { const page = await (await fetch('https://ollama.com/library')).text(), i = page.indexOf('href="/library/'); console.log(page.slice(i - 100, i + 5000)); } must(l.length > 80 && l.filter((x) => x.about).length > l.length * 0.9 && l.filter((x) => x.sizes.length).length > l.length * 0.6 && l[0].pulls, JSON.stringify(l.slice(0, 3))); console.log(`    ${l.length} names, first ${JSON.stringify(l[0])}`); });
  if (process.platform === 'win32') await step('a coding agent opens in a window in the chosen folder', async () => {
    const { existsSync, mkdtempSync, readFileSync, writeFileSync } = await import('node:fs'); const { createCoders } = await import('../desktop/src/local/ollama-more.mjs');
    const box = mkdtempSync(join(tmpdir(), 'coder a&b ')), work = mkdtempSync(join(tmpdir(), 'work ')), said = join(work, 'said.txt'), program = join(box, 'claude.cmd');
    writeFileSync(program, '@>said.txt echo %CD%^|%*^|%ANTHROPIC_BASE_URL%\r\n@exit\r\n'); writeFileSync(join(work, 'claude.cmd'), '@>said.txt echo wrong\r\n@exit\r\n');
    await createCoders({ url: 'http://127.0.0.1:11434', find: async () => program }).open({ id: 'claude', model, folder: work });
    await wait(async () => existsSync(said) && readFileSync(said, 'utf8').trim(), 20_000); const t = readFileSync(said, 'utf8').trim(); must(t.endsWith(`|--model ${model}|http://127.0.0.1:11434`) && t.toLowerCase().includes('work '), t);
  });
  await step('it stops', async () => { await ask('ollama-stop'); await wait(async () => !(await ask('ollama-status')).running, 15_000); });
  await step('it starts again', async () => { await ask('ollama-start'); must((await ask('ollama-status')).running, 'it does not run'); });
  await step('it is removed', async () => { await ask('ollama-remove'); const s = await ask('ollama-status'); must(!s.own && !s.running, 'it is still there'); });
}

async function llama() {
  process.env.MHF_DATA = root;
  const { createLlama } = await import('../desktop/src/local/llama.mjs');
  const { createWriteStream } = await import('node:fs');
  const { Readable } = await import('node:stream');
  const { pipeline } = await import('node:stream/promises');
  const l = createLlama(), ask = async (op, more) => { const r = await l.run({ op: `llama-${op}`, ...more }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
  const wait = async (f, ms) => { const until = Date.now() + ms; while (Date.now() < until) { const r = await f(); if (r) return r; await new Promise((x) => setTimeout(x, 500)); } throw new Error('it took too long'); };
  for (const kind of (await ask('state')).kinds) await step(`llama.cpp for "${kind}" is fetched, checked and starts`, async () => { await ask('get', { kind }); const s = await wait(async () => { const x = await ask('state'); if (x.job?.state === 'failed') throw new Error(x.job.error); return x.job?.state === 'done' && x; }, 240_000); return s.version; });
  const file = join(root, 'SmolLM2-135M-Instruct-Q4_K_M.gguf');
  await step('a tiny model file is downloaded', async () => { const r = await fetch('https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf'); must(r.ok, `status ${r.status}`); await pipeline(Readable.fromWeb(r.body), createWriteStream(file)); return (await stat(file)).size; });
  await step('it is found', async () => must((await ask('models', { folders: [root] })).length === 1, 'it is not in the list'));
  const r = await step('it starts with every setting', async () => { const x = await ask('start', { path: file, settings: { layers: 0, context: 2048, together: 2, cache: 'q8_0', flash: 'on', threads: '2', batch: '256', port: 18099, open: true } }); await wait(async () => { const y = (await ask('state')).list[0]; if (y.state === 'failed') throw new Error(`${y.error} ${y.log.slice(-1500)}`); return y.state === 'running'; }, 90_000); return x; });
  if (r) {
    await step('without the key it refuses', async () => { const x = await fetch(`${r.url}/v1/chat/completions`, { method: 'POST', body: '{}' }); must(x.status === 401, `status ${x.status}`); });
    await step('it answers a chat', async () => { const x = await fetch(`${r.url}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${r.key}` }, body: JSON.stringify({ messages: [{ role: 'user', content: 'Say hello.' }], max_tokens: 24 }) }); const t = (await x.json()).choices?.[0]?.message?.content; must(t, `status ${x.status}`); return t; });
    await step('it tells how fast it is', async () => `${(await ask('measure', { id: r.id })).answer.toFixed(1)} tokens a second`);
    await step('it stops', async () => { await ask('stop', { id: r.id }); await wait(async () => (await ask('state')).list[0].state === 'stopped', 15_000); });
  }
  await step('it is removed', async () => { await ask('remove'); must(!(await ask('state')).own, 'it is still there'); });
}

const what = process.argv[2];
await ({ disks, ollama, llama })[what]();
await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
process.exit(bad ? 1 : 0);
