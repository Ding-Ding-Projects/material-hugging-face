// The glass lets colour through, so the words are measured against what they can really lie on: a pane
// over the bare page and over each light at its brightest, for every shipped colour, by day and night.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { rolesFor, SEEDS } from '../src/roles';
import { dressed, glassFor, middle } from '../src/glass';
import { SHAPES, shapeClip } from '../src/shapes';
import { sanitize } from '../src/settings';

type Rgba = [number, number, number, number];
const read = (v: string): Rgba => {
  if (v === 'transparent') return [0, 0, 0, 0];
  if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)).concat(1) as Rgba;
  const n = v.match(/[\d.]+/g)!.map(Number);
  return [n[0], n[1], n[2], n[3] ?? 1];
};
const over = (a: Rgba, b: Rgba): Rgba => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1) as Rgba;
const bright = (c: Rgba) => { const [r, g, b] = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: Rgba, b: Rgba) => { const [x, y] = [bright(a), bright(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

describe('words on glass', () => {
  for (const seed of [...SEEDS.map((s) => s.hex), '#777777', '#00ff00', '#ff00aa']) for (const dark of [false, true]) for (const glass of ['full', 'light', 'solid'] as const) {
    it(`can be read: ${seed}, ${dark ? 'dark' : 'light'}, ${glass}`, () => {
      const r = dressed(rolesFor(seed, dark), glass), bad: string[] = [];
      const page = read(r.bg), grounds = [page, ...['l1', 'l2', 'l3', 'l4'].map((l) => over(read((r as any)[l]), page))];
      const check = (word: string, ground: Rgba, need: number, where: string) => { const c = contrast(over(read((r as any)[word]), ground), ground); if (c < need) bad.push(`${word} on ${where}: ${c.toFixed(2)}`); };
      grounds.forEach((g, i) => {
        const pane = over(read(r.s1), g), row = over(read(r.s2), pane), chip = over(read(r.s3), row);
        check('on', g, 4.5, `light ${i}`); check('on2', g, 4.5, `light ${i}`);
        for (const [name, ground] of [['pane', pane], ['row', row], ['chip', chip]] as const) check('on', ground, 4.5, `${name} ${i}`);
        check('on2', pane, 4.5, `pane ${i}`); check('on2', row, 4.5, `row ${i}`); check('p', pane, 4.5, `pane ${i}`); check('p', row, 3, `row ${i}`);
        check('on', over(read(r.pop), g), 4.5, `pop ${i}`);
      });
      for (const [a, b] of [['onp', 'p'], ['onpc', 'pc'], ['onsc', 'sc'], ['ontc', 'tc'], ['onec', 'ec'], ['onx', 'x'], ['o0', 'e']]) check(a, read((r as any)[b]), 4.5, b);
      expect(bad).toEqual([]);
    });
  }
});

describe('how much glass', () => {
  it('follows the person first, and thins by itself only for a reason', () => {
    expect(glassFor({ glass: 'auto', contrast: false })).toBe('full');
    expect(glassFor({ glass: 'light', contrast: false })).toBe('light');
    expect(glassFor({ glass: 'full', contrast: true })).toBe('solid');
    expect(middle([16, 16, 400, 17, 16])).toBe(16);
  });
  it('gives a person who never chose a colour the new one, and keeps a chosen one', () => {
    expect(sanitize({ seedColor: '#ffc53d' }).seedColor).toBe('#2b6bff');
    expect(sanitize({ seedColor: '#ffc53d', glass: 'auto' }).seedColor).toBe('#ffc53d');
    expect(sanitize({ seedColor: '#386a20' }).seedColor).toBe('#386a20');
  });
});

describe('shapes', () => {
  it('all have the same number of corners, so any can turn into any other', () => {
    expect(new Set(SHAPES.map((s) => shapeClip(s).split(',').length)).size).toBe(1);
  });
  it('are only named where they exist', () => {
    const css = readFileSync(resolve(__dirname, '../src/styles/glass.css'), 'utf8');
    for (const [, name] of css.matchAll(/--shape-([a-z]+)/g)) expect(SHAPES).toContain(name);
  });
});
