import { describe, expect, it } from 'vitest';
import { behind, fromPlain, nextRuns } from '../src/hub/cron';
import { javascript, python } from '../src/hub/infer-code';
import { prices } from '../src/hub/compute';
const from = Date.UTC(2026, 11, 26, 8, 30, 20), iso = (l?: number[]) => l?.map((x) => new Date(x).toISOString().slice(0, 16));
describe('the clock of a schedule', () => {
  it('works out the next times', () => {
    expect(iso(nextRuns('0 9 * * 1', 3, from))).toEqual(['2026-12-28T09:00', '2027-01-04T09:00', '2027-01-11T09:00']);
    expect(iso(nextRuns('@hourly', 2, from))).toEqual(['2026-12-26T09:00', '2026-12-26T10:00']);
    expect(iso(nextRuns('*/20 8 * * *', 2, from))).toEqual(['2026-12-26T08:40', '2026-12-27T08:00']);
    expect(iso(nextRuns('0 0 29 2 *', 1, from))).toEqual(['2028-02-29T00:00']);
    expect(iso(nextRuns('0 0 1 * 0', 2, from))).toEqual(['2026-12-27T00:00', '2027-01-01T00:00']);
    expect(iso(nextRuns('0 0 * * 7', 1, from))).toEqual(['2026-12-27T00:00']);
  });
  it('says no to what cannot be read, and nothing to what never comes', () => {
    for (const bad of ['', '0 9 * *', '61 * * * *', 'a b c d e', '*/0 * * * *', '5-2 * * * *']) expect(nextRuns(bad)).toBeUndefined();
    expect(nextRuns('0 0 31 2 *', 1, from)).toEqual([]);
  });
  it('turns plain words into UTC, over midnight too', () => {
    expect(fromPlain('day', '09:00', 1, 300)).toBe('0 14 * * *');
    expect(fromPlain('week', '22:15', 6, 300)).toBe('15 3 * * 0');
    expect(fromPlain('week', '01:00', 0, -480)).toBe('0 17 * * 6');
    expect(fromPlain('hour', '09:20', 1, 300)).toBe('20 * * * *');
    expect(fromPlain('month', '22:00', 28, 300)).toBe('0 3 28 * *');
    expect(behind('America/Toronto', from)).toBe(300); expect(behind('America/Toronto', from + 35_000)).toBe(300); expect(behind('Asia/Hong_Kong', from)).toBe(-480);
  });
});
describe('a request as code', () => {
  it('carries what the form holds', () => {
    const a = { task: 'text-to-image', model: 'tiny/painter', provider: 'auto', values: { prompt: 'A "red" boat', width: '1024', seed: '' } };
    expect(python(a)).toContain('client.text_to_image(\n    "A \\"red\\" boat",\n    width=1024,\n    model="tiny/painter",\n)');
    expect(javascript(a)).toContain("client.textToImage({"); expect(javascript(a)).toContain('parameters: { width: 1024 }'); expect(javascript(a)).not.toContain('seed');
    expect(python({ ...a, task: 'zero-shot-classification', values: { text: 'x', labels: 'a\n\nb', multi_label: true } })).toContain('candidate_labels=["a", "b"],\n    multi_label=True');
  });
});
it('finds prices wherever the answer keeps them', () => { expect(prices({ vendors: [{ regions: [{ computes: [{ instanceType: 'a', instanceSize: 'x1', pricePerHour: 2 }] }] }] }).get('a x1')).toBe(2); expect(prices({ error: 'x' }).size).toBe(0); });
