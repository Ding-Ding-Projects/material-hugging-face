import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render } from 'lit';
import { backend, until } from './hub-backend';
import { about, onlyHelper, openDownload, quickButtons, suggest } from '../src/hub/download-sheet';
import { browseView } from '../src/hub/browse';
import { setRerender } from '../src/load';
import { startState, state } from '../src/hub/state';
import { variants } from '../../desktop/src/hf/variants.mjs';

describe('downloading from a listing', () => {
  let b: Awaited<ReturnType<typeof backend>>; const box = document.createElement('div'); document.body.append(box);
  const sheet = () => document.querySelector<HTMLElement>('.sheet.wide')!, rows = () => [...sheet().querySelectorAll('.h-pickrow')].map((r) => r.querySelector('strong')!.textContent);
  beforeAll(async () => { b = await backend(); setRerender(() => render(browseView(['models']), box)); startState(); render(browseView(['models']), box); await until(() => box.querySelectorAll('.h-repo').length > 3, 'the list'); });
  afterAll(() => { b.close(); box.remove(); });
  it('a helper file that was taken for the model before does not count as the model', () => {
    const d = (...paths: string[]) => ({ type: 'model', files: paths.map((path) => ({ path })) }); expect(onlyHelper(d('MTP/dflash-q-Q8_0.gguf', 'mmproj-F16.gguf'))).toBe(true); expect(onlyHelper(d('q-Q4_K_M.gguf'))).toBe(false); expect(onlyHelper(d('model.safetensors'))).toBe(false);
    const l = variants([{ path: 'q-Q4_K_M.gguf', size: 5e9 }, { path: 'mtp-q-Q8_0.gguf', size: 2e8 }]); expect(suggest(l, { room: 9e9 } as any)!.first).toBe('q-Q4_K_M.gguf'); expect(about(l[1])).toMatch(/does not answer by itself/);
  });
  it('has one press on every row, which takes one version and not every file twice', async () => {
    expect(box.querySelectorAll('.h-repo .h-quicks').length).toBe(box.querySelectorAll('.h-repo').length);
    const row = [...box.querySelectorAll('.h-repo')].find((x) => x.getAttribute('data-key') === 'model/tiny/chat-7b-GGUF')!;
    row.querySelector<HTMLElement>('[aria-label^="Quick download"], [label^="Quick download"]')!.click();
    await until(() => state.downloads[0]?.state === 'done', 'the download'); const l = await b.hub.downloads.list(); expect(l).toHaveLength(1); expect(l[0].total).toBeLessThan(500_000); expect(l[0].total).toBeGreaterThan(400_000); // the two parts of one version
    await until(() => row.querySelector('[aria-label^="Downloaded"], [label^="Downloaded"]'), 'the mark on the row');
  });
  it('lets a person pick the version, says which suits this computer, and downloads just that', async () => {
    openDownload('model', 'tiny/chat-7b-GGUF'); await until(() => sheet()?.querySelectorAll('.h-pickrow').length === 4, 'the versions');
    expect(rows()).toEqual(['Q2_K', 'Q4_K_M', 'Q8_0', 'Everything']); expect(sheet().querySelector('.h-pickrow.on')!.textContent).toContain('Suggested');
    sheet().querySelector<HTMLInputElement>('.h-pickrow[data-key="chat-7b-Q4_K_M.gguf"] input')!.dispatchEvent(new Event('change')); expect(sheet().querySelector('[role=status]')!.textContent).toContain('Q4_K_M');
    [...sheet().querySelectorAll<HTMLElement>('md-filled-button')].at(-1)!.click(); await until(() => state.downloads.length === 2, 'the second'); expect((await b.hub.downloads.list())[0].total).toBe(160_004);
  });
  it('offers the other sizes of the same model and the packed versions, and changes to them', async () => {
    openDownload('model', 'tiny/chat-7b'); await until(() => /chat-7b-GGUF/.test(sheet()?.querySelector('.h-packed')?.textContent ?? ''), 'the packed ones'); expect(rows()).toEqual(['Safetensors', 'Everything']);
    const packed = sheet().querySelector('.h-packed')!; expect(packed.hasAttribute('open')).toBe(true); expect(packed.textContent).toContain('cannot run it'); expect(packed.compareDocumentPosition(sheet().querySelector('.h-pickrows')!) & Node.DOCUMENT_POSITION_FOLLOWING, 'before the unpacked one').toBeTruthy();
    await until(() => sheet().querySelectorAll('.h-size').length > 1, 'the sizes'); expect(sheet().querySelector('.h-size.on')!.textContent).toBe('7B');
    [...sheet().querySelectorAll<HTMLElement>('.h-size')].find((x) => x.textContent === '13B')!.click(); await until(() => /Download tiny\/chat-13b/.test(sheet().textContent!), 'the larger one');
    sheet().querySelector<HTMLElement>('.sheet-close')!.click();
  });
  it('explains each packing and suggests by the memory that is there', () => {
    const l = variants([{ path: 'm-Q4_K_M.gguf', size: 5e9 }, { path: 'm-Q8_0.gguf', size: 9e9 }, { path: 'm-Q2_K.gguf', size: 3e9 }]);
    expect(suggest(l, { room: 6e9 } as any)!.quant).toBe('Q4_K_M'); expect(suggest(l, { room: 4e9 } as any)!.quant).toBe('Q2_K'); for (const v of l) expect(about(v)).toBeTruthy();
    const r = document.createElement('div'); render(quickButtons('model', 'a/b'), r); expect(r.querySelectorAll('.h-quicks > *').length).toBe(2);
  });
});
