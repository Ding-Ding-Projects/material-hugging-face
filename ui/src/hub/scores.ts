// Scores for answers, worked out on this computer. They follow the usual programs (sacreBLEU,
// rouge_score, jiwer, scikit-learn), and the tests hold them against numbers from those programs.
const counts = (l: string[]): Map<string, number> => { const m = new Map<string, number>(); for (const x of l) m.set(x, (m.get(x) ?? 0) + 1); return m; };
const grams = (l: string[], n: number): Map<string, number> => counts(Array.from({ length: Math.max(0, l.length - n + 1) }, (_, i) => l.slice(i, i + n).join('\u0001')));
const shared = (a: Map<string, number>, b: Map<string, number>): number => { let n = 0; for (const [k, v] of a) n += Math.min(v, b.get(k) ?? 0); return n; };
const sum = (l: number[]): number => l.reduce((a, b) => a + b, 0);

/** The tokens of sacreBLEU's usual way (13a). */
export function tokens13a(s: string): string[] {
  let x = s.replace(/<skipped>/g, '').replace(/-\n/g, '').replace(/\n/g, ' ');
  if (x.includes('&')) x = x.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return ` ${x} `.replace(/([{-~[-` -&(-+:-@/])/g, ' $1 ').replace(/([^0-9])([.,])/g, '$1 $2 ').replace(/([.,])([^0-9])/g, ' $1 $2').replace(/([0-9])(-)/g, '$1 $2 ').split(/\s+/).filter(Boolean);
}
export function bleu(got: string[], want: string[]): number {
  const right = [0, 0, 0, 0], all = [0, 0, 0, 0]; let a = 0, b = 0;
  got.forEach((g, i) => { const x = tokens13a(g.trimEnd()), y = tokens13a(want[i].trimEnd()); a += x.length; b += y.length; for (let n = 1; n <= 4; n++) { right[n - 1] += shared(grams(x, n), grams(y, n)); all[n - 1] += Math.max(0, x.length - n + 1); } });
  let soft = 1, logs = 0;
  for (let n = 0; n < 4; n++) { if (!all[n]) return 0; let p = (100 * right[n]) / all[n]; if (!right[n]) { soft *= 2; p = 100 / (soft * all[n]); } logs += Math.log(p); }
  return !right[0] ? 0 : (a < b ? Math.exp(1 - b / a) : 1) * Math.exp(logs / 4);
}
export function chrf(got: string[], want: string[]): number {
  let p = 0, r = 0, orders = 0;
  for (let n = 1; n <= 6; n++) {
    let m = 0, a = 0, b = 0;
    got.forEach((g, i) => { const x = [...g.replace(/\s/g, '')], y = [...want[i].replace(/\s/g, '')]; m += shared(grams(x, n), grams(y, n)); a += Math.max(0, x.length - n + 1); b += Math.max(0, y.length - n + 1); });
    if (a && b) { p += m / a; r += m / b; orders++; }
  }
  if (!orders) return 0;
  p /= orders; r /= orders;
  return p + r ? (100 * 5 * p * r) / (4 * p + r) : 0;
}
const plainWords = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
function longest(a: string[], b: string[]): number {
  let row = new Array(b.length + 1).fill(0);
  for (const x of a) { const next = [0]; b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(row[j + 1], next[j]))); row = next; }
  return row[b.length];
}
const f = (m: number, a: number, b: number): number => (m && a && b ? (2 * (m / a) * (m / b)) / (m / a + m / b) : 0);
export const rouge = (got: string[], want: string[], n: 1 | 2 | 'L'): number => (100 * sum(got.map((g, i) => { const x = plainWords(g), y = plainWords(want[i]); return n === 'L' ? f(longest(x, y), x.length, y.length) : f(shared(grams(x, n), grams(y, n)), Math.max(0, x.length - n + 1), Math.max(0, y.length - n + 1)); }))) / Math.max(1, got.length);
export function edits(a: string[], b: string[]): number {
  let row = b.map((_, j) => j + 1); row.unshift(0);
  a.forEach((x, i) => { const next = [i + 1]; b.forEach((y, j) => next.push(Math.min(row[j] + (x === y ? 0 : 1), row[j + 1] + 1, next[j] + 1))); row = next; });
  return row[b.length];
}
const rate = (cut: (s: string) => string[]) => (got: string[], want: string[]): number => (100 * sum(got.map((g, i) => edits(cut(want[i]), cut(g))))) / Math.max(1, sum(want.map((w) => cut(w).length)));
export const wer = rate((s) => s.trim().split(/\s+/).filter(Boolean)), cer = rate((s) => [...s.trim()]);
export const same = (got: string[], want: string[]): number => (100 * got.filter((g, i) => g.trim() === want[i].trim()).length) / Math.max(1, got.length);

export function classes(got: string[], want: string[]): { accuracy: number; precision: number; recall: number; f1: number; mcc: number; names: string[]; table: number[][] } {
  const names = [...new Set([...want, ...got])].sort(), at = new Map(names.map((n, i) => [n, i])), table = names.map(() => names.map(() => 0));
  got.forEach((g, i) => { table[at.get(want[i])!][at.get(g)!]++; });
  const n = got.length, right = names.map((_, i) => table[i][i]), said = names.map((_, j) => sum(table.map((r) => r[j]))), real = table.map(sum);
  const p = right.map((r, i) => (said[i] ? r / said[i] : 0)), c = right.map((r, i) => (real[i] ? r / real[i] : 0)), mean = (l: number[]) => (100 * sum(l)) / Math.max(1, l.length);
  const cov = sum(right) * n - sum(said.map((s, i) => s * real[i])), da = n * n - sum(said.map((s) => s * s)), db = n * n - sum(real.map((s) => s * s));
  return { accuracy: (100 * sum(right)) / Math.max(1, n), precision: mean(p), recall: mean(c), f1: mean(p.map((x, i) => (x + c[i] ? (2 * x * c[i]) / (x + c[i]) : 0))), mcc: da && db ? cov / Math.sqrt(da * db) : 0, names, table };
}
const pearson = (a: number[], b: number[]): number => { const x = sum(a) / a.length, y = sum(b) / b.length, t = sum(a.map((v, i) => (v - x) * (b[i] - y))), d = Math.sqrt(sum(a.map((v) => (v - x) ** 2)) * sum(b.map((v) => (v - y) ** 2))); return d ? t / d : 0; };
const ranks = (l: number[]): number[] => l.map((v) => sum(l.map((x) => (x < v ? 1 : x === v ? 0.5 : 0))) + 0.5);
export const numbers = (got: number[], want: number[]): { mae: number; rmse: number; pearson: number; spearman: number } => ({ mae: sum(got.map((g, i) => Math.abs(g - want[i]))) / got.length, rmse: Math.sqrt(sum(got.map((g, i) => (g - want[i]) ** 2)) / got.length), pearson: pearson(got, want), spearman: pearson(ranks(got), ranks(want)) });

/** Between which shares the true one lies, 95 times out of 100 (Wilson). */
export function margin(right: number, of: number): [number, number] {
  if (!of) return [0, 1];
  const z = 1.959964, p = right / of, d = 1 + (z * z) / of, mid = (p + (z * z) / (2 * of)) / d, half = (z * Math.sqrt((p * (1 - p)) / of + (z * z) / (4 * of * of))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}
/** How likely a difference at least this large is by chance alone, when both answered the same questions (exact McNemar). */
export function byChance(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB, k = Math.min(onlyA, onlyB);
  if (!n) return 1;
  let term = 0.5 ** n, all = 0;
  if (!term) { const z = Math.abs(onlyA - onlyB) / Math.sqrt(n); return Math.min(1, 2 * Math.exp(-(z * z) / 2)); }
  for (let i = 0; i <= k; i++) { all += term; term = (term * (n - i)) / (i + 1); }
  return Math.min(1, 2 * all);
}
