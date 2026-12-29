import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render } from 'lit';
import { backend, until } from './hub-backend';
import { get } from '../src/hub/api';
import { browseView } from '../src/hub/browse';
import { findModels, repoIn, score, spelt, understand } from '../src/hub/find';
import { setRerender } from '../src/load';

describe('what a person types when looking for a model', () => {
  it('knows a repository from its address, a command or its name', () => {
    for (const t of ['https://huggingface.co/Qwen/Qwen3-8B', 'huggingface.co/Qwen/Qwen3-8B/tree/main', 'hf.co/Qwen/Qwen3-8B', 'ollama run hf.co/Qwen/Qwen3-8B:Q4_K_M', ' Qwen/Qwen3-8B ']) expect(repoIn(t), t).toBe('Qwen/Qwen3-8B');
    for (const t of ['qwen3 8b', 'https://huggingface.co/datasets/a/b', 'https://example.com/a/b', 'qwen/']) expect(repoIn(t), t).toBeUndefined();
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
