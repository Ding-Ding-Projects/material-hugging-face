import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render, TemplateResult } from 'lit';
import { parse } from 'yaml';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { setRerender } from '../src/load';
import { putResult, readResults, resultPath } from '../src/hub/results';
import { readScans, unsafeFiles } from '../src/hub/scans';
import { spaceCode } from '../src/hub/share-space';
import { readTrace } from '../src/hub/traces';
import { pick } from '../src/hub/peek';
import { grams, setFact } from '../src/hub/cards';
import { repoView } from '../src/hub/repo';

const lines = (...l: object[]) => l.map((x) => JSON.stringify(x)).join('\n');

describe('results of a model', () => {
  it('puts a result beside the others, and over the same test', () => {
    const one = putResult('', { dataset: { id: 'cais/hle', task_id: 'default' }, value: 20.9 }), two = putResult(one, { dataset: { id: 'cais/hle', task_id: 'default' }, value: 21, notes: 'tools' }), three = putResult(two, { dataset: { id: 'cais/hle', task_id: 'default' }, value: 22 });
    expect(parse(three)).toEqual([{ dataset: { id: 'cais/hle', task_id: 'default' }, value: 22 }, { dataset: { id: 'cais/hle', task_id: 'default' }, value: 21, notes: 'tools' }]);
    expect(() => putResult('a: 1', { dataset: { id: 'x/y' }, value: 1 })).toThrow(/not a list/);
    expect(resultPath('TIGER-Lab/MMLU-Pro')).toBe('.eval_results/mmlu-pro.yaml');
  });
  it('reads both shapes and leaves out files with mistakes', () => { expect(readResults([{ data: { dataset: { id: 'a/b' }, value: 1 }, verified: true }, { dataset: { id: 'c/d' }, value: 0 }, { error: 'x' }]).map((x) => [x.r.dataset.id, x.checked])).toEqual([['a/b', true], ['c/d', false]]); expect(readResults(undefined)).toEqual([]); });
});

describe('the first rows on a dataset card', () => {
  it('shows pictures, then words, and joins a conversation', () => {
    expect(pick([{ image: { src: 'https://x/a.jpg' }, text: 'Har  gow\n' }, { image: [{ src: 'https://x/b.jpg' }], text: null }])).toEqual({ pictures: ['https://x/a.jpg', 'https://x/b.jpg'], sound: false, words: ['text: Har gow'] });
    expect(pick([{ clip: { src: 'https://x/a.wav' }, messages: [{ role: 'user', content: 'Hi' }, { from: 'gpt', value: 'Yo' }] }])).toEqual({ pictures: [], sound: true, words: ['messages: user Hi gpt Yo'] });
  });
});

describe('facts in a card', () => {
  it('keeps the carbon footprint in its own group', () => {
    let c = setFact('---\nlicense: mit # kept\n---\nHi', 'co2_eq_emissions.emissions', 12.5); c = setFact(c, 'co2_eq_emissions.geographical_location', 'Toronto');
    expect(c).toContain('license: mit # kept'); expect(parse(c.split('---')[1]).co2_eq_emissions).toEqual({ emissions: 12.5, geographical_location: 'Toronto' });
    expect(setFact(setFact(c, 'co2_eq_emissions.emissions', ''), 'co2_eq_emissions.geographical_location', '')).not.toContain('co2');
    expect(parse(setFact('---\nco2_eq_emissions: 5\n---\n', 'co2_eq_emissions.source', 'me').split('---')[1])).toEqual({ co2_eq_emissions: { emissions: 5, source: 'me' } });
    expect(grams(300, 12, 35)).toBe(126);
  });
});

describe('scans and sharing', () => {
  it('tells what each scanner found', () => {
    const s = readScans({ status: 'unsafe', avScan: { virusFound: true, virusNames: ['Eicar'] }, pickleImportScan: { highestSafetyLevel: 'dangerous', imports: [{ module: 'os', name: 'system', safety: 'dangerous' }] }, protectAiScan: { status: 'safe', reportLink: 'javascript:alert(1)' }, other: 1 });
    expect(s.map((x) => [x.name, x.level, x.link])).toEqual([['ClamAV', 'bad', undefined], ['Pickle', 'bad', undefined], ['Protect AI', 'good', undefined]]); expect(s[1].brings).toEqual([{ name: 'os.system', level: 'bad' }]);
    expect(unsafeFiles([{ securityFileStatus: { status: 'safe' } }, { securityFileStatus: { status: 'suspicious' } }, {}])).toBe(1);
  });
  it('writes the code for another page', () => { const c = spaceCode('https://a-b.hf.space', { width: 850, height: 450, theme: 'dark', bare: true }); expect(c).toContain('src="https://a-b.hf.space/?__theme=dark&embed=true"'); expect(c).toContain('width="850"'); });
});

describe('sessions of agents', () => {
  it('reads Claude Code', () => {
    const t = readTrace(lines({ type: 'summary', summary: 'Mend the test' }, { type: 'user', timestamp: '2026-01-01T00:00:00Z', message: { role: 'user', content: 'Mend it' } }, { type: 'assistant', message: { role: 'assistant', model: 'm1', content: [{ type: 'thinking', thinking: 'Hm' }, { type: 'text', text: 'Looking' }, { type: 'tool_use', id: 'x', name: 'Bash', input: { command: 'ls' } }] } }, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', is_error: true, content: [{ type: 'text', text: 'no' }] }] } }, { type: 'file-history-snapshot' }))!;
    expect(t).toMatchObject({ from: 'Claude Code', title: 'Mend the test', model: 'm1' }); expect(t.steps.map((s) => s.kind)).toEqual(['user', 'thought', 'answer', 'tool']); expect(t.steps[3]).toMatchObject({ name: 'Bash', result: 'no', failed: true });
  });
  it('reads Codex', () => {
    const t = readTrace(lines({ type: 'session_meta', payload: { id: 'a' } }, { type: 'turn_context', payload: { model: 'm2' } }, { type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'rules' }] } }, { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'go' }] } }, { type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{"command":["ls"]}', call_id: 'c' } }, { type: 'response_item', payload: { type: 'function_call_output', call_id: 'c', output: '{"output":"a.txt","metadata":{"exit_code":0}}' } }, { type: 'event_msg', payload: { type: 'token_count' } }))!;
    expect(t).toMatchObject({ from: 'Codex', model: 'm2' }); expect(t.steps.map((s) => s.kind)).toEqual(['system', 'user', 'tool']); expect(t.steps[2]).toMatchObject({ result: 'a.txt', failed: false });
  });
  it('reads Pi, Factory Droid and the simple format', () => {
    const pi = readTrace(lines({ type: 'session', id: '1' }, { type: 'message', message: { role: 'user', content: 'hi' } }, { type: 'message', message: { role: 'assistant', content: [{ type: 'toolCall', id: 'q', name: 'read', arguments: { path: 'a' } }] } }, { type: 'message', message: { role: 'toolResult', toolCallId: 'q', content: [{ type: 'text', text: 'ok' }] } }))!;
    expect(pi.from).toBe('Pi'); expect(pi.steps[1]).toMatchObject({ kind: 'tool', name: 'read', result: 'ok' });
    expect(readTrace(lines({ type: 'session_start', title: 'T' }, { type: 'message', message: { role: 'user', content: [{ type: 'text', text: 'x' }] } }))).toMatchObject({ from: 'Factory Droid', title: 'T' });
    const sts = readTrace(lines({ type: 'session', harness: 'mine', id: '1' }, { type: 'message', message: { role: 'assistant', content: 'x', reasoningContent: 'why', timestamp: 1767225600000 } }))!;
    expect(sts.from).toBe('mine'); expect(sts.steps.map((s) => s.kind)).toEqual(['thought', 'answer']);
  });
  it('leaves other files alone', () => { expect(readTrace(lines({ question: 'a', answer: 'b' }))).toBeUndefined(); expect(readTrace('not json')).toBeUndefined(); expect(readTrace('{"a":1}')).toBeUndefined(); expect(readTrace('{"messages":[{"role":"user","content":"a"}]}')!.steps).toHaveLength(1); });
});

describe('in the app', () => {
  let b: Awaited<ReturnType<typeof backend>>;
  const host = document.createElement('div');
  let where: string[] = [];
  const draw = () => render(repoView(where) as TemplateResult, host);
  const press = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLElement>('md-filled-button, md-text-button, md-filled-tonal-button, button')].find((x) => x.textContent!.trim().endsWith(label))!.click();
  beforeAll(async () => { document.body.append(host); b = await backend(); setRerender(draw); startState(); await until(() => state.ready && state.accounts.length, 'the account'); });
  afterAll(() => b.close());
  it('shows results on the page of a model and adds one as a pull request', async () => {
    where = ['model', 'tiny/chat-7b']; draw(); await until(() => /87\.5/.test(host.textContent!), 'the result');
    press(host, 'Add a result'); await until(() => document.querySelector('#result-set'), 'the form');
    const box = document.querySelector('.sheet')!, type = async (id: string, v: string) => { const f = box.querySelector<any>(id)!; f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); };
    const set = box.querySelector<any>('#result-set'); set.value = 'tiny/questions'; set.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => /hard/.test(box.innerHTML) || box.querySelector<any>('#result-task')?.value === 'default', 'the tests of the benchmark');
    await type('#result-value', '91'); press(box, 'Add it'); await until(() => b.fake.state.commits.length, 'the pull request');
    expect(JSON.stringify(b.fake.state.commits.at(-1))).toContain('.eval_results/questions.yaml');
  });
  it('warns about a file and says what it brings in', async () => {
    where = ['dataset', 'tiny/questions', 'files', 'main', 'old']; draw(); await until(() => /warns about 1 file/.test(host.textContent!), 'the warning');
    where = ['dataset', 'tiny/questions', 'files', 'main', 'old/weights.bin']; draw(); await until(() => /os\.system/.test(host.textContent!), 'the parts');
  });
  it('reads a session from a repository', async () => {
    where = ['dataset', 'tiny/questions', 'files', 'main', 'sub/session.jsonl']; draw(); await until(() => /Read it as the session/.test(host.textContent!), 'the button');
    press(host, 'Read it as the session of an agent'); await until(() => /What time is it/.test(host.textContent!) && /get_time/.test(host.textContent!), 'the steps');
  });
});
