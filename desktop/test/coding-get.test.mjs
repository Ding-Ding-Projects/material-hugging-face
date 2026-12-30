import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgents, newer, signed } from '../src/coding/get.mjs';

const room = () => mkdtempSync(join(tmpdir(), 'agents-')), { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), keys = { mine: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
function registry(versions, { spoil = '' } = {}) {
  const files = {}; const asked = [];
  for (const v of versions) { const d = room(); mkdirSync(join(d, 'package', 'bin'), { recursive: true }); writeFileSync(join(d, 'package', 'bin', 'opencode'), `#!/bin/sh\necho ${v}\n`); chmodSync(join(d, 'package', 'bin', 'opencode'), 0o755); execFileSync('tar', ['-czf', join(d, 'p.tgz'), '-C', d, 'package']); const b = readFileSync(join(d, 'p.tgz')), integrity = `sha512-${createHash('sha512').update(b).digest('base64')}`; files[v] = { b: spoil === 'file' ? Buffer.concat([b, Buffer.from('x')]) : b, integrity, sig: sign('sha256', Buffer.from(`opencode-linux-x64@${spoil === 'sign' ? '9.9.9' : v}:${integrity}`), privateKey).toString('base64') }; }
  return { asked, fetcher: async (u) => {
    asked.push(u); const p = new URL(u).pathname; if (p === '/opencode-ai/latest') return Response.json({ version: versions.at(-1) });
    const t = /^\/t\/(.+)\.tgz$/.exec(p)?.[1]; if (t) return new Response(files[t].b); const v = p.split('/').pop(), f = files[v]; if (!f || !p.startsWith('/opencode-linux-x64/')) return new Response('', { status: 404 });
    return Response.json({ name: 'opencode-linux-x64', version: v, dist: { integrity: f.integrity, tarball: `${spoil === 'place' ? 'https://elsewhere.example' : 'https://registry.example'}/t/${v}.tgz`, unpackedSize: 100, signatures: [{ keyid: 'mine', sig: f.sig }] } });
  } };
}
const make = (r, more = {}) => createAgents({ root: more.root ?? room(), fetcher: r.fetcher, platform: 'linux', arch: 'x64', keys, registry: 'https://registry.example', find: () => undefined, ...more });
const linux = { skip: process.platform === 'win32' };

test('of two versions the later one is known', () => { assert.ok(newer('1.10.0', '1.9.9')); assert.ok(newer('1.0.0', '1.0.0-beta.1')); assert.ok(!newer('1.0.0-beta.1', '1.0.0')); assert.ok(!newer('1.2.3', '1.2.3')); });
test('a real signature of the registry is taken, and not for another version', () => {
  const dist = { integrity: 'sha512-qCh34hNhX4yaNmOfXZXjxbai5Y/HXgTgWKaTk/5TfDEAs+0QWr9OFiebJU/J3tvZnCLktjsEMAXJsoYwKI2mxg==', signatures: [{ sig: 'MEQCIBFcmwNvlKT+QhqR8Vk2eJTf7K0qeNCrjTlc/1u/IrJ0AiApD8WRqJ88yLTPlld/9tk+BtvS25m0oY5R+p6f8Vh9Hg==', keyid: 'SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U' }] };
  assert.ok(signed('opencode-windows-x64', '1.19.6', dist)); assert.ok(!signed('opencode-windows-x64', '1.19.7', dist)); assert.ok(!signed('opencode-windows-x64', '1.19.6', { ...dist, signatures: [] }));
});
test('an agent is fetched, started once and kept beside the one before', linux, async () => {
  const r = registry(['1.0.0', '1.1.0', '1.2.0']), a = make(r), said = []; assert.equal((await a.look('opencode')).program, undefined);
  await a.install('opencode', { version: '1.0.0', tell: (t) => said.push(t.step) }); assert.ok(said.includes('Downloading') && said.includes('Starting it once')); assert.equal((await a.look('opencode')).running, '1.0.0');
  await a.install('opencode', { version: '1.1.0' }); await a.install('opencode'); const l = await a.look('opencode'); assert.deepEqual(l.versions, ['1.2.0', '1.1.0']); assert.equal(l.version, '1.2.0');
  assert.equal((await a.use('opencode', { version: '1.1.0' })).running, '1.1.0'); await a.remove('opencode', '1.1.0'); assert.equal((await a.look('opencode')).running, '1.2.0'); await assert.rejects(a.use('opencode', { version: '../x' }), /not here/);
});
for (const [spoil, says] of [['file', /not the one that was published/], ['sign', /signature/], ['place', /somewhere else/]]) test(`nothing is kept when the ${spoil} is not right`, linux, async () => { const root = room(), a = make(registry(['1.0.0'], { spoil }), { root }); await assert.rejects(a.install('opencode'), says); assert.equal((await a.look('opencode')).program, undefined); assert.ok(!existsSync(join(root, 'opencode', '1.0.0'))); });
test("a person's own copy is used when it is newer, and never touched", linux, async () => {
  const d = room(), own = join(d, 'opencode'); writeFileSync(own, '#!/bin/sh\necho 1.5.0\n'); chmodSync(own, 0o755); const before = readFileSync(own, 'utf8'), a = make(registry(['1.2.0']), { find: () => own });
  let l = await a.look('opencode'); assert.equal(l.use, 'own'); assert.equal(l.program, own); await a.install('opencode'); l = await a.look('opencode'); assert.equal(l.use, 'own'); assert.equal((await a.use('opencode', { use: 'app' })).running, '1.2.0'); assert.equal(readFileSync(own, 'utf8'), before);
});
