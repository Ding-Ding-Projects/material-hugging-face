// Every design board is tied to the screen that follows it, so a new board or a lost screen shows here.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render, TemplateResult } from 'lit';
import { viewFor } from '../src/shell';

const root = resolve(__dirname, '../..'), read = (p: string) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
interface Entry { title: string; screen: string; width: number; height: number; look: string; differs?: string }
const list = read('docs/design-parity.json').boards as Record<string, Entry>, boards = read('design/canvas.json').boards as Record<string, { title: string; w: number; h: number }>;

describe('the designs and the screens', () => {
  it('has every board once, with the title and size it has now', () => {
    const drawn = readdirSync(resolve(root, 'design/boards')).filter((f) => f.endsWith('.dc.html')).sort();
    expect(Object.keys(boards).sort()).toEqual(drawn);
    expect(Object.keys(list).map((k) => `${k}.dc.html`).sort()).toEqual(drawn);
    for (const [k, b] of Object.entries(boards)) expect(list[k.replace('.dc.html', '')], k).toMatchObject({ title: b.title, width: b.w, height: b.h });
  });
  it('names a screen that is there for each', () => {
    const el = document.createElement('div');
    for (const [k, e] of Object.entries(list)) {
      const [name, ...params] = e.screen.split('/').map(decodeURIComponent);
      render(viewFor({ name, params, raw: e.screen } as never) as TemplateResult, el);
      expect(el.textContent, `${k}: ${e.screen}`).not.toContain('That page does not exist');
      expect(['modern', 'plain'], k).toContain(e.look);
      if (e.differs !== undefined) expect(e.differs.length, k).toBeGreaterThan(20);
    }
  });
});

it('every drawing of a design is a well formed picture', () => {
  const dir = resolve(root, 'design/preview'), bad = readdirSync(dir).filter((f) => f.endsWith('.svg') && new DOMParser().parseFromString(readFileSync(resolve(dir, f), 'utf8'), 'image/svg+xml').querySelector('parsererror')); expect(bad).toEqual([]);
});
