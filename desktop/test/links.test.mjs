import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLinks, named } from '../src/local/links.mjs';
import { createOtherApps, places } from '../src/local/other-apps.mjs';
import { createAppSetup } from '../src/local/app-setup.mjs';

const model = () => new Promise((ok) => { const s = createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; const o = JSON.parse(b); s.asked.push([req.url, o.model, req.headers.authorization]); if (/broken/.test(o.model)) { res.writeHead(503); return res.end('{"error":{"message":"No one serves it"}}'); } res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end(req.url.endsWith('messages') ? 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"ready"}}\n\ndata: {"type":"message_stop"}\n\n' : 'data: {"type":"response.output_text.delta","delta":"ready"}\n\ndata: {"type":"response.completed","response":{}}\n\n'); }); s.asked = []; s.listen(0, '127.0.0.1', () => ok(s)); });
const world = async (t, o = {}) => {
  const up = await model(), base = `http://127.0.0.1:${up.address().port}`, home = await mkdtemp(join(tmpdir(), 'mhf-links-')), dir = join(home, 'mine'), did = [];
  const where = places({ platform: 'linux', env: {}, home }), box = { here: false, open: false, token: 'hf_tok', o: { running: false, installed: false, mine: true, models: [], can: ['completion', 'tools'], context: 0, pull: null }, ...o };
  const setup = { look: async () => ({ here: box.here, open: box.open, can: true, version: '1' }), install: async (id, { tell }) => { did.push(`install ${id}`); tell({ step: 'Downloading', done: 5, total: 10 }); box.here = true; }, open: async (id, again) => { did.push(`open ${id} ${again}`); } };
  const ollama = async ({ op, ...a }) => {
    const x = box.o, ok = (v = {}) => ({ ok: true, output: JSON.stringify(v) }); if (!['ollama-status', 'ollama-downloads', 'ollama-settings', 'ollama-show'].includes(op)) did.push([op, a.name].filter(Boolean).join(' '));
    if (op === 'ollama-status') return ok({ running: x.running, installed: x.installed, mine: x.mine, models: x.models.map((name) => ({ name })), job: x.got ? { state: 'done' } : undefined });
    if (op === 'ollama-get') Object.assign(x, { got: true, installed: true }); if (op === 'ollama-start') x.running = true; if (op === 'ollama-pull') { x.pull = a.name; x.models.push(a.name); }
    if (op === 'ollama-downloads') return ok(x.pull ? [{ name: x.pull, state: 'done', done: 1, total: 1 }] : []); if (op === 'ollama-show') return ok({ can: x.can }); if (op === 'ollama-settings') return ok({ context: x.context }); if (op === 'ollama-settings-save') x.context = a.settings.context;
    return ok();
  };
  const make = () => createLinks({ dir: () => dir, hub: () => ({ base, token: box.token, headers: {} }), ollama, keyFor: () => undefined, setup, apps: createOtherApps({ dir, where, isManaged: async () => false }), port: 48_000 + Math.floor(Math.random() * 9000) });
  const l = make(), ask = async (op, a = {}) => { const r = await l.run({ op, ...a }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
  const end = async (app) => { for (;;) { const j = (await ask('link-state')).apps.find((x) => x.id === app).job; if (j.state !== 'running') return j; await new Promise((r) => setTimeout(r, 20)); } };
  t.after(async () => { await l.stop(); up.closeAllConnections(); up.close(); });
  return { up, base, home, where, box, did, l, ask, end, make };
};

test('one press installs the app, asks the model, writes the settings and opens it', async (t) => {
  const w = await world(t); await mkdir(join(w.home, '.codex')); await writeFile(w.where.codex, 'model = "gpt-x"\n');
  await w.ask('link-go', { app: 'codex', models: [{ source: 'hub', model: 'tiny/chat-7b' }] }); await assert.rejects(w.ask('link-go', { app: 'codex', models: [{ source: 'hub', model: 'a/b' }] }), /being connected already/);
  const j = await w.end('codex'); assert.equal(j.error, ''); assert.deepEqual([j.state, j.said, j.steps.map((s) => s.state)], ['done', 'ready', ['done', 'done', 'done', 'done']]);
  assert.deepEqual(w.did, ['install codex', 'open codex false']); assert.deepEqual(w.up.asked, [['/v1/responses', 'tiny/chat-7b', 'Bearer hf_tok']]);
  const toml = await readFile(w.where.codex, 'utf8'); assert.ok(toml.includes('model = "tiny/chat-7b"') && !toml.includes('hf_tok'));
  assert.equal((await w.ask('link-try', { app: 'codex' })).said, 'ready');
  const s = (await w.ask('link-state')).apps.find((x) => x.id === 'codex'); assert.equal(s.connected.models[0].model, 'tiny/chat-7b'); assert.ok(!JSON.stringify(s).includes('hf_tok'));
  // The next start of the app brings it back at the same address.
  const address = /base_url = "(.*)\/v1"/.exec(toml)[1]; await w.l.stop(); const again = w.make(); t.after(() => again.stop()); await again.resume();
  assert.equal(JSON.parse((await again.run({ op: 'link-state' })).output).address, address); await again.stop();
  await w.ask('link-undo', { app: 'codex' }); assert.equal(await readFile(w.where.codex, 'utf8'), 'model = "gpt-x"\n'); assert.equal(w.l.connected(), false);
});

test('a model for this computer brings its program and room to read along', async (t) => {
  const w = await world(t, { here: true, open: true }); const url = w.base;
  // Ollama's own address cannot be moved, so the model is asked through a server in its place.
  w.box.o.models = []; await w.ask('link-go', { app: 'claude', models: [{ source: 'ollama', model: 'qwen3:8b' }, { source: 'server', model: 'x', url }], context: 65_536 });
  const j = await w.end('claude'); assert.equal(j.steps[2].state, 'done'); assert.deepEqual(w.did.slice(0, 5), ['ollama-get', 'ollama-start', 'ollama-settings-save', 'ollama-restart', 'ollama-pull qwen3:8b']);
  assert.equal(j.state, 'failed'); assert.match(j.error, /11434 does not answer/); assert.deepEqual(j.steps.map((s) => s.state), ['done', 'done', 'done', 'failed', 'waiting', 'waiting']); await assert.rejects(readFile(join(w.where.third, 'configLibrary', '_meta.json')));
  w.box.o.can = ['completion']; await w.ask('link-go', { app: 'claude', models: [{ source: 'ollama', model: 'qwen3:8b' }] }); assert.match((await w.end('claude')).error, /cannot use tools/);
});

test('a model that does not answer changes nothing, and without an account none is asked', async (t) => {
  const w = await world(t, { here: true }); await w.ask('link-go', { app: 'claude', models: [{ source: 'hub', model: 'a/broken', label: 'Broken' }] });
  assert.equal((await w.end('claude')).error, 'Broken did not answer. No one serves it'); assert.equal(w.l.connected(), false); await assert.rejects(readFile(join(w.where.third, 'configLibrary', '_meta.json')));
  w.box.token = null; await assert.rejects(w.ask('link-go', { app: 'claude', models: [{ source: 'hub', model: 'a/b' }] }), /account first/);
});

test('models get names the other app takes', () => {
  assert.deepEqual(named('claude', [{ source: 'hub', model: 'a/b' }, { source: 'ollama', model: 'q:1' }]).map((m) => [m.id, m.tier, m.label]), [['claude-sonnet-5', 'sonnet', 'a/b'], ['claude-opus-4-8', 'opus', 'q:1']]);
  for (const bad of [[], [{ source: 'hub', model: 'no' }], [{ source: 'server', model: 'x', url: 'http://10.0.0.1:80' }], [{ source: 'hub', model: 'a/b' }, { source: 'hub', model: 'a/b' }], Array.from({ length: 4 }, (_x, i) => ({ source: 'hub', model: `a/${i}` }))]) assert.throws(() => named('claude', bad));
});

test('an app that its maker did not sign is not installed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mhf-setup-')), said = []; let signer = 'Valid|CN=Somebody, O=Somebody', first = true, here = false;
  const s = createAppSetup({ dir, platform: 'win32', arch: 'x64', fetcher: async (u) => (u.includes('redirect') ? new Response(null, { status: 302, headers: { location: 'https://downloads.claude.ai/a.msix' } }) : new Response('abc', { headers: { 'content-length': '3' } })),
    ask: async (c) => { said.push(c); if (c.includes('Authenticode')) return signer; if (c.includes('Start-Process')) { here = true; return ''; } if (c.startsWith('Add-AppxPackage')) { if (first) throw new Error('Deployment failed with HRESULT: 0x80073D28'); return ''; } return JSON.stringify({ here, open: false, version: '1.0' }); } });
  await assert.rejects(s.install('claude'), /not signed by Anthropic/); assert.ok(!said.some((c) => c.includes('Add-Appx')));
  signer = 'Valid|CN="Anthropic, PBC", O="Anthropic, PBC", L=San Francisco'; const steps = []; await s.install('claude', { tell: (t) => steps.push(t.step) });
  assert.ok(steps.includes('Waiting for your yes in the Windows window')); assert.equal((await s.look('claude')).here, true);
});
