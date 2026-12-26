// Scores for answers you already have, against the ones that were wanted.
import { nothing, TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { html, say } from '../words';
import { btn, chip, icon } from '../c';
import { redraw } from '../load';
import { exportData } from '../exports';
import { card } from '../views/parts';
import { fail } from './form';
import { readTable, shown } from './rows';
import { bleu, cer, chrf, classes, numbers, rouge, same, wer } from './scores';

type Kind = 'text' | 'labels' | 'numbers';
let got = '', want = '', kind: Kind = 'text';
const lines = (s: string) => { const l = s.replace(/\r\n?/g, '\n').split('\n'); while (l.length && !l.at(-1)!.trim()) l.pop(); return l; };

/** Each score with what it means, for as many pairs as there are lines in both. */
export function scoreAll(a: string[], b: string[], k: Kind): { name: string; value: number; about: string; best: string }[] {
  if (k === 'labels') { const c = classes(a.map((x) => x.trim()), b.map((x) => x.trim())); return [{ name: say('Accuracy'), value: c.accuracy, about: say('How many are right'), best: '100' }, { name: 'F1', value: c.f1, about: say('Precision and recall together, every label counted the same'), best: '100' }, { name: say('Precision'), value: c.precision, about: say('Of what was called a label, how much was'), best: '100' }, { name: say('Recall'), value: c.recall, about: say('Of what is a label, how much was found'), best: '100' }, { name: 'MCC', value: c.mcc, about: say('Agreement beyond chance'), best: '1' }]; }
  if (k === 'numbers') { const x = a.map(Number), y = b.map(Number), bad = [...x, ...y].some((n) => !Number.isFinite(n)); if (bad) throw new Error(say('Every line must be a number.')); const n = numbers(x, y); return [{ name: 'MAE', value: n.mae, about: say('How far off, on average'), best: '0' }, { name: 'RMSE', value: n.rmse, about: say('The same, with large mistakes counted more'), best: '0' }, { name: 'Pearson', value: n.pearson, about: say('Whether they rise and fall together'), best: '1' }, { name: 'Spearman', value: n.spearman, about: say('Whether they are in the same order'), best: '1' }]; }
  return [{ name: say('Exactly right'), value: same(a, b), about: say('The same, letter for letter'), best: '100' }, { name: 'BLEU', value: bleu(a, b), about: say('Runs of words in common, for translations'), best: '100' }, { name: 'chrF', value: chrf(a, b), about: say('Runs of letters in common, fairer to languages with long words'), best: '100' }, { name: 'ROUGE-1', value: rouge(a, b, 1), about: say('Words in common, for summaries'), best: '100' }, { name: 'ROUGE-2', value: rouge(a, b, 2), about: say('Pairs of words in common'), best: '100' }, { name: 'ROUGE-L', value: rouge(a, b, 'L'), about: say('The longest run in the same order'), best: '100' }, { name: 'WER', value: wer(a, b), about: say('Wrong words for each 100, for speech'), best: '0' }, { name: 'CER', value: cer(a, b), about: say('Wrong letters for each 100'), best: '0' }];
}
export function scoreTextPart(): TemplateResult {
  const a = lines(got), b = lines(want), fits = a.length > 0 && a.length === b.length;
  let l: ReturnType<typeof scoreAll> = [], error = '';
  if (fits) try { l = scoreAll(a, b, kind); } catch (e) { error = (e as Error).message; }
  const c = kind === 'labels' && fits ? classes(a.map((x) => x.trim()), b.map((x) => x.trim())) : undefined;
  const box = (label: string, v: string, put: (x: string) => void, id: string) => html`<label class="h-side"><strong>${label}</strong><textarea class="h-editor small" id=${id} rows="9" .value=${live(v)} @input=${(e: Event) => { put((e.target as HTMLTextAreaElement).value); redraw(); }}></textarea></label>`;
  const file = async (f?: File) => { if (!f) return; try { const x = readTable(f.name, await f.text()), at = (r: RegExp, n: number) => { const i = x.columns.findIndex((y) => r.test(y)); return i < 0 ? n : i; }, p = at(/^(prediction|pred|output|answer|hypothesis|got|generated)s?$/i, 0), q = at(/^(reference|target|label|wanted|expected|truth|gold)s?$/i, 1), one = (v: unknown) => shown(v).replace(/\s*\n\s*/g, ' '); got = x.rows.map((r) => one(r.cells[p])).join('\n'); want = x.rows.map((r) => one(r.cells[q])).join('\n'); redraw(); } catch (e) { fail(e); } };
  return html`<p class="muted">${say('Compare what a model wrote with what was wanted, line by line. It is all worked out on this computer.')}</p>
    <div class="row wrap h-chips" role="group" aria-label=${say('Kind')}>${([['text', say('Texts')], ['labels', say('Labels')], ['numbers', say('Numbers')]] as [Kind, string][]).map(([k, x]) => chip(x, kind === k, () => { kind = k; redraw(); }))}<label class="h-pill">${icon('upload_file')}${say('Choose a CSV or JSON Lines file')}<input type="file" accept=".csv,.tsv,.jsonl,.ndjson" hidden @change=${(e: Event) => { const x = e.target as HTMLInputElement; void file(x.files?.[0]); x.value = ''; }}></label></div>
    ${card(html`<div class="h-two">${box(say('What the model wrote, one on each line'), got, (v) => { got = v; }, 'score-got')}${box(say('What was wanted, one on each line'), want, (v) => { want = v; }, 'score-want')}</div>${!fits && (a.length || b.length) ? html`<p class="h-error" role="status">${say`${a.length} lines on one side and ${b.length} on the other. They must be the same.`}</p>` : nothing}${error ? html`<p class="h-error" role="alert">${error}</p>` : nothing}`)}
    ${l.length ? card(html`<div class="row sb wrap"><h2>${say`Scores of ${a.length} lines`}</h2>${btn(say('Export'), () => exportData('scores', l.map(({ name, value }) => ({ name, value }))), { kind: 'text', icon: 'download' })}</div><div class="h-table"><table><thead><tr><th>${say('Score')}</th><th></th><th>${say('What it says')}</th><th>${say('Best')}</th></tr></thead><tbody>${l.map((x) => html`<tr><th scope="row">${x.name}</th><td><strong>${x.value.toFixed(2)}</strong></td><td>${x.about}</td><td>${x.best}</td></tr>`)}</tbody></table></div>`) : nothing}
    ${c && c.names.length <= 30 ? card(html`<h2>${say('What was taken for what')}</h2><div class="h-table"><table><thead><tr><th>${say('Wanted')} \\ ${say('Said')}</th>${c.names.map((n) => html`<th scope="col">${n}</th>`)}</tr></thead><tbody>${c.table.map((r, i) => { const top = Math.max(1, ...r); return html`<tr><th scope="row">${c.names[i]}</th>${r.map((v) => html`<td style="background:color-mix(in srgb, var(--k3) ${Math.round((v / top) * 45)}%, transparent)">${v}</td>`)}</tr>`; })}</tbody></table></div>`) : nothing}`;
}
