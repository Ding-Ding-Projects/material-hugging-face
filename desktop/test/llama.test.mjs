import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLlama, FILES, findModels, plan, serverArgs } from '../src/local/llama.mjs';

const dir = mkdtempSync(join(tmpdir(), 'mhf-llama-'));
test.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
const gguf = (p, n = 100) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, Buffer.concat([Buffer.from('GGUF'), Buffer.alloc(n - 4)])); return p; };

test('choices become words of the program, and bad ones are left out', () => {
  assert.deepEqual(serverArgs({ path: '/m.gguf', port: 8080, name: 'm', settings: {} }), ['-m', '/m.gguf', '--host', '127.0.0.1', '--port', '8080', '--alias', 'm']);
  const a = serverArgs({ path: '/m.gguf', port: 1, name: 'm', near: '/p.gguf', adapter: '/a.gguf', settings: { layers: 20, context: '4096', together: 2, cache: 'q8_0', flash: 'on', keep: true, open: true, threads: '-3', batch: 'x; rm' } }).join(' ');
  assert.match(a, /--host 0\.0\.0\.0/); assert.match(a, /-ngl 20 -c 4096 -np 2 -ctk q8_0 -ctv q8_0 -fa on --mlock --mmproj \/p\.gguf --lora \/a\.gguf$/); assert.doesNotMatch(a, /rm|-t /);
});
test('model files are found in the cache, parts as one, with the part for pictures', async () => {
  const c = join(dir, 'hub'), s = join(c, 'models--o--n', 'snapshots', 'abc');
  gguf(join(s, 'big-00001-of-00002.gguf'), 100); gguf(join(s, 'big-00002-of-00002.gguf'), 50); gguf(join(s, 'mmproj-big.gguf'), 10); gguf(join(c, 'models--o--n', 'blobs', 'x.gguf'), 10);
  const l = await findModels([c, 'relative']);
  assert.equal(l.length, 1); assert.equal(l[0].size, 150); assert.equal(l[0].repo, 'o/n'); assert.match(l[0].near, /mmproj-big/);
});
test('the file for each computer is the right one', () => {
  const names = ['llama-b9-bin-win-cpu-x64.zip', 'llama-b9-bin-win-vulkan-x64.zip', 'llama-b9-bin-win-cuda-12.4-x64.zip', 'cudart-llama-bin-win-cuda-12.4-x64.zip', 'llama-b9-bin-win-cpu-arm64.zip', 'llama-b9-bin-ubuntu-x64.tar.gz', 'llama-b9-bin-ubuntu-vulkan-x64.tar.gz', 'llama-b9-bin-ubuntu-arm64.tar.gz', 'llama-b9-bin-ubuntu-s390x.tar.gz', 'llama-b9-bin-macos-arm64.tar.gz'];
  for (const [os, by] of Object.entries(FILES)) for (const [arch, kinds] of Object.entries(by)) for (const [k, re] of Object.entries(kinds)) assert.equal(names.filter((n) => re.test(n)).length, 1, `${os} ${arch} ${k}`);
});
test('it is fetched, runs a model, answers, tells its speed and stops', { skip: process.platform === 'win32' && 'The stand-in is a script for Linux' }, async () => {
  const src = join(dir, 'in', 'build', 'bin'); mkdirSync(src, { recursive: true });
  writeFileSync(join(src, 'llama-server'), `#!${process.execPath}\nif (process.argv.includes('--version')) process.exit(0);\nconst a = (f) => process.argv[process.argv.indexOf(f) + 1]; let ready = false; setTimeout(() => { ready = true; }, 300); console.error('loading ' + a('-m'));\nif (a('-m').includes('heavy')) { console.error('ggml: failed to allocate buffer'); process.exit(1); }\nrequire('http').createServer((q, r) => { if (process.env.LLAMA_API_KEY && q.url !== '/health' && q.headers.authorization !== 'Bearer ' + process.env.LLAMA_API_KEY) { r.writeHead(401); return r.end('{}'); } r.writeHead(ready ? 200 : 503, { 'content-type': 'application/json' }); r.end(JSON.stringify(q.url === '/completion' ? { timings: { predicted_per_second: 42.5, prompt_per_second: 300 } } : { status: 'ok' })); }).listen(Number(a('--port')), a('--host'));\n`);
  chmodSync(join(src, 'llama-server'), 0o755); execFileSync('tar', ['-czf', join(dir, 'a.tgz'), '-C', join(dir, 'in'), 'build']);
  const packed = readFileSync(join(dir, 'a.tgz')), ends = process.arch === 'arm64' ? 'arm64' : 'x64', name = `llama-b9-bin-ubuntu-${ends}.tar.gz`;
  const asset = { name, size: packed.length, digest: `sha256:${createHash('sha256').update(packed).digest('hex')}`, browser_download_url: 'https://github.com/x' };
  const fetcher = async (url) => (url.includes('api.github.com') ? Response.json([{ tag_name: 'b10', assets: [] }, { tag_name: 'b9', assets: [asset] }]) : new Response(packed));
  assert.equal((await plan('processor', { fetcher })).version, 'b9');
  const l = createLlama({ root: () => join(dir, 'own'), fetcher }), ask = async (op, more) => { const r = await l.run({ op: `llama-${op}`, ...more }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
  const until = async (f) => { for (let i = 0; i < 100; i++) { const x = await f(); if (x) return x; await new Promise((r) => setTimeout(r, 60)); } throw new Error('too long'); };
  await assert.rejects(ask('start', { path: gguf(join(dir, 'a.gguf')) }), /Fetch llama\.cpp first/);
  await ask('get', { kind: 'processor' }); await until(async () => { const s = await ask('state'); if (s.job?.state === 'failed') throw new Error(s.job.error); return s.own && s.job.state === 'done'; });
  assert.equal((await ask('state')).version, 'b9');
  writeFileSync(join(dir, 'not.gguf'), 'hello'); await assert.rejects(ask('start', { path: join(dir, 'not.gguf') }), /not a GGUF file/);
  const r = await ask('start', { path: join(dir, 'a.gguf'), settings: { port: 18080 + (process.pid % 900), open: true } });
  assert.ok(r.key.length > 20); await assert.rejects(ask('start', { path: join(dir, 'a.gguf') }), /runs already/);
  await until(async () => (await ask('state')).list[0].state === 'running');
  assert.equal((await ask('measure', { id: r.id })).answer, 42.5); assert.equal(l.keyFor(`${r.url}/v1`), r.key); assert.equal(l.keyFor('https://example.com'), undefined); assert.deepEqual(l.servers()[0].models, ['a']);
  const heavy = await ask('start', { path: gguf(join(dir, 'heavy.gguf')) });
  assert.match((await until(async () => (await ask('state')).list.find((x) => x.id === heavy.id && x.state === 'failed'))).error, /not enough memory/);
  await ask('stop', { id: r.id }); await until(async () => (await ask('state')).list.find((x) => x.id === r.id).state === 'stopped');
  await ask('stop', { id: r.id }); assert.equal((await ask('state')).list.length, 1);
  await ask('remove'); assert.equal(existsSync(join(dir, 'own', 'now')), false);
});

test('GitHub’s limit for an hour is told as what it is, with the minutes left', async () => {
  const { get } = await import('../src/local/published.mjs');
  const said = (headers, status = 403) => get('Tea', async () => new Response('', { status, headers }), 'https://api.github.com/x');
  await assert.rejects(said({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) }), /used up\. Try again in (10|11) minutes/);
  await assert.rejects(said({}), /The publisher of Tea answered 403/);
});
