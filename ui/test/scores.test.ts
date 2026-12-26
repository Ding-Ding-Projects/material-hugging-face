import { describe, expect, it } from 'vitest';
import real from './scores.json';
import { bleu, byChance, cer, chrf, classes, margin, numbers, rouge, wer } from '../src/hub/scores';

const got = real.pairs.map((p) => p[0]), want = real.pairs.map((p) => p[1]);
// The numbers in scores.json come from sacreBLEU 2.5.1, rouge_score, jiwer, scikit-learn and SciPy.
describe('scores are the ones the usual programs give', () => {
  it('for text', () => {
    expect(bleu(got, want)).toBeCloseTo(real.bleu, 6); expect(chrf(got, want)).toBeCloseTo(real.chrf, 6);
    expect(rouge(got, want, 1)).toBeCloseTo(real.rouge1, 6); expect(rouge(got, want, 2)).toBeCloseTo(real.rouge2, 6); expect(rouge(got, want, 'L')).toBeCloseTo(real.rougeL, 6);
    expect(wer(got, want)).toBeCloseTo(real.wer, 6); expect(cer(got, want)).toBeCloseTo(real.cer, 6);
  });
  it('for labels and numbers', () => {
    const c = classes(real.labels.pred, real.labels.true);
    for (const k of ['accuracy', 'f1', 'precision', 'recall', 'mcc'] as const) expect(c[k], k).toBeCloseTo(real.labels[k], 6);
    const n = numbers(real.numbers.pred, real.numbers.true);
    for (const k of ['mae', 'rmse', 'pearson', 'spearman'] as const) expect(n[k], k).toBeCloseTo(real.numbers[k], 6);
  });
  it('for nothing at all', () => { expect([bleu([''], ['a']), chrf([''], ['']), wer(['a'], ['']), rouge([''], [''], 1)].every(Number.isFinite)).toBe(true); });
});
describe('how sure a share is', () => {
  it('gives the known margins', () => { const [a, b] = margin(8, 10); expect(a).toBeCloseTo(0.4902, 3); expect(b).toBeCloseTo(0.9433, 3); expect(margin(0, 0)).toEqual([0, 1]); });
  it('tells a difference from chance', () => { expect(byChance(5, 5)).toBe(1); expect(byChance(0, 6)).toBeCloseTo(0.03125, 6); expect(byChance(0, 0)).toBe(1); expect(byChance(900, 1200)).toBeLessThan(0.001); });
});
