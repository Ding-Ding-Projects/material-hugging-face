import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { changes, editRows, meant, readTable, writeTable } from '../src/hub/rows';

const CSV = '\uFEFFname,note,n\r\n"A ""b""","one\r\ntwo",1\r\n plain , x,2\r\n,,\r\n';
const LINES = '{"q": "Hi",  "score": 1.0, "tags": ["a"]}\n\n{"q":"No"}\n';

describe('data files as a table', () => {
  it('writes an untouched file back as it was', () => {
    expect(writeTable(readTable('a.csv', CSV))).toBe(CSV);
    expect(writeTable(readTable('a.csv', 'a;b\n1;2'))).toBe('a;b\n1;2');
    expect(writeTable(readTable('a.tsv', 'a\tb\n1,5\t2\n'))).toBe('a\tb\n1,5\t2\n');
    expect(writeTable(readTable('a.jsonl', LINES))).toBe(LINES.replace('\n\n', '\n'));
  });
  it('changes only the row that was touched', () => {
    const x = readTable('a.csv', CSV);
    expect(x.rows.map((r) => r.cells)).toEqual([['A "b"', 'one\r\ntwo', '1'], [' plain ', ' x', '2'], ['', '', '']]);
    x.rows[0].cells[2] = 'a, "c"'; x.rows[0].changed = true; x.rows[2].gone = true;
    expect(writeTable(x)).toBe('\uFEFFname,note,n\r\n"A ""b""","one\r\ntwo","a, ""c"""\r\n plain , x,2\r\n');
    expect(changes(x)).toEqual({ changed: 1, added: 0, gone: 1 });
  });
  it('keeps kinds of values in JSON Lines, and leaves out what was never there', () => {
    const x = readTable('a.jsonl', LINES), r = x.rows[1];
    expect(meant(x, 1.5, '2')).toBe(2);
    expect(meant(x, 'Hi', '2')).toBe('2');
    expect(meant(x, undefined, 'words')).toBe('words');
    expect(() => meant(x, ['a'], '[1')).toThrow();
    r.cells[0] = 'Yes'; r.changed = true;
    expect(writeTable(x)).toBe('{"q": "Hi",  "score": 1.0, "tags": ["a"]}\n{"q":"Yes"}\n');
  });
  it('names each cell of a change by its place', () => { const x = readTable('a.jsonl', '{"a":1}\n{"b":2}\n'); expect(x.columns).toEqual(['a', 'b']); expect(writeTable(x)).toBe('{"a":1}\n{"b":2}\n'); });
  it('says which line is broken', () => { expect(() => readTable('a.jsonl', '{"a":1}\n{oops')).toThrow(/2/); });
});

describe('with an account', () => {
  let b: Awaited<ReturnType<typeof backend>>;
  beforeAll(async () => { b = await backend(); startState(); await until(() => state.ready && state.accounts.length, 'the account'); });
  afterAll(() => b.close());
  it('opens the file, changes a cell and sends the whole file once', async () => {
    const h = (globalThis as any).materialHuggingFace.hub, sent: any[] = [];
    h.file = async () => ({ ok: true, data: new TextEncoder().encode('q,a\nx,1\ny,2\n'), cut: false, size: 12 });
    h.commit = async (r: any) => { sent.push(r); return { ok: true }; };
    editRows('dataset', 'tester/data', 'data/rows.csv');
    const box = () => document.querySelector('.sheet.wide')!;
    await until(() => box().querySelectorAll('tbody tr').length === 2, 'the rows');
    // Escape asks before changes are lost, and closes at once when there are none.
    const cell = box().querySelectorAll('textarea')[3]; cell.value = '3'; cell.dispatchEvent(new Event('change'));
    expect(box().textContent).toContain('1 changed, 0 added, 0 removed');
    box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await until(() => document.body.textContent!.includes('Close without saving?'), 'the question');
    document.querySelector('md-dialog')!.dispatchEvent(new Event('closed'));
    await until(() => !document.querySelector('md-dialog'), 'the answer');
    expect(box().textContent).toContain('1 changed');
    [...box().querySelectorAll<HTMLElement>('md-filled-button, button')].find((x) => x.textContent!.includes('Save to Hugging Face'))!.click();
    await until(() => sent.length, 'the change');
    expect(sent[0]).toMatchObject({ type: 'dataset', repo: 'tester/data', ops: [{ add: 'data/rows.csv', text: 'q,a\nx,1\ny,3\n' }] });
  });
});
