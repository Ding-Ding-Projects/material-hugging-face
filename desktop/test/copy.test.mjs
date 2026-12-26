import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHub } from '../src/hf/hub.mjs';
import { createFakeHub } from './fake-hub.mjs';

const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(`x${s}`), decryptString: (b) => b.toString().slice(1) };
test('a repository goes to a new one by way of this computer, and nothing stays behind', async () => {
  const fake = createFakeHub(), base = await fake.listen(), dir = await mkdtemp(join(tmpdir(), 'mhf-copy-')), steps = new Set();
  const hub = await createHub({ dir, home: dir, safeStorage: safe, env: { HF_ENDPOINT: base, HF_HOME: join(dir, 'hf') }, emit: (_n, e) => { if (e?.step) steps.add(e.step); } });
  try {
    assert.equal((await hub.add({ token: fake.TOKEN })).ok, true);
    const ask = { key: 'k', type: 'model', from: 'tiny/chat-7b', to: 'tester/mine', owner: 'tester', visibility: 'private' };
    const r = await hub.copyRepo(ask);
    assert.equal(r.ok, true, r.error); assert.ok(r.files >= 5); assert.ok(steps.has('fetching') && steps.has('done'));
    const sent = fake.state.commits.at(-1).filter((l) => l.key !== 'header').map((l) => l.value.path);
    assert.equal(sent.length, r.files); assert.ok(sent.includes('model.safetensors') && sent.includes('sub/notes.txt'));
    assert.deepEqual(await readdir(join(dir, 'copies')), []);
    const bad = await hub.copyRepo({ ...ask, from: 'tiny/nothing' }); assert.equal(bad.ok, false); assert.deepEqual(await readdir(join(dir, 'copies')).catch(() => []), []);
    const id = hub.accounts.list().accounts[0].id;
    assert.equal((await hub.refreshAccount(id)).ok, true); assert.equal((await hub.refreshAccount('nobody')).needs, 'token');
    assert.equal(hub.accounts.list().accounts.length, 1);
  } finally { hub.close(); fake.close(); }
});
