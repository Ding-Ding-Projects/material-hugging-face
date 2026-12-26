// Results of a model on official benchmarks: shown on its page, and written the way Hugging Face
// reads them, one small file for each benchmark in the folder .eval_results of the model.
import { nothing, TemplateResult } from 'lit';
import { parse, stringify } from 'yaml';
import { html, say } from '../words';
import { btn, icon, progress, select, textField, toggle } from '../c';
import { load, refresh } from '../load';
import { openModal } from '../modal';
import { t } from '../i18n';
import { card, when } from '../views/parts';
import { get } from './api';
import { at } from './format';
import { readText } from './files';
import { send } from './upload';
import { me, namespaces } from './state';

export interface Result { dataset: { id: string; task_id?: string; revision?: string }; value: number | string; verifyToken?: string; date?: string; source?: { url: string; name?: string; user?: string; org?: string }; notes?: string }
interface Shown { r: Result; pr?: number; checked: boolean }
/** Reads what Hugging Face answers, where each result may be wrapped with the file it came from. */
export const readResults = (list: any): Shown[] => (Array.isArray(list) ? list : []).filter((x) => x && !x.error).map((x) => ({ r: (x.data ?? x) as Result, pr: x.pullRequest ?? x.pull_request ?? undefined, checked: x.verified === true })).filter((x) => x.r.dataset?.id && x.r.value !== undefined);

/** Puts one result into the text of a file: in place of the same test, or after the others. */
export function putResult(text: string, r: Result): string {
  let have: Result[] = [];
  if (text.trim()) { const p = parse(text); if (!Array.isArray(p)) throw new Error(say('The file with the results is not a list, so nothing was changed.')); have = p; }
  const same = have.findIndex((x) => x.dataset?.id === r.dataset.id && (x.dataset.task_id ?? '') === (r.dataset.task_id ?? '') && (x.notes ?? '') === (r.notes ?? ''));
  if (same >= 0) have[same] = r; else have.push(r);
  return stringify(have, { lineWidth: 0 });
}
export const resultPath = (dataset: string): string => `.eval_results/${dataset.split('/').pop()!.toLowerCase().replace(/[^\w.-]+/g, '-')}.yaml`;

export function addResult(model: string): void {
  let dataset = '', task = '', value = '', date = new Date().toISOString().slice(0, 10), url = '', name = '', notes = '', busy = false, error = '';
  let pr = !namespaces().includes(model.split('/')[0]);
  const tasks = new Map<string, string[]>();
  let list: any[] | undefined;
  const modal = openModal((m) => {
    const pick = async (v: string) => {
      dataset = v; task = ''; m.redraw();
      if (!v || tasks.has(v)) { task = tasks.get(v)?.[0] ?? ''; m.redraw(); return; }
      try { const x = parse((await readText('dataset', v, 'main', 'eval.yaml')).text); tasks.set(v, (x?.tasks ?? []).map((y: any) => String(y.id)).filter(Boolean)); } catch { tasks.set(v, []); }
      if (dataset === v) { task = tasks.get(v)![0] ?? ''; m.redraw(); }
    };
    const why = !dataset ? say('Choose the benchmark') : !task.trim() ? say('Say which test of it') : value === '' || !Number.isFinite(Number(value)) ? say('Write the score as a number') : url && !/^https:\/\//.test(url) ? say('The address starts with https://') : '';
    const go = async () => {
      busy = true; error = ''; m.redraw();
      try {
        const path = resultPath(dataset), old = await readText('model', model, 'main', path).then((x) => x.text, (e) => { if (e.status === 404) return ''; throw e; });
        const text = putResult(old, { dataset: { id: dataset, task_id: task.trim() }, value: Number(value), ...(date ? { date } : {}), ...(url ? { source: { url, ...(name ? { name } : {}) } } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}) });
        if (await send('model', model, { title: `Add result on ${dataset}`, pr, ops: [{ add: path, text }] })) { m.close(); refresh(`results:${model}`); return; }
      } catch (e) { error = (e as Error).message; }
      busy = false; m.redraw();
    };
    return html`<div class="sheet-head"><h2>${say('Add a result')}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => m.close()}>×</button></div>
      <p class="muted">${say('It appears on the page of the model and on the leaderboard of the benchmark, for everyone.')}</p>
      ${list ? select(say('Benchmark'), dataset, [['', say('Choose')], ...list.map((d): [string, string] => [d.id, d.id])], (v) => void pick(v), 'result-set') : progress()}
      ${(tasks.get(dataset)?.length ?? 0) > 1 ? select(say('Test'), task, tasks.get(dataset)!.map((x): [string, string] => [x, x]), (v) => { task = v; m.redraw(); }, 'result-task') : textField(say('Test'), task, (v) => { task = v; m.redraw(); }, { id: 'result-task', placeholder: 'default' })}
      <div class="h-two">${textField(say('Score'), value, (v) => { value = v.trim(); m.redraw(); }, { id: 'result-value', placeholder: '87.5' })}${textField(say('Measured on'), date, (v) => { date = v; m.redraw(); }, { type: 'date', id: 'result-date' })}
      ${textField(say('Where the answers can be read'), url, (v) => { url = v.trim(); m.redraw(); }, { placeholder: 'https://', id: 'result-url' })}${textField(say('Name of that place'), name, (v) => { name = v; }, { id: 'result-name' })}</div>
      ${textField(say('How it was measured'), notes, (v) => { notes = v; }, { placeholder: 'no-tools', id: 'result-notes' })}
      ${toggle(say('Open a pull request instead'), pr, (v) => { pr = v; m.redraw(); }, say('The owner decides whether it goes in'))}${busy ? progress() : nothing}${error ? html`<p class="h-error" role="alert">${error}</p>` : nothing}
      <div class="row end">${btn(t('action.cancel'), () => m.close(), { kind: 'text' })}${btn(say('Add it'), () => void go(), { important: true, disabled: busy || !me() || !!why, why: me() ? why || undefined : say('Add an account first') })}</div>`;
  }, { label: say('Add a result'), className: 'sheet' });
  void get<any[]>('datasets.list', { filter: 'benchmark:official', limit: 100 }).then((l) => { list = l; }, (e) => { list = []; error = (e as Error).message; }).then(() => modal.redraw());
}

export function resultsCard(model: string): TemplateResult {
  return load(`results:${model}`, () => get<any>('repo.info', { repo_type: 'model', repo_id: model, expand: ['evalResults'] }), (i) => {
    const l = readResults(i.evalResults);
    return !l.length && !me() ? html`` : card(html`<div class="row sb"><h2>${say('Results')}</h2>${me() ? btn(say('Add a result'), () => addResult(model), { kind: 'text', icon: 'add' }) : nothing}</div>
      ${l.length ? html`<ul class="h-rows small">${l.map(({ r, pr, checked }) => html`<li>${icon('leaderboard')}<span class="f1"><a href=${at('evaluate', 'leaderboards', r.dataset.id)}><strong>${r.dataset.id.split('/').pop()}</strong></a><small class="muted">${[r.dataset.task_id !== 'default' && r.dataset.task_id, r.notes].filter(Boolean).join(', ')} ${r.date ? when(r.date) : nothing}</small>${r.source?.url ? html`<small><a class="h-out" href=${r.source.url} target="_blank" rel="noreferrer">${r.source.name ?? say('Where it comes from')}</a></small>` : nothing}</span>${checked ? html`<span class="badge state-done">${say('Checked')}</span>` : pr ? html`<span class="badge">${say('From the community')}</span>` : nothing}<strong>${r.value}</strong></li>`)}</ul>` : html`<p class="muted">${say('None yet.')}</p>`}`);
  }, () => html``);
}
