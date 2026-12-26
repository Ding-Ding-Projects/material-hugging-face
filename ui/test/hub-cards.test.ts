// The card form changes only what it is about, and uploads to one repository go in order.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { factsForm, FACTS, missing, readCard, setFact } from '../src/hub/cards';
import { editFile, send } from '../src/hub/upload';
import { render } from 'lit';
import yue from '../src/yue.json';

const mount = (view: unknown): HTMLElement => { const el = document.createElement('div'); document.body.append(el); render(view as never, el); return el; };

const CARD = '---\n# a note of the author\nlicense: mit\ntags:\n- one # first\n- two\nmodel-index:\n- name: x\n  results: []\n---\n\n# Hello\n\nText.\n';

describe('the header of a card', () => {
  it('keeps notes, order and facts it does not know', () => {
    const t = setFact(CARD, 'pipeline_tag', 'text-generation');
    expect(t).toContain('# a note of the author');
    expect(t).toContain('- one # first');
    expect(t).toContain('model-index:');
    expect(t.endsWith('\n\n# Hello\n\nText.\n')).toBe(true);
    expect(readCard(t).doc.toJS()).toMatchObject({ license: 'mit', tags: ['one', 'two'], pipeline_tag: 'text-generation' });
  });
  it('removes a fact, and the header with the last one', () => {
    expect(setFact('---\nlicense: mit\n---\nHi', 'license', '')).toBe('Hi');
    expect(setFact('# Only text\n', 'language', ['yue'])).toBe('---\nlanguage:\n  - yue\n---\n\n# Only text\n');
  });
  it('writes a number that is text as text', () => {
    expect(readCard(setFact('', 'sdk_version', '5.0')).doc.toJS()).toEqual({ sdk_version: '5.0' });
    expect(readCard(setFact('', 'license', 'no')).doc.toJS()).toEqual({ license: 'no' });
  });
  it('leaves a broken header alone and says so', () => {
    const bad = '---\na: [1\n---\nHi';
    expect(readCard(bad).error).toBeTruthy();
    expect(setFact(bad, 'license', 'mit')).toBe(bad);
    expect(mount(factsForm('model', bad, () => {}, () => {})).textContent).toContain('cannot be read');
  });
  it('says what people will miss', () => {
    expect(missing('model', '# x')).toHaveLength(3);
    expect(missing('space', '# x')).toHaveLength(0);
  });
  it('has Cantonese for every label', () => {
    const all = Object.keys(yue);
    expect(Object.values(FACTS).flat().map((f) => f.label).filter((l) => !all.includes(l))).toEqual([]);
  });
  it('has a form for each kind', () => {
    for (const kind of ['model', 'dataset', 'space'] as const) expect(mount(factsForm(kind, '', () => {}, () => {})).querySelectorAll('.h-two > *').length).toBe(FACTS[kind].length + (kind === 'model' ? 5 : 0));
  });
});

describe('with an account', () => {
  let b: Awaited<ReturnType<typeof backend>>;
  beforeAll(async () => { b = await backend(); startState(); await until(() => state.ready && state.accounts.length, 'the account'); });
  afterAll(() => b.close());
  it('opens the form first and checks the card', async () => {
    editFile('model', 'tiny/chat-7b', 'README.md', '---\ntags: [a]\n---\n# T\n');
    const box = document.querySelector('.sheet.wide')!;
    expect(box.querySelector('[role=tab][aria-selected=true]')!.textContent).toBe('Facts');
    [...box.querySelectorAll<HTMLElement>('md-text-button, button')].find((x) => x.textContent!.includes('Check the card'))!.click();
    await until(() => box.querySelector('.h-notes')?.textContent?.includes('no license'), 'the answer');
    (box.querySelector('.sheet-close') as HTMLElement).click();
  });
  it('sends to one repository in order, and does not stop after one that failed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mhf-up-')); writeFileSync(join(dir, 'a.txt'), 'a');
    const calls: string[] = [], real = (globalThis as any).materialHuggingFace.hub.commit;
    let running = 0, most = 0;
    (globalThis as any).materialHuggingFace.hub.commit = async (r: any) => { calls.push(r.title); most = Math.max(most, ++running); await new Promise((x) => setTimeout(x, 20)); running--; return r.title === 'one' ? { ok: false, error: 'no' } : { ok: true }; };
    const one = (t: string, repo = 'tester/a') => send('model', repo, { title: t, ops: [{ add: 'a.txt', text: 'x' }] });
    expect(await Promise.all([one('one'), one('two'), one('three')])).toEqual([false, true, true]);
    expect(calls).toEqual(['one', 'two', 'three']);
    expect(most).toBe(1);
    await Promise.all([one('four'), one('five', 'tester/b')]);
    expect(most).toBe(2);
    (globalThis as any).materialHuggingFace.hub.commit = real;
  });
});
