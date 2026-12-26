import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { takeFirstValues } from '../src/first-values.mjs';
import { createConfig } from '../src/hf/config.mjs';

test('the answers of the setup are used once and checked', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mhf-first-')), file = join(dir, 'first-values.json'), config = await createConfig({ file: join(dir, 'c.json'), home: dir, env: {} });
  await writeFile(file, '\uFEFF{"look":"plain","language":"yue","variables":{"HF_HOME":"/data/hf","HF_ENDPOINT":"http://evil.example","HF_TOKEN":"x"}}');
  const v = await takeFirstValues(file, config);
  assert.equal(v.look, 'plain'); assert.equal(v.language, 'yue'); assert.equal(v.wrong.length, 1); assert.match(v.wrong[0], /HF_ENDPOINT/);
  assert.deepEqual(config.changed(), { HF_HOME: '/data/hf' }); assert.equal(existsSync(file), false); assert.deepEqual(await takeFirstValues(file, config), {});
  await writeFile(file, 'not json'); assert.deepEqual(await takeFirstValues(file, config), {}); assert.equal(existsSync(file), false);
});
test('the setup for Linux refuses values that cannot work', { skip: process.platform !== 'linux' }, () => {
  const run = (...a) => spawnSync('bash', [new URL('../../setup.sh', import.meta.url).pathname, ...a], { encoding: 'utf8', input: '' });
  for (const [a, why] of [[['--look', 'nice'], /Choose one of/], [['--folder', 'here'], /whole path/], [['--address=http://x'], /https/], [['--token', 'x'], /not an option/], [['--folder', '/a"b'], /cannot be used/]]) { const r = run(...a); assert.equal(r.status, 1); assert.match(r.stderr, why); }
  assert.equal(run('--help').status, 0);
});
