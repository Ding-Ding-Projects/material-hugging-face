// Changing a finished model: mixing several into one, and making it small enough for a home computer.
// Both write a script that is shown whole, and run it as a job at Hugging Face.
import { nothing, TemplateResult } from 'lit';
import { stringify } from 'yaml';
import { html, say } from '../words';
import { btn, chip, icon, iconBtn, select, textField, toggle } from '../c';
import { load, redraw } from '../load';
import { copy } from '../ui';
import { t } from '../i18n';
import { card } from '../views/parts';
import { get } from './api';
import { at } from './format';
import { act, code } from './form';
import { me } from './state';

const REPO = /^[\w.-]+\/[\w.-]+$/, NAME = /^[\w.-]{1,96}$/;
const UV = 'ghcr.io/astral-sh/uv:python3.12-bookworm', HF = 'uvx --from huggingface_hub hf';
const upload = (name: string, isPrivate: boolean) => `${HF} upload ${me()?.name ?? 'you'}/${name || 'my-model'} /tmp/out .${isPrivate ? ' --private' : ''}`;
const HEAD = 'set -e';

// Mixing
export interface Part { model: string; weight: string; density?: string }
export interface Method { id: string; name: string; about: string; base: boolean; least: number; most?: number; weights: boolean; density?: boolean; t?: boolean }
export const MIXES: Method[] = [
  { id: 'linear', name: 'Average', about: 'The plain average of the models. A good first try.', base: false, least: 2, weights: true },
  { id: 'slerp', name: 'Between two', about: 'Goes smoothly from one model to the other.', base: true, least: 2, most: 2, weights: false, t: true },
  { id: 'ties', name: 'What each learned', about: 'Adds up what each model learned and drops what disagrees.', base: true, least: 2, weights: true, density: true },
  { id: 'dare_ties', name: 'What each learned, by chance', about: 'Like the one above, keeping a random part of it.', base: true, least: 2, weights: true, density: true },
  { id: 'task_arithmetic', name: 'Add what was learned', about: 'Adds the changes of each model to the one they came from.', base: true, least: 2, weights: true },
  { id: 'model_stock', name: 'Best middle', about: 'Finds a middle of several models by itself.', base: true, least: 3, weights: false },
];
export interface Mix { method: string; parts: Part[]; base: string; t: string; dtype: string; gpu: boolean; name: string; private: boolean; flavor: string; hours: string }
export const MIX = (): Mix => ({ method: 'linear', parts: [{ model: '', weight: '1' }, { model: '', weight: '1' }], base: '', t: '0.5', dtype: 'bfloat16', gpu: false, name: '', private: true, flavor: 'cpu-upgrade', hours: '2' });
const methodOf = (m: Mix) => MIXES.find((x) => x.id === m.method) ?? MIXES[0];
export function mixPlan(m: Mix): string {
  const k = methodOf(m), number = (x: string | undefined, usual: number) => (Number.isFinite(Number(x)) && x ? Number(x) : usual);
  const models = m.parts.map((p) => ({ model: p.model.trim(), ...(k.weights || k.density ? { parameters: { ...(k.weights ? { weight: number(p.weight, 1) } : {}), ...(k.density ? { density: number(p.density, 0.5) } : {}) } } : {}) }));
  return stringify({ merge_method: k.id, ...(k.base ? { base_model: (k.id === 'slerp' ? m.parts[0].model : m.base).trim() } : {}), models, ...(k.t ? { parameters: { t: number(m.t, 0.5) } } : {}), dtype: m.dtype });
}
export const mixScript = (m: Mix): string => `${HEAD}\ncat > /tmp/merge.yml <<'END'\n${mixPlan(m)}END\nuv run --no-project --with mergekit==0.1.5 mergekit-yaml /tmp/merge.yml /tmp/out${m.gpu ? ' --cuda' : ''}\n${upload(m.name.trim(), m.private)}`;
export function mixProblems(m: Mix): string[] {
  const k = methodOf(m), model = /^[\w.-]+\/[\w.-]+(\+[\w.-]+\/[\w.-]+)?$/;
  return [m.parts.length < k.least && say`This way needs at least ${k.least} models.`, k.most && m.parts.length > k.most && say`This way takes ${k.most} models.`, m.parts.some((p) => !model.test(p.model.trim())) && say('Write each model as owner/name.'), k.base && k.id !== 'slerp' && !REPO.test(m.base.trim()) && say('Name the model they all came from.'), !NAME.test(m.name.trim()) && say('Give the new model a name of letters, numbers, dots and dashes.'), !(Number(m.hours) > 0) && say('Say when it has to stop at the latest.')].filter((x): x is string => !!x);
}

// Making it small
export const SIZES: [string, number, string][] = [['Q2_K', 2.96, 'Smallest, clearly worse'], ['Q3_K_M', 3.74, 'Very small'], ['Q4_K_M', 4.58, 'Small and good, the usual choice'], ['Q5_K_M', 5.33, 'A little better'], ['Q6_K', 6.14, 'Nearly as good as the original'], ['Q8_0', 7.96, 'As good as the original for most'], ['IQ4_XS', 4.25, 'Small, slower on old processors'], ['Q4_0', 4.34, 'Fast on phones and small computers']];
export interface Shrink { model: string; sizes: string[]; keep: boolean; name: string; private: boolean; flavor: string; hours: string }
export const SHRINK = (): Shrink => ({ model: '', sizes: ['Q4_K_M'], keep: false, name: '', private: true, flavor: 'cpu-upgrade', hours: '3' });
const short = (s: Shrink) => s.model.trim().split('/').pop() ?? '';
export const shrinkName = (s: Shrink): string => s.name.trim() || (short(s) ? `${short(s)}-GGUF` : '');
export function shrinkScript(s: Shrink): string {
  const n = short(s), readme = `---\nbase_model: ${s.model.trim()}\nbase_model_relation: quantized\ntags:\n- gguf\n---\n\n# ${shrinkName(s)}\n\nGGUF files of [${s.model.trim()}](https://huggingface.co/${s.model.trim()}), made with llama.cpp. The licence of that model applies.\n`;
  return `${HEAD}
git clone --depth 1 https://github.com/ggml-org/llama.cpp /tmp/llama && cd /tmp/llama
uvx cmake -B build -DCMAKE_BUILD_TYPE=Release -DGGML_NATIVE=OFF
uvx cmake --build build --target llama-quantize -j "$(nproc)"
${HF} download ${s.model.trim()} --local-dir /tmp/model
mkdir -p /tmp/out
uv run --no-project --index-strategy unsafe-best-match --with-requirements requirements/requirements-convert_hf_to_gguf.txt python convert_hf_to_gguf.py /tmp/model --outfile /tmp/${s.keep ? 'out/' : ''}${n}-full.gguf --outtype auto
for size in ${s.sizes.join(' ')}; do build/bin/llama-quantize /tmp/${s.keep ? 'out/' : ''}${n}-full.gguf "/tmp/out/${n}-$size.gguf" "$size"; done
cat > /tmp/out/README.md <<'END'
${readme}END
${upload(shrinkName(s), s.private)}`;
}
export const shrinkProblems = (s: Shrink): string[] => [!REPO.test(s.model.trim()) && say('Write the model as owner/name.'), !s.sizes.length && !s.keep && say('Choose at least one size.'), !NAME.test(shrinkName(s)) && say('Give the new model a name of letters, numbers, dots and dashes.'), !(Number(s.hours) > 0) && say('Say when it has to stop at the latest.')].filter((x): x is string => !!x);

function kept<T>(key: string, usual: () => T): { now: () => T; set: (x: Partial<T>) => void } {
  const name = `material-hugging-face.${key}.v1`;
  let v: T = (() => { try { return { ...usual(), ...JSON.parse(localStorage.getItem(name) ?? '{}') }; } catch { return usual(); } })();
  return { now: () => v, set: (x) => { v = { ...v, ...x }; localStorage.setItem(name, JSON.stringify(v)); redraw(); } };
}
const mix = kept('mix', MIX), shrink = kept('shrink', SHRINK);

/** Name, machine, time limit, the script and the start button. The same for both. */
function runCards(o: { id: string; name: string; script: string; wrong: string[]; title: string; private: boolean; flavor: string; hours: string; set: (x: { name?: string; private?: boolean; flavor?: string; hours?: string }) => void }): TemplateResult {
  const start = async () => {
    const r = await act('job.run', { namespace: me()?.name, dockerImage: UV, command: ['bash', '-c', o.script], flavor: o.flavor, timeoutSeconds: String(Math.round(Number(o.hours) * 3600)), secrets: 'HF_TOKEN=', labels: `made-with=material-hugging-face\nkind=${o.id}` }, o.title);
    if (r?.data?.id) location.hash = at('compute', 'jobs', me()!.name, r.data.id);
  };
  return html`${card(html`<h2>${say('Where it goes')}</h2>${textField(say('Name of the new model'), o.name, (v) => o.set({ name: v }), { id: `${o.id}-name`, supporting: `${me()?.name ?? say('you')}/${o.name || '…'}` })}${toggle(say('Only I can see it'), o.private, (v) => o.set({ private: v }), undefined, `${o.id}-private`)}`)}
    ${card(html`<h2>${say('Run it at Hugging Face')}</h2>${load('jobs-hardware', () => get<any[]>('jobs.hardware'), (l) => html`${select(say('Hardware'), o.flavor, [...(l.some((h) => h.name === o.flavor) ? [] : [[o.flavor, o.flavor] as [string, string]]), ...l.map((h): [string, string] => [h.name, h.prettyName ?? h.name])], (v) => o.set({ flavor: v }), `${o.id}-flavor`)}`)}
      ${textField(say('Stop after this many hours at the latest'), o.hours, (v) => o.set({ hours: v }), { id: `${o.id}-hours`, type: 'number' })}<p class="muted">${say('You pay for each minute it runs. It stops by itself when it is done.')}</p>
      ${o.wrong.length > 1 ? html`<ul class="h-notes">${o.wrong.map((x) => html`<li>${x}</li>`)}</ul>` : nothing}
      ${btn(say('Start'), () => void start(), { icon: 'play_arrow', important: true, disabled: !me() || !!o.wrong.length, why: !me() ? say('Add an account first') : o.wrong[0] })}`)}
    ${card(html`<details class="h-more"><summary>${say('What will run')}</summary>${code(o.script, 'a.sh')}</details>${btn(t('action.copy'), () => copy(o.script, 'Script'), { icon: 'content_copy', kind: 'text' })}`)}`;
}

export function mixPart(): TemplateResult {
  const m = mix.now(), k = methodOf(m), part = (i: number, x: Partial<Part>) => mix.set({ parts: m.parts.map((p, n) => (n === i ? { ...p, ...x } : p)) });
  return html`<h2>${say('How to mix')}</h2><ul class="h-grid small">${MIXES.map((x) => html`<li class="h-card ${x.id === k.id ? 'on' : ''}"><button aria-pressed=${String(x.id === k.id)} @click=${() => mix.set({ method: x.id })}><strong>${say(x.name)}</strong><p>${say(x.about)}</p></button></li>`)}</ul>
    <div class="h-two-col"><div class="h-main">${card(html`<h2>${say('Models to mix')}</h2><p class="muted">${say('They must have the same shape, for example several fine-tunes of one model. Add + and an adapter to put it in first.')}</p>
      ${m.parts.map((p, i) => html`<div class="row h-part">${textField(say`Model ${i + 1}`, p.model, (v) => part(i, { model: v }), { id: `mix-model-${i}`, placeholder: 'owner/name' })}${k.weights ? textField(say('Weight'), p.weight, (v) => part(i, { weight: v }), { id: `mix-weight-${i}`, type: 'number' }) : nothing}${k.density ? textField(say('Part kept'), p.density ?? '0.5', (v) => part(i, { density: v }), { id: `mix-density-${i}`, type: 'number' }) : nothing}${iconBtn('close', say('Leave it out'), () => mix.set({ parts: m.parts.filter((_x, n) => n !== i) }), m.parts.length <= k.least)}</div>`)}
      <div class="row">${btn(say('Add a model'), () => mix.set({ parts: [...m.parts, { model: '', weight: '1' }] }), { kind: 'tonal', icon: 'add', disabled: m.parts.length >= (k.most ?? 12) })}</div>
      ${k.base && k.id !== 'slerp' ? textField(say('Model they all came from'), m.base, (v) => mix.set({ base: v }), { id: 'mix-base', placeholder: 'owner/name' }) : nothing}
      ${k.t ? textField(say('How far from the first to the second'), m.t, (v) => mix.set({ t: v }), { id: 'mix-t', type: 'number', supporting: say('0 is the first, 1 is the second') }) : nothing}
      ${select(say('Number format'), m.dtype, [['bfloat16', 'bfloat16'], ['float16', 'float16'], ['float32', 'float32']], (v) => mix.set({ dtype: v }), 'mix-dtype')}${toggle(say('Use the graphics card'), m.gpu, (v) => mix.set({ gpu: v }), say('Choose a machine that has one'), 'mix-gpu')}`)}</div>
      <div class="h-side">${runCards({ id: 'mix', name: m.name, script: mixScript(m), wrong: mixProblems(m), title: say`Mix ${m.name}`, private: m.private, flavor: m.flavor, hours: m.hours, set: mix.set })}</div></div>`;
}
export function shrinkPart(model?: string): TemplateResult {
  let s = shrink.now();
  if (model && REPO.test(model) && s.model !== model) { queueMicrotask(() => { shrink.set({ model, name: '' }); location.replace(at('train', 'shrink')); }); s = { ...s, model, name: '' }; }
  const tick = (k: string) => shrink.set({ sizes: s.sizes.includes(k) ? s.sizes.filter((x) => x !== k) : [...s.sizes, k] });
  return html`<div class="h-two-col"><div class="h-main">${card(html`<h2>${say('Model')}</h2><p class="muted">${say('Makes GGUF files that run on this computer with llama.cpp, Ollama or LM Studio.')}</p>${textField(say('Model to make small'), s.model, (v) => shrink.set({ model: v }), { id: 'shrink-model', placeholder: 'owner/name' })}`)}
    ${card(html`<h2>${say('Sizes to make')}</h2><ul class="h-rows">${SIZES.map(([k, gb, about]) => html`<li data-key=${k}>${chip(k, s.sizes.includes(k), () => tick(k))}<span class="f1">${say(about)}</span><small class="muted">${say`about ${(gb / 8).toFixed(2)} GB for each billion parameters`}</small></li>`)}</ul>${toggle(say('Keep the full size too'), s.keep, (v) => shrink.set({ keep: v }), undefined, 'shrink-keep')}`)}</div>
    <div class="h-side">${runCards({ id: 'shrink', name: shrinkName(s), script: shrinkScript(s), wrong: shrinkProblems(s), title: say`Make ${short(s)} small`, private: s.private, flavor: s.flavor, hours: s.hours, set: shrink.set })}</div></div>`;
}
export const shapeTabs = (now: string): TemplateResult => html`<nav class="h-tabs">${([['', say('Train'), 'model_training'], ['merge', say('Mix models'), 'merge'], ['shrink', say('Make small'), 'compress'], ['runs', say('Curves'), 'show_chart']] as const).map(([k, l, i]) => html`<a href=${k ? at('train', k) : at('train')} class=${k === now ? 'on' : ''} aria-current=${k === now ? 'page' : nothing}>${icon(i)}<span>${l}</span></a>`)}</nav>`;
