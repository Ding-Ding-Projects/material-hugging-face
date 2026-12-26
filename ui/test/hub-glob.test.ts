import { expect, it } from 'vitest';
import { globTest, sift } from '../src/hub/glob';
import { yearOf } from '../src/hub/paper';
it('reads patterns the way the libraries do', () => {
  const l = ['a.png', 'images/b.png', 'x.tmp', 'deep/y.tmp', '.DS_Store', 'a+b.txt'].map((path) => ({ path })), left = (o: string, n: string) => sift(l, o, n).map((x) => x.path);
  expect(left('*.png', '')).toEqual(['a.png', 'images/b.png']); expect(left('', '*.tmp, .DS_Store')).toEqual(['a.png', 'images/b.png', 'a+b.txt']); expect(left('*.png', 'images/')).toEqual(['a.png']); expect(left('', '[')).toHaveLength(6);
  expect(globTest('a+b.t?t')('a+b.txt')).toBe(true); expect(globTest('[!a].png')('b.png')).toBe(true); expect(globTest('*.png')('a.pngx')).toBe(false);
});
it('lays a year out in whole weeks that end today', () => {
  const now = Date.UTC(2026, 11, 26, 9), y = yearOf(['2026-12-26T01:00:00Z', '2026-12-26', '2020-01-01', ''], now);
  expect(y.at(-1)).toEqual({ day: '2026-12-26', n: 2 }); expect(new Date(y[0].day).getUTCDay()).toBe(0); expect(y.reduce((a, d) => a + d.n, 0)).toBe(2);
});
