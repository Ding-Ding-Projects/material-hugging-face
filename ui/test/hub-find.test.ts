import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'lit';
import { backend, until } from './hub-backend';
import { get } from '../src/hub/api';
import { browseView, paramsOf } from '../src/hub/browse';
import { findModels, repoIn, score, spelt, understand } from '../src/hub/find';
import { fromWeb, isWeb } from '../src/hub/format';
import { setRerender } from '../src/load';

describe('what a person types when looking for a model', () => {
  it('knows a repository from its address, a command or its name', () => {
    for (const t of ['https://huggingface.co/Qwen/Qwen3-8B', 'huggingface.co/Qwen/Qwen3-8B/tree/main', 'hf.co/Qwen/Qwen3-8B', 'ollama run hf.co/Qwen/Qwen3-8B:Q4_K_M', ' Qwen/Qwen3-8B ']) expect(repoIn(t), t).toBe('Qwen/Qwen3-8B');
    for (const t of ['qwen3 8b', 'https://huggingface.co/datasets/a/b', 'https://example.com/a/b', 'qwen/']) expect(repoIn(t), t).toBeUndefined();
  });
  it('reads a wrong letter before a hyphen, and the address of a model without an owner', () => {
    expect(understand('Qwne3.5-9B')).toMatchObject({ words: 'qwen3.5-9b', read: ['qwen3.5-9b'] }); expect(understand('mistrl-7b-instruct').words).toBe('mistral-7b-instruct'); for (const w of ['stable-diffusion', 'text-generation-7b', 'qwen3-8b']) expect(understand(w).read, w).toEqual([]);
    for (const t of ['https://huggingface.co/gpt2', 'huggingface.co/gpt2', 'www.huggingface.co/gpt2/']) { expect(repoIn(t), t).toBeUndefined(); expect(understand(t, true).words).toBe('gpt2'); } expect(understand('huggingface.co/models').words).not.toBe('models');
  });
  it('says the size in the name when the files count something else', () => {
    expect(paramsOf({ id: 'Qwen/Qwen4-35B-A3B', safetensors: { total: 56e9 } })).toBe(35e9); expect(paramsOf({ id: 'Qwen/Qwen3-8B', safetensors: { total: 8.19e9 } })).toBe(8.19e9); expect(paramsOf({ id: 'x/tea-4bit', safetensors: { total: 2e9 } })).toBe(2e9); expect(paramsOf({ id: 'mistralai/Mixtral-8x7B-v0.1', safetensors: { total: 46.7e9 } })).toBe(46.7e9); expect(paramsOf({ id: 'x/a-3B' })).toBeUndefined();
  });
  it('reads plain words, sizes and a wrong letter', () => {
    expect(understand('small chat model')).toMatchObject({ words: '', task: 'text-generation', max: 4e9 });
    expect(understand('best model for translation')).toMatchObject({ words: '', task: 'translation' });
    expect(understand('quen 3 8b')).toMatchObject({ words: 'qwen 3 8b', read: ['qwen'] }); expect(understand('mistal under7b')).toMatchObject({ words: 'mistral', max: 7e9 });
    expect(understand('text to speech')).toMatchObject({ words: '', task: 'text-to-speech' }); expect(understand('image generator')).toMatchObject({ words: '', task: 'text-to-image' });
    expect(understand('meta-llama/')).toMatchObject({ author: 'meta-llama', words: '' });
    for (const w of ['qwen3', 'llama', 'gemma', 'phi', 'painter', 'instruct', 'turbo']) expect(spelt(w), w).toBeUndefined(); expect(spelt('deepsek')).toBe('deepseek');
  });
  it('puts the one that was meant first, and names nobody asked for last', () => {
    const order = (q: string, l: [string, number][]) => [...l].sort((a, b) => score(b[0], q, b[1]) - score(a[0], q, a[1])).map((x) => x[0]);
    expect(order('qwen3 8b', [['Qwen/Qwen3-VL-8B-Instruct-GGUF', 3211187], ['someone/Qwen3-8B-uncensored', 900000], ['Qwen/Qwen3-8B', 4455960], ['Qwen/Qwen3-8B-GGUF', 1433243]]).slice(0, 2)).toEqual(['Qwen/Qwen3-8B', 'Qwen/Qwen3-8B-GGUF']);
    expect(order('llama 3.1 8b', [['x/my-llama-3.1-8b-test', 3], ['meta-llama/Llama-3.1-8B-Instruct', 3265744]])[0]).toBe('meta-llama/Llama-3.1-8B-Instruct');
  });
});
describe('an address without https:// in front', () => {
  it('means the same as with it', () => {
    for (const p of ['Qwen/Qwen3-0.6B', 'datasets/a/b', 'gpt2', 'papers/1234.5678', '']) for (const host of ['huggingface.co', 'www.huggingface.co', 'hf.co']) expect(fromWeb(`${host}/${p}`), `${host}/${p}`).toBe(fromWeb(`https://huggingface.co/${p}`));
    expect(fromWeb('Qwen/Qwen3-0.6B')).toBe('#/repo/model/Qwen%2FQwen3-0.6B'); expect(isWeb('huggingface.community/a')).toBe(false);
  });
});
describe('a window that closes while something is typed', () => {
  it('is not held open in the desktop app, and the text is there at the next start', async () => {
    vi.resetModules(); (globalThis as any).materialHuggingFace ??= {}; const { drafts } = await import('../src/drafts'), root = document.createElement('div'); document.body.append(root); root.innerHTML = '<label><span>Note</span><textarea></textarea></label>'; drafts.start(root); drafts.sync(root);
    const box = root.querySelector('textarea')!; box.dispatchEvent(new Event('focusin', { bubbles: true })); box.value = 'half a thought'; box.dispatchEvent(new Event('input', { bubbles: true }));
    const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); expect(e.defaultPrevented).toBe(false);
    vi.resetModules(); const next = (await import('../src/drafts')).drafts; root.innerHTML = '<label><span>Note</span><textarea></textarea></label>'; next.start(root); next.sync(root); expect(root.querySelector('textarea')!.value).toBe('half a thought'); root.remove();
  });
});
describe('searching on the page', () => {
  let b: Awaited<ReturnType<typeof backend>>; const box = document.createElement('div');
  beforeAll(async () => { b = await backend(); setRerender(() => render(browseView(['models']), box)); render(browseView(['models']), box); await until(() => box.querySelectorAll('.h-repo').length > 3, 'the list'); });
  afterAll(() => b.close());
  const type = (v: string) => { const i = box.querySelector<HTMLInputElement>('#hub-search')!; i.value = v; i.dispatchEvent(new Event('input')); };
  it('shows how large each model is, which Hugging Face only tells when asked', () => { expect(box.querySelector('.h-repo')!.textContent).toMatch(/parameters/); });
  it('finds by a pasted address, by words in another order and by nothing at all', async () => {
    type('https://huggingface.co/tiny/gated-13b'); await until(() => box.querySelectorAll('.h-repo').length === 1, 'one'); expect(box.querySelector('.h-repo')!.textContent).toContain('tiny/gated-13b');
    type('7b chat'); await until(() => box.querySelector('.h-repo')?.textContent?.includes('tiny/chat-7b') && box.querySelectorAll('.h-repo').length === 2, 'both');
    type(''); await until(() => box.querySelectorAll('.h-repo').length > 3, 'all again');
  });
  it('is not content with names that only begin with the same letters', async () => {
    const all = [...['a', 'b', 'c'].map((x) => ({ id: `quentin/${x}-3-8b`, downloads: 500 })), { id: 'Qwen/Qwen3-8B', downloads: 9e6 }];
    const r = await findModels('quen 3 8b', {}, (async (_o: string, v: any) => all.filter((m) => v.search.toLowerCase().split(' ').every((w: string) => m.id.toLowerCase().includes(w)))) as any); expect(r.items[0].id).toBe('Qwen/Qwen3-8B'); expect(r.read).toEqual(['qwen']);
  });
  it('falls back to what the words mean when no name holds them', async () => { const r = await findModels('small painter model', {}, get); expect(r.items.map((x) => x.id)).toContain('tiny/painter'); });
});
