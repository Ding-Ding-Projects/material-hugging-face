// The card of a repository: the facts at its top as a form, and the text under them. The form changes
// only the lines it is about, so notes and unknown facts in the header stay as they were written.
import { nothing, TemplateResult } from 'lit';
import { Document, isMap, parseDocument } from 'yaml';
import { html, say } from '../words';
import { btn, chip, select, textField, toggle } from '../c';
import { get, RepoType } from './api';
import { LICENSES } from './licenses';

export interface Card { doc: Document; body: string; error: string }
const HEADER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)(?:\r?\n)?---[ \t]*(?:\r?\n|$)/;
export function readCard(text: string): Card {
  const m = HEADER.exec(text);
  const doc = parseDocument(m?.[1] ?? '');
  const error = doc.errors[0]?.message.split('\n')[0] ?? (doc.contents && !isMap(doc.contents) ? say('The header is not a list of facts.') : '');
  return { doc, body: m ? text.slice(m[0].length) : text, error };
}
/** Sets or removes one fact and leaves everything else in the text alone. */
export function setFact(text: string, key: string, value: unknown): string {
  const c = readCard(text);
  if (c.error) return text;
  const path = key.split('.');
  if (path.length > 1 && !isMap(c.doc.get(path[0]))) { const was = c.doc.get(path[0]); if (value === undefined || value === '') return text; c.doc.set(path[0], c.doc.createNode(typeof was === 'number' && path[1] !== 'emissions' ? { emissions: was } : {})); }
  const none = value === undefined || value === '' || (Array.isArray(value) && !value.length);
  if (none) { if (c.doc.contents) c.doc.deleteIn(path); const left = c.doc.get(path[0]); if (path.length > 1 && isMap(left) && !left.items.length) c.doc.delete(path[0]); } else c.doc.setIn(path, c.doc.createNode(value));
  const header = isMap(c.doc.contents) && c.doc.contents.items.length ? c.doc.toString({ lineWidth: 0 }) : '';
  return `${header ? `---\n${header}---\n` : ''}${header && !/^\s*\n/.test(c.body) && c.body ? '\n' : ''}${c.body}`;
}

type Kind = 'text' | 'list' | 'choice' | 'switch' | 'number';
interface Fact { key: string; kind: Kind; label: string; hint?: string; from?: string; options?: string[]; rare?: boolean }
const COLORS = ['red', 'yellow', 'green', 'blue', 'indigo', 'purple', 'pink', 'gray'];
const SHARED: Fact[] = [{ key: 'license', kind: 'choice', label: 'Licence' }, { key: 'language', kind: 'list', label: 'Languages', hint: 'en, yue', from: 'language' }, { key: 'tags', kind: 'list', label: 'Tags', hint: 'chat, small' }];
export const FACTS: Record<'model' | 'dataset' | 'space', Fact[]> = {
  model: [...SHARED, { key: 'pipeline_tag', kind: 'choice', label: 'What it does', from: 'pipeline_tag' }, { key: 'library_name', kind: 'choice', label: 'Library', from: 'library' }, { key: 'base_model', kind: 'list', label: 'Made from these models', hint: 'owner/name' },
    { key: 'base_model_relation', kind: 'choice', label: 'How it was made from them', options: ['finetune', 'adapter', 'quantized', 'merge'], rare: true }, { key: 'datasets', kind: 'list', label: 'Trained with these datasets', hint: 'owner/name' }, { key: 'metrics', kind: 'list', label: 'Measured with', hint: 'accuracy, wer', rare: true }, { key: 'new_version', kind: 'text', label: 'Newer version', hint: 'owner/name', rare: true }, { key: 'thumbnail', kind: 'text', label: 'Picture for sharing', hint: 'https://', rare: true }, { key: 'inference', kind: 'switch', label: 'Show the box to try it', rare: true }],
  dataset: [...SHARED, { key: 'pretty_name', kind: 'text', label: 'Name to show' }, { key: 'task_categories', kind: 'list', label: 'Tasks', from: 'task_categories' }, { key: 'size_categories', kind: 'list', label: 'Size', options: ['n<1K', '1K<n<10K', '10K<n<100K', '100K<n<1M', '1M<n<10M', '10M<n<100M', '100M<n<1B', '1B<n<10B', '10B<n<100B', '100B<n<1T', 'n>1T'] },
    { key: 'source_datasets', kind: 'list', label: 'Made from these datasets', hint: 'owner/name', rare: true }, { key: 'annotations_creators', kind: 'list', label: 'Who made the labels', options: ['crowdsourced', 'expert-generated', 'found', 'machine-generated'], rare: true }, { key: 'language_creators', kind: 'list', label: 'Who wrote the text', options: ['crowdsourced', 'expert-generated', 'found', 'machine-generated'], rare: true }, { key: 'viewer', kind: 'switch', label: 'Show the rows on the website', rare: true }],
  space: [{ key: 'title', kind: 'text', label: 'Title' }, { key: 'short_description', kind: 'text', label: 'In a few words' }, { key: 'emoji', kind: 'text', label: 'Emoji' }, { key: 'colorFrom', kind: 'choice', label: 'Colour from', options: COLORS }, { key: 'colorTo', kind: 'choice', label: 'Colour to', options: COLORS }, { key: 'sdk', kind: 'choice', label: 'Made with', options: ['gradio', 'docker', 'static'] }, { key: 'sdk_version', kind: 'text', label: 'Version of Gradio' }, { key: 'app_file', kind: 'text', label: 'Main file', hint: 'app.py' }, { key: 'license', kind: 'choice', label: 'Licence' }, { key: 'pinned', kind: 'switch', label: 'Keep on top of your profile' },
    { key: 'python_version', kind: 'text', label: 'Version of Python', hint: '3.12', rare: true }, { key: 'app_port', kind: 'number', label: 'Port of the app', hint: '7860', rare: true }, { key: 'suggested_hardware', kind: 'text', label: 'Hardware it needs', hint: 't4-small', rare: true }, { key: 'models', kind: 'list', label: 'Uses these models', hint: 'owner/name', rare: true }, { key: 'datasets', kind: 'list', label: 'Uses these datasets', hint: 'owner/name', rare: true }, { key: 'tags', kind: 'list', label: 'Tags', rare: true }, { key: 'hf_oauth', kind: 'switch', label: 'People sign in with Hugging Face', rare: true }, { key: 'header', kind: 'choice', label: 'Bar on top', options: ['default', 'mini'], rare: true }, { key: 'fullWidth', kind: 'switch', label: 'Use the whole width', rare: true }],
};

const CARBON: Fact[] = [{ key: 'co2_eq_emissions.emissions', kind: 'number', label: 'Grams of CO₂', hint: '1234.5' }, { key: 'co2_eq_emissions.source', kind: 'text', label: 'How it was worked out', hint: 'CodeCarbon' }, { key: 'co2_eq_emissions.training_type', kind: 'choice', label: 'Kind of training', options: ['pre-training', 'fine-tuning'] }, { key: 'co2_eq_emissions.geographical_location', kind: 'text', label: 'Where', hint: 'Quebec, Canada' }, { key: 'co2_eq_emissions.hardware_used', kind: 'text', label: 'Hardware', hint: '8 A100' }];
let watts = '', hours = '', grid = '';
/** Power times hours times what the electricity of that place gives off. */
export const grams = (w: number, h: number, g: number): number => Math.round((w / 1000) * h * g * 10) / 10;
function carbonHelp(put: (g: number) => void, redraw: () => void): TemplateResult {
  const n = [watts, hours, grid].map(Number), good = [watts, hours, grid].every((x) => x.trim()) && n.every((x) => x >= 0 && Number.isFinite(x));
  return html`<p class="muted">${say('Not measured? Work it out: the power of the graphics cards, the hours, and the grams of CO₂ for each kilowatt hour where they stand.')}</p><div class="h-three">${textField(say('Watts'), watts, (v) => { watts = v; redraw(); }, { type: 'number', placeholder: '300', id: 'co2-watts' })}${textField(say('Hours'), hours, (v) => { hours = v; redraw(); }, { type: 'number', placeholder: '12', id: 'co2-hours' })}${textField(say('Grams for each kWh'), grid, (v) => { grid = v; redraw(); }, { type: 'number', placeholder: '35', id: 'co2-grid' })}</div>${btn(good ? say`Use ${grams(n[0], n[1], n[2])} grams` : say('Use it'), () => put(grams(n[0], n[1], n[2])), { kind: 'tonal', icon: 'eco', disabled: !good, why: say('Fill in all three') })}`;
}

let known: Record<string, { id: string; label: string }[]> = {};
const asked = new Set<string>(), typing = new Map<string, string>();
const parts = (x: string): string[] => [...new Set(x.split(',').map((q) => q.trim()).filter(Boolean))];
/** The names the Hub uses for tasks, libraries and languages. */
function names(type: RepoType, redraw: () => void): typeof known {
  const kind = type === 'dataset' ? 'datasets' : 'models';
  if (!asked.has(kind)) { asked.add(kind); void get(`${kind}.tags`).then((r: any) => { known = { ...known, ...r }; redraw(); }, () => asked.delete(kind)); }
  return known;
}
const plainId = (x: { id: string }, from: string) => x.id.replace(new RegExp(`^${from}:`), '');

export function factsForm(type: 'model' | 'dataset' | 'space', text: string, change: (text: string) => void, redraw: () => void): TemplateResult {
  const c = readCard(text);
  if (c.error) return html`<p class="h-error" role="alert">${say`The header cannot be read: ${c.error}`}</p><p class="muted">${say('Mend it under Text, then the form comes back.')}</p>`;
  const values = (c.doc.toJS() ?? {}) as Record<string, any>, all = names(type, redraw);
  const one = (f: Fact): TemplateResult => {
    const [top, inner] = f.key.split('.'), v = inner ? (values[top] && typeof values[top] === 'object' ? values[top][inner] : inner === 'emissions' ? values[top] : undefined) : values[f.key], id = `fact-${f.key}`, set = (x: unknown) => change(setFact(text, f.key, x));
    const list = (f.options ?? (f.from ? (all[f.from] ?? []).map((x) => plainId(x, f.from!)) : [])).slice(0, 5000);
    if (v !== undefined && v !== null && typeof v === 'object' && !(Array.isArray(v) && v.every((x) => typeof x !== 'object'))) return html`<p class="muted">${say`${say(f.label)} holds more than this form shows. Change it under Text.`}</p>`;
    if (f.kind === 'switch') return toggle(say(f.label), v === undefined ? ['inference', 'viewer', 'fullWidth'].includes(f.key) : v === true || v === 'true', (on) => set(on), undefined, id);
    if (f.kind === 'choice') {
      const options: [string, string][] = f.key === 'license' ? LICENSES : list.map((x) => [x, all[f.from ?? '']?.find((k) => plainId(k, f.from!) === x)?.label ?? x]);
      const now = String((Array.isArray(v) ? v[0] : v) ?? '');
      return select(say(f.label), now, [['', say('Not said')], ...(now && !options.some(([k]) => k === now) ? [[now, now] as [string, string]] : []), ...options], set, id);
    }
    if (f.kind === 'list') {
      const have = (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(String);
      // What is being typed stays as typed, such as a comma at the end, while it means the same.
      const draft = typing.get(f.key), shown = draft !== undefined && parts(draft).join() === have.join() ? draft : have.join(', ');
      return html`<div>${textField(say(f.label), shown, (x) => { typing.set(f.key, x); set(parts(x)); }, { placeholder: f.hint, supporting: say('Separated by commas'), id })}
        ${list.length && list.length <= 60 ? html`<details class="h-more"><summary>${say('Choose from a list')}</summary><div class="row wrap h-chips">${list.map((x) => chip(x, have.includes(x), () => set(have.includes(x) ? have.filter((q) => q !== x) : [...have, x])))}</div></details>` : nothing}</div>`;
    }
    return textField(say(f.label), String(v ?? ''), (x) => set(f.kind === 'number' && x ? Number(x) : x), { placeholder: f.hint, id, type: f.kind === 'number' ? 'number' : 'text' });
  };
  const facts = FACTS[type], own = String(values.license ?? '') === 'other';
  return html`<div class="h-two">${facts.filter((f) => !f.rare).map(one)}${own ? html`${one({ key: 'license_name', kind: 'text', label: 'Name of your licence', hint: 'my-licence-1.0' })}${one({ key: 'license_link', kind: 'text', label: 'Where it can be read', hint: 'LICENSE' })}` : nothing}</div>
    <details class="h-more"><summary>${say('More facts')}</summary><div class="h-two">${facts.filter((f) => f.rare).map(one)}</div></details>
    ${type === 'model' ? html`<details class="h-more"><summary>${say('Carbon footprint')}</summary><div class="h-two">${CARBON.map(one)}</div>${carbonHelp((g) => change(setFact(text, 'co2_eq_emissions.emissions', g)), redraw)}</details>` : nothing}`;
}

/** Headings that people look for, for a card that has no text yet. */
export const OUTLINE: Record<'model' | 'dataset' | 'space', string> = {
  model: '\n# {}\n\nWhat this model does, in a sentence or two.\n\n## How to use it\n\n## What it was trained with\n\n## How good it is\n\n## Limitations and risks\n',
  dataset: '\n# {}\n\nWhat is in this dataset, in a sentence or two.\n\n## Columns\n\n## Where the data comes from\n\n## How it may be used\n\n## Limitations and personal data\n',
  space: '\n# {}\n\nWhat this Space does, in a sentence or two.\n',
};
export const missing = (type: 'model' | 'dataset' | 'space', text: string): string[] => {
  const c = readCard(text), v = (c.doc.toJS() ?? {}) as Record<string, unknown>;
  return [!c.error && type !== 'space' && !v.license && say('No licence is given, so nobody knows how they may use it.'), !c.error && type === 'model' && !v.pipeline_tag && say('Say what it does, so that people find it.'), type !== 'space' && c.body.replace(/^#.*$/gm, '').trim().length < 80 && say('The text is very short.')].filter((x): x is string => !!x);
};
export const outlineButton = (type: 'model' | 'dataset' | 'space', repo: string, text: string, change: (t: string) => void): TemplateResult => btn(say('Add the usual headings'), () => change(`${text.trimEnd()}\n${OUTLINE[type].replace('{}', repo.split('/').pop()!)}`), { kind: 'text', icon: 'format_list_bulleted' });
