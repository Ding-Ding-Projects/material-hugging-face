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
  await step('it stops', async () => { await ask('ollama-stop'); await wait(async () => !(await ask('ollama-status')).running, 15_000); });
  await step('it starts again', async () => { await ask('ollama-start'); must((await ask('ollama-status')).running, 'it does not run'); });
  await step('it is removed', async () => { await ask('ollama-remove'); const s = await ask('ollama-status'); must(!s.own && !s.running, 'it is still there'); });
}

const what = process.argv[2];
if (what === 'disks') await disks(); else await ollama();
await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
process.exit(bad ? 1 : 0);
