import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCopies } from '../src/coding/copies.mjs';
import { lineDiff, steps } from '../src/coding/diff.mjs';

const room = () => mkdtempSync(join(tmpdir(), 'copies-'));
test('steps lead from one text to the other, for many made-up pairs', () => {
  let seed = 7; const r = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 400; i++) { const a = Array.from({ length: r(14) }, () => 'abcd'[r(4)]), b = Array.from({ length: r(14) }, () => 'abcd'[r(4)]), s = steps(a, b); assert.deepEqual(s.filter(([k]) => k !== '+').map(([, l]) => l), a); assert.deepEqual(s.filter(([k]) => k !== '-').map(([, l]) => l), b); }
});
test('git takes the diff and makes the same file of it', { skip: process.platform === 'win32' }, () => {
  let seed = 3; const r = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n, dir = room();
  for (let i = 0; i < 40; i++) {
    const a = Array.from({ length: 30 + r(40) }, (_, n) => `line ${n}`), b = a.flatMap((l) => (r(9) === 0 ? [] : r(9) === 0 ? [`new ${r(99)}`, l] : [l])), before = a.join('\n') + (r(2) ? '\n' : ''), after = b.join('\n') + (r(2) ? '\n' : ''); if (before === after) continue;
    writeFileSync(join(dir, 'f.txt'), before); writeFileSync(join(dir, 'p.patch'), lineDiff(before, after, { from: 'a/f.txt', to: 'b/f.txt' }).text); execFileSync('git', ['apply', 'p.patch'], { cwd: dir }); assert.equal(readFileSync(join(dir, 'f.txt'), 'utf8'), after);
  }
});
test('a turn is taken back whole, one file at a time, and the taking back too', async () => {
  const dir = room(), c = createCopies({ root: room() }), f = (n) => join(dir, n);
  mkdirSync(f('src')); writeFileSync(f('src/a.js'), 'one\ntwo\n'); writeFileSync(f('b.bin'), Buffer.from([0, 1, 2])); writeFileSync(f('gone.txt'), 'here\n'); mkdirSync(f('node_modules')); writeFileSync(f('node_modules/x.js'), 'x');
  const a = await c.take(dir); assert.equal(a.count, 3); assert.deepEqual(a.left, [{ path: 'node_modules', why: 'made' }]);
  writeFileSync(f('src/a.js'), 'one\n2\nthree\n'); writeFileSync(f('b.bin'), Buffer.from([0, 9])); rmSync(f('gone.txt')); mkdirSync(f('new/deep'), { recursive: true }); writeFileSync(f('new/deep/n.txt'), 'n\n');
  const b = await c.take(dir, { before: a.id }), l = await c.compare(a.id, b.id);
  assert.deepEqual(l, [{ path: 'b.bin', how: 'edit', add: 0, del: 0, plain: false }, { path: 'gone.txt', how: 'delete', add: 0, del: 1 }, { path: 'new/deep/n.txt', how: 'add', add: 1, del: 0 }, { path: 'src/a.js', how: 'edit', add: 2, del: 1 }]);
  assert.match((await c.diff(a.id, b.id, 'src/a.js')).text, /-two\n\+2\n\+three/);
  assert.deepEqual(await c.back(a.id, ['src/a.js']), { done: ['src/a.js'], failed: [] }); assert.equal(readFileSync(f('src/a.js'), 'utf8'), 'one\ntwo\n'); assert.equal(existsSync(f('gone.txt')), false);
  await c.back(a.id, l.map((x) => x.path)); assert.equal(readFileSync(f('gone.txt'), 'utf8'), 'here\n'); assert.deepEqual([...readFileSync(f('b.bin'))], [0, 1, 2]); assert.equal(existsSync(f('new')), false);
  assert.deepEqual(await c.compare(a.id, (await c.take(dir, { before: b.id })).id), []);
  await c.back(b.id, l.map((x) => x.path)); assert.equal(readFileSync(f('new/deep/n.txt'), 'utf8'), 'n\n');
  await c.drop([a.id]); await assert.rejects(c.read(a.id), /gone/); await c.back(b.id, ['src/a.js']); assert.equal(readFileSync(f('src/a.js'), 'utf8'), 'one\n2\nthree\n');
});
test('nothing outside the folder is written, not by a path and not through a link', { skip: process.platform === 'win32' }, async () => {
  const dir = room(), out = room(), c = createCopies({ root: room() }); mkdirSync(join(dir, 'd')); writeFileSync(join(dir, 'd', 'x'), 'mine'); const a = await c.take(dir);
  rmSync(join(dir, 'd'), { recursive: true }); symlinkSync(out, join(dir, 'd')); writeFileSync(join(out, 'x'), 'theirs');
  assert.deepEqual(await c.back(a.id, ['d/x', '../y']), { done: [], failed: ['d/x', '../y'] }); assert.equal(readFileSync(join(out, 'x'), 'utf8'), 'theirs');
});
test('a file that is too large is named and left alone, and a folder that is too large is refused', async () => {
  const dir = room(); writeFileSync(join(dir, 'big'), Buffer.alloc(3000)); writeFileSync(join(dir, 'small'), 'x');
  const c = createCopies({ root: room(), biggest: 2000 }), a = await c.take(dir); assert.deepEqual(a.left, [{ path: 'big', why: 'big', size: 3000 }]); rmSync(join(dir, 'big')); assert.deepEqual(await c.compare(a.id, (await c.take(dir)).id), []);
  writeFileSync(join(dir, 'big'), Buffer.alloc(3000)); await assert.rejects(createCopies({ root: room(), whole: 2000 }).take(dir), /too large/);
});
