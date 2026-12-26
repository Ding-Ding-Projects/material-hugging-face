import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { get } from '../src/hub/api';
import { ask, place } from '../src/hub/sql';
import { unpack } from '../src/hub/unpack';
import packed from './packed.json';
import { readFileSync } from 'node:fs';

describe('questions in SQL', () => {
  let b: Awaited<ReturnType<typeof backend>>, all: any[], read = 0;
  beforeAll(async () => { b = await backend(); startState(); await until(() => state.ready && state.accounts.length, 'the account'); all = ((await get('viewer.parquet', { dataset: 'tiny/questions' })) as any).parquet_files; });
  afterAll(() => b.close());
  const sql = async (text: string, signal = new AbortController().signal) => { read = 0; return ask('tiny/questions', all, { config: 'default', split: 'train', text }, (n) => { read += n; }, signal); };
  it('finds the copy in its repository', () => {
    expect(place('https://huggingface.co/datasets/a/b/resolve/refs%2Fconvert%2Fparquet/default/train/0000.parquet')).toEqual({ revision: 'refs/convert/parquet', path: 'default/train/0000.parquet' });
    expect(() => place('https://example.com/x')).toThrow();
  });
  it('groups, filters and counts over all parts of a file', async () => {
    expect((await sql('SELECT topic, count(*) AS times, max(n) AS top FROM data GROUP BY topic ORDER BY times DESC;')).rows).toEqual([{ topic: 'maths', times: 30, top: 39 }, { topic: 'music', times: 10, top: 36 }]);
    expect((await sql("SELECT question, tags FROM train WHERE n = 26")).rows).toEqual([{ question: 'Question 26', tags: ['a', 'b'] }]);
    expect((await sql('SELECT count(*) AS c FROM data')).rows).toEqual([{ c: 40 }]);
    expect(read).toBeGreaterThan(0);
  });
  it('says plainly what is wrong and what cannot be done', async () => {
    await expect(sql('SELECT nope FROM data')).rejects.toThrow(/nope/);
    await expect(sql('DROP TABLE data')).rejects.toThrow();
    const stop = new AbortController(); stop.abort(new Error('stopped'));
    await expect(sql('SELECT * FROM data', stop.signal)).rejects.toThrow('stopped');
  });
});

describe('packed Parquet files', () => {
  it.each(Object.entries(packed))('reads one packed with %s', async (_name, text) => {
    const { parquetReadObjects } = await import('hyparquet'), b = Buffer.from(text, 'base64');
    const rows = await parquetReadObjects({ file: { byteLength: b.length, slice: (from: number, to = b.length) => { const part = b.subarray(from, to), out = new ArrayBuffer(part.length); new Uint8Array(out).set(part); return out; } }, compressors: unpack });
    expect(rows).toHaveLength(300);
    expect(rows[299]).toEqual({ a: 'word 5', b: 299n });
  });
  it('needs no WebAssembly, which the page may not run', () => {
    expect(readFileSync('src/hub/unpack.ts', 'utf8')).not.toMatch(/from 'hyparquet-compressors'|hysnappy/);
    expect(readFileSync('src/hub/sql.ts', 'utf8')).not.toContain('hyparquet-compressors');
  });
});
