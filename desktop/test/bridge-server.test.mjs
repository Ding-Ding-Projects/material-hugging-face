import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { createBridge, guess, plainer } from '../src/local/bridge-server.mjs';

const listen = (f) => new Promise((ok) => { const s = createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; f(req, res, b ? JSON.parse(b) : undefined); }); s.listen(0, '127.0.0.1', () => ok({ s, url: `http://127.0.0.1:${s.address().port}` })); });
const KEY = 'k'.repeat(40);

test('a request goes on to the model with the token, and the other app never sees it', async (t) => {
  const got = [];
  const up = await listen((req, res, b) => {
    got.push({ path: req.url, auth: req.headers.authorization, bill: req.headers['x-hf-bill-to'], b });
    if (b.thinking) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"thinking is not known"}}'); }
    if (b.fail) { res.writeHead(402, { 'content-type': 'application/json' }); return res.end('{"error":"No credits left"}'); }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'set-cookie': 'a=b' }); res.write('event: message_start\n\n'); setTimeout(() => res.end('event: message_stop\n\n'), 20);
  });
  let token = 'hf_secret_for_the_test';
  const link = { app: 'claude', key: KEY, models: [{ id: 'claude-sonnet-5', label: 'Tiny', source: 'hub', model: 'tiny/chat-7b' }, { id: 'claude-opus-4-8', label: 'Here', source: 'here', model: 'qwen3:8b', url: `${up.url}/v1` }] };
  const bridge = createBridge({ links: () => [link], hub: () => ({ base: `${up.url}/router/`, token, headers: { 'x-hf-bill-to': 'team' } }), port: 47_911 });
  t.after(async () => { await bridge.stop(); up.s.close(); });
  await bridge.start();
  const ask = (path, body, headers = { authorization: `Bearer ${KEY}` }) => fetch(`${bridge.address()}${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers });

  assert.equal((await ask('/v1/models', undefined, {})).status, 401);
  assert.equal((await ask('/v1/models', undefined, { 'x-api-key': KEY, origin: 'https://example.com' })).status, 403);
  const strange = await new Promise((ok) => request({ port: bridge.port(), host: '127.0.0.1', path: '/v1/models', headers: { host: 'evil.example', 'x-api-key': KEY } }, (r) => { r.resume(); ok(r.statusCode); }).end());
  assert.equal(strange, 403);
  const list = await (await ask('/v1/models', undefined, { 'x-api-key': KEY })).json();
  assert.deepEqual(list.data.map((m) => [m.id, m.display_name]), [['claude-sonnet-5', 'Tiny'], ['claude-opus-4-8', 'Here']]);

  const r = await ask('/v1/messages', { model: 'claude-sonnet-5[1m]', max_tokens: 5, stream: true, messages: [], thinking: { type: 'adaptive' }, tools: [{ name: 'a', input_schema: {} }, { type: 'web_search_20250305', name: 'web_search' }] });
  assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  assert.equal(await r.text(), 'event: message_start\n\nevent: message_stop\n\n');
  assert.equal(got.length, 2); // refused once with what it does not know, then asked again without
  assert.deepEqual([got[1].path, got[1].auth, got[1].bill, got[1].b.model, got[1].b.tools.length], ['/router/v1/messages', 'Bearer hf_secret_for_the_test', 'team', 'tiny/chat-7b', 1]);

  assert.equal((await ask('/v1/responses', { model: 'claude-opus-4-8', input: 'x' })).status, 200);
  assert.deepEqual([got[2].path, got[2].auth, got[2].b.model], ['/v1/responses', undefined, 'qwen3:8b']); // the token goes to Hugging Face alone
  assert.equal((await ask('/v1/messages', { model: 'claude-haiku-4-5', messages: [] })).status, 200);
  assert.equal(got[3].b.model, 'tiny/chat-7b');
  const no = await ask('/v1/messages', { model: 'claude-sonnet-5', fail: true });
  assert.equal(no.status, 402); assert.equal((await no.json()).error.message, 'No credits left'); assert.equal(bridge.seen('claude').error, 'No credits left');
  token = null;
  const none = await ask('/v1/messages', { model: 'claude-sonnet-5', messages: [] });
  assert.equal(none.status, 401); assert.match((await none.json()).error.message, /Add your Hugging Face account/);
  assert.ok((await (await ask('/v1/messages/count_tokens', { messages: [{ role: 'user', content: 'x'.repeat(400) }] })).json()).input_tokens > 100);
});

test('a server that is gone is named, and a place that is taken is left alone', async (t) => {
  const busy = await listen((_q, res) => res.end()), port = busy.s.address().port;
  const bridge = createBridge({ links: () => [{ app: 'codex', key: KEY, models: [{ id: 'm', label: 'M', source: 'here', model: 'm', url: 'http://127.0.0.1:9' }] }], hub: () => ({}), port });
  t.after(async () => { await bridge.stop(); busy.s.close(); });
  await assert.rejects(bridge.start(port, false), /Another program uses the place/);
  assert.notEqual(await bridge.start(port), port);
  const r = await fetch(`${bridge.address()}/v1/responses`, { method: 'POST', headers: { authorization: `Bearer ${KEY}` }, body: '{"model":"m"}' });
  assert.equal(r.status, 502); assert.match((await r.json()).error.message, /does not answer/);
});

test('what only the maker knows is left out', () => {
  assert.deepEqual(plainer('responses', { model: 'm', store: false, reasoning: {}, tools: [{ type: 'web_search' }], tool_choice: 'auto' }), { model: 'm' });
  assert.equal(guess({}), Math.ceil(JSON.stringify(['', [], []]).length / 4));
});

test('a block of places that Windows keeps for itself is jumped over', async (t) => {
  const asked = [], b = createBridge({ links: () => [], hub: () => ({}), port: 48_300, create: (f) => { const s = createServer(f), listen = s.listen.bind(s); s.listen = (p, ...r) => { asked.push(p); if (p >= 48_300 && p < 48_500) { queueMicrotask(() => s.emit('error', Object.assign(new Error('x'), { code: 'EACCES' }))); return s; } return listen(p, ...r); }; return s; } });
  t.after(() => b.stop()); const at = await b.start(); assert.ok(at >= 48_500); assert.deepEqual(asked.slice(0, 3), [48_300, 48_400, 48_500]);
});
