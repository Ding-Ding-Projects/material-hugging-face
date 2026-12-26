import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clean, createMcp, launch, mayHaveToken } from '../src/hf/mcp.mjs';

const program = fileURLToPath(new URL('./mcp-program.mjs', import.meta.url));
const safeStorage = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s).reverse(), decryptString: (b) => Buffer.from(b).reverse().toString() };
const make = async (o = {}) => { const dir = o.dir ?? await mkdtemp(join(tmpdir(), 'mhf-mcp-')); return { dir, mcp: await createMcp({ file: join(dir, 's.json'), fetch, token: () => 'hf_secret', hub: () => 'https://huggingface.co', safeStorage, env: { ...process.env, HF_TOKEN: 'hf_secret', AWS_SECRET_ACCESS_KEY: 'x' }, ...o }) }; };

test('a program is started, listed and called, and is not given the secrets of this computer', async () => {
  const { dir, mcp } = await make();
  assert.equal((await mcp.save({ name: 'adder', kind: 'program', command: process.execPath, args: [program], env: { MY_KEY: 'private-value' } })).ok, true);
  const t = await mcp.tools('adder');
  assert.deepEqual(t.tools.map((x) => x.name), ['add', 'env']);
  assert.equal(t.tools[0].reads, true);
  assert.equal((await mcp.call('adder', 'add', { a: 2, b: 5 })).text, '7');
  const env = JSON.parse((await mcp.call('adder', 'env', {})).text);
  assert.equal(env.MY_KEY, 'private-value');
  assert.equal(env.HF_TOKEN, undefined);
  assert.equal(env.AWS_SECRET_ACCESS_KEY, undefined);
  assert.equal((await mcp.call('adder', 'nope', {})).ok, false);
  assert.ok(!JSON.stringify(mcp.list()).includes('private-value'));
  assert.ok(!(await readFile(join(dir, 's.json'), 'utf8')).includes('private-value'));
  assert.match((await mcp.call('adder', 'add', { a: 'crash' })).error, /ended \(3\)/);
  assert.equal((await mcp.call('adder', 'add', { a: 1, b: 1 })).text, '2'); // it is started again
  mcp.closeAll();
  const again = (await make({ dir })).mcp;
  assert.equal((await again.save({ name: 'renamed', kind: 'program', command: process.execPath, args: [program], env: { MY_KEY: null } }, 'adder')).ok, true);
  assert.equal(JSON.parse((await again.call('renamed', 'env', {})).text).MY_KEY, 'private-value');
  again.closeAll();
});

test('a missing program says so', async () => {
  const { mcp } = await make();
  await mcp.save({ name: 'gone', kind: 'program', command: 'surely-not-installed-xyz', args: [] });
  assert.match((await mcp.tools('gone')).error, /not found/);
  assert.match(mcp.list()[0].problem, /not found/);
});

test('an address is asked with a session, and streamed answers are read', async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
      if (req.method === 'DELETE') { res.end(); return; }
      const m = JSON.parse(body); seen.push({ method: m.method, session: req.headers['mcp-session-id'], auth: req.headers.authorization, version: req.headers['mcp-protocol-version'] });
      const result = m.method === 'initialize' ? { protocolVersion: '2025-03-26', serverInfo: { name: 'web' } } : m.method === 'tools/list' ? { tools: [{ name: 'echo', inputSchema: {} }] } : { content: [{ type: 'text', text: m.params?.arguments?.text }, { type: 'image', mimeType: 'image/png', data: 'AAAA' }] };
      if (m.id === undefined) { res.writeHead(202).end(); return; }
      if (m.method === 'initialize') { res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 's1' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result })); return; }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: {"jsonrpc":"2.0","method":"notifications/progress"}\n\n');
      res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\n\n`);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { mcp } = await make();
  await mcp.save({ name: 'web', kind: 'http', url: `http://127.0.0.1:${server.address().port}/mcp`, account: true });
  assert.equal((await mcp.call('web', 'echo', { text: 'hello' })).text, 'hello\n[image, image/png]');
  assert.deepEqual(seen.map((s) => s.method), ['initialize', 'notifications/initialized', 'tools/list', 'tools/call']);
  assert.equal(seen[3].session, 's1');
  assert.equal(seen[3].version, '2025-03-26');
  assert.ok(seen.every((s) => s.auth === undefined), 'the token only goes to Hugging Face');
  mcp.closeAll(); server.close();
});

test('what is typed is checked, and the token stays with Hugging Face', () => {
  assert.throws(() => clean({ name: 'a b', kind: 'http', url: 'https://x.y' }), /name/);
  assert.throws(() => clean({ name: 'a', kind: 'http', url: 'http://example.org/mcp' }), /https/);
  assert.throws(() => clean({ name: 'a', kind: 'http', url: 'https://me:pw@example.org' }), /password/);
  assert.throws(() => clean({ name: 'a', kind: 'program', command: '' }), /program/);
  assert.equal(mayHaveToken('https://huggingface.co/mcp', 'https://huggingface.co'), true);
  assert.equal(mayHaveToken('https://me-tool.hf.space/mcp', 'https://huggingface.co'), true);
  assert.equal(mayHaveToken('https://huggingface.co.evil.example/mcp', 'https://huggingface.co'), false);
  assert.equal(mayHaveToken('https://evilhf.space/mcp', 'https://huggingface.co'), false);
  const pc = { PATH: 'C:\\Windows;"C:\\Program Files\\nodejs"', PATHEXT: '.EXE;.CMD' }, there = (f) => ['C:\\Program Files\\nodejs\\npx.CMD', 'C:\\Windows\\uvx.EXE'].includes(f);
  assert.deepEqual(launch('npx', ['-y', 'a b'], 'win32', pc, there).slice(0, 2), ['cmd.exe', ['/d', '/s', '/c', '""C:\\Program Files\\nodejs\\npx.CMD" -y "a b""']]);
  assert.deepEqual(launch('uvx', ['a&b'], 'win32', pc, there), ['C:\\Windows\\uvx.EXE', ['a&b']]);
  assert.throws(() => launch('npx', ['a&calc'], 'win32', pc, there), /safely/);
  assert.throws(() => launch('nothing', [], 'win32', pc, there), /not found/);
});
