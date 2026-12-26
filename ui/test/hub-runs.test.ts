import { describe, expect, it } from 'vitest';
import { curves } from '../src/hub/runs';
import { scale } from '../src/hub/lines';

describe('training curves', () => {
  it('lays runs with different steps over each other and leaves gaps where nothing was measured', () => {
    const c = curves([{ key: 'a', name: 'a', slot: 2, rows: [{ step: 0, loss: 2 }, { step: 10, loss: 1, note: 'x' }, { step: 5, timestamp: 'z' }] }, { key: 'b', name: 'b', slot: 0, rows: [{ step: 5, loss: 3, acc: 0.5 }] }], 0);
    expect(c.map((x) => x.metric)).toEqual(['acc', 'loss']);
    expect(c[1].steps).toEqual(['0', '5', '10']); expect(c[1].list).toEqual([{ name: 'a', slot: 2, values: [2, undefined, 1] }, { name: 'b', slot: 0, values: [undefined, 3, undefined] }]);
    expect(c[0].list.map((l) => l.name)).toEqual(['b']);
  });
  it('smooths from the first value on and skips what is no number', () => { expect(curves([{ key: 'a', name: 'a', slot: 0, rows: [{ step: 0, l: 4 }, { step: 1, l: NaN }, { step: 2, l: 0 }] }], 0.5)[0].list[0].values).toEqual([4, undefined, 2]); });
  it('fits the scale to the values', () => { expect(scale([0.41, 2.3], false)).toEqual([0, 3]); expect(scale([90, 97], false)).toEqual([90, 97.5]); expect(scale([5, 5], false)[1]).toBeGreaterThan(5); expect(scale([], false)).toEqual([0, 1]); expect(scale([3, 7], true)).toEqual([0, 10]); });
});
