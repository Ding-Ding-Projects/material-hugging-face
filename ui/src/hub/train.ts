// Training a language model: a form that writes the command for TRL, shows it, and runs it as a job
// at Hugging Face or hands it over for a computer of your own.
import { runHere } from './programs';
import { runsPart } from './runs';
import { ADAPTERS, OWN_METHODS, ownLine, TRL } from './train-own';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, select, textField, toggle } from '../c';
import { load, redraw } from '../load';
import { copy } from '../ui';
import { t } from '../i18n';
import { card, empty, pageHeader } from '../views/parts';
import { get, hub, WHY_NO_HUB } from './api';
import { at } from './format';
import { act, code, openAction } from './form';
import { me } from './state';
import { mixPart, shapeTabs, shrinkPart } from './shape-model';

export interface Method { id: string; name: string; about: string; needs: string[][]; data: string }
/** What each method is for and which columns its data needs. Any one of the listed sets is enough. */
export const METHODS: Method[] = [
  { id: 'sft', name: 'Learn from examples', about: 'Shows the model good answers. The place to start.', needs: [['messages'], ['prompt', 'completion'], ['text']], data: 'trl-lib/Capybara' },
  { id: 'dpo', name: 'Prefer better answers', about: 'Learns from pairs of a better and a worse answer.', needs: [['chosen', 'rejected']], data: 'trl-lib/ultrafeedback_binarized' },
  { id: 'kto', name: 'Learn from thumbs up and down', about: 'Learns from single answers marked good or bad.', needs: [['prompt', 'completion', 'label']], data: 'trl-lib/kto-mix-14k' },
  { id: 'grpo', name: 'Learn by reward', about: 'Tries several answers and learns from their score. Good for reasoning.', needs: [['prompt']], data: 'HuggingFaceH4/Polaris-Dataset-53K' },
  { id: 'rloo', name: 'Learn by reward, simpler', about: 'Like the one above, with a lighter method.', needs: [['prompt']], data: 'HuggingFaceH4/Polaris-Dataset-53K' },
  { id: 'reward', name: 'Teach a judge', about: 'Makes a model that scores answers.', needs: [['chosen', 'rejected']], data: 'trl-lib/ultrafeedback_binarized' },
  { id: 'distillation', name: 'Copy a bigger model', about: 'A small model learns to answer like a large one.', needs: [['messages'], ['prompt']], data: 'trl-lib/ultrafeedback-prompt' },
  { id: 'orpo', name: 'Examples and preferences at once', about: 'Learns the better answer and avoids the worse one in a single go. Still being tried out.', needs: [['chosen', 'rejected']], data: 'trl-lib/ultrafeedback_binarized' },
  { id: 'cpo', name: 'Prefer better answers, sharper', about: 'Pushes harder away from the worse answer. Made for translation. Still being tried out.', needs: [['prompt', 'chosen', 'rejected']], data: 'trl-lib/ultrafeedback_binarized' },
];

export interface Plan { method: string; model: string; data: string; subset: string; split: string; name: string; private: boolean; epochs: string; steps: string; batch: string; gather: string; rate: string; length: string; precision: string; peft: boolean; r: string; alpha: string; dropout: string; dora: boolean; bits: string; packing: boolean; saveMemory: boolean; rewards: string[]; teacher: string; tries: string; beta: string; report: boolean; seed: string; more: string; flavor: string; hours: string; kind: string; cards: string; split_model: boolean; optim: string; schedule: string; warmup: string; noise: string; rslora: boolean; layers: string; keep: string }
export const PLAN = (): Plan => ({ method: 'sft', model: 'Qwen/Qwen2.5-0.5B', data: 'trl-lib/Capybara', subset: '', split: 'train', name: '', private: true, epochs: '1', steps: '', batch: '', gather: '', rate: '', length: '', precision: '', peft: true, r: '16', alpha: '32', dropout: '', dora: false, bits: '', packing: false, saveMemory: false, rewards: ['accuracy_reward'], teacher: 'Qwen/Qwen2.5-1.5B-Instruct', tries: '', beta: '', report: false, seed: '', more: '', flavor: 'a10g-small', hours: '2', kind: 'lora', cards: '1', split_model: false, optim: '', schedule: '', warmup: '', noise: '', rslora: false, layers: '', keep: '' });
/** These use the small program of our own, the others the ready scripts of TRL. */
export const usesOwn = (p: Plan): boolean => OWN_METHODS.includes(p.method) || (p.peft && p.kind !== 'lora');
const many = (p: Plan): boolean => Number(p.cards) > 1;

/** The arguments of the training script. Only what differs from its own defaults is written. */
export function trainArgs(p: Plan): string[] {
  const out: string[] = [];
  const put = (k: string, v: string | boolean | undefined) => { if (v === true) out.push(`--${k}`); else if (v) out.push(`--${k}`, String(v)); };
  put('model_name_or_path', p.model.trim());
  put('dataset_name', p.data.trim());
  put('dataset_config', p.subset.trim());
  if (p.split.trim() && p.split.trim() !== 'train') put('dataset_train_split', p.split.trim());
  if (p.method === 'distillation') put('teacher_model_name_or_path', p.teacher.trim());
  if (['grpo', 'rloo'].includes(p.method)) { if (p.rewards.length) out.push('--reward_funcs', ...p.rewards); put('num_generations', p.tries); }
  if (p.steps) put('max_steps', p.steps); else put('num_train_epochs', p.epochs);
  put('per_device_train_batch_size', p.batch);
  put('gradient_accumulation_steps', p.gather);
  put('learning_rate', p.rate);
  if (p.length) put(['grpo', 'rloo', 'distillation'].includes(p.method) ? 'max_completion_length' : 'max_length', p.length);
  if (['dpo', 'kto', 'grpo', 'rloo', 'distillation'].includes(p.method)) put('beta', p.beta);
  put('dtype', p.precision);
  put('optim', p.optim); put('lr_scheduler_type', p.schedule); put('warmup_steps', p.warmup); put('save_total_limit', p.keep);
  if (p.method === 'sft') put('neftune_noise_alpha', p.noise);
  if (p.peft && p.layers.trim()) out.push('--lora_target_modules', ...p.layers.split(/[\s,]+/).filter(Boolean));
  if (p.peft && p.kind === 'lora') { put('use_peft', true); put('lora_r', p.r); put('lora_alpha', p.alpha); put('lora_dropout', p.dropout); put('use_dora', p.dora); put('use_rslora', p.rslora); if (p.method === 'reward') put('lora_task_type', 'SEQ_CLS'); }
  if (p.bits) put(`load_in_${p.bits}bit`, true);
  if (p.method === 'sft') put('packing', p.packing);
  put('gradient_checkpointing', p.saveMemory);
  put('seed', p.seed);
  if (p.report) put('report_to', 'trackio');
  put('output_dir', p.name.trim() || 'my-model');
  put('push_to_hub', true);
  if (p.private) out.push('--hub_private_repo', 'true');
  out.push(...p.more.split('\n').map((x) => x.trim()).filter(Boolean));
  return out;
}
const quote = (s: string) => (/^[\w./:=@%+,-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
export const script = (p: Plan): string => `https://raw.githubusercontent.com/huggingface/trl/refs/heads/main/trl/scripts/${p.method}.py`;
/** Rewards for the right answer compare it with the column named solution, using a library of their own. */
const checksAnswers = (p: Plan): boolean => ['grpo', 'rloo'].includes(p.method) && p.rewards.some((r) => r.includes('accuracy'));
/** The whole command, part by part. The script names its own libraries, except those for fewer bits and for checking answers. */
export const trainCommand = (p: Plan): string[] => {
  const extra = [...(p.bits || /8bit|lion/.test(p.optim) ? ['--with', 'bitsandbytes'] : []), ...(checksAnswers(p) ? ['--with', 'math-verify>=0.8.0'] : [])];
  if (usesOwn(p)) return ['uv', 'run', '--no-project', '--with', `trl[peft]==${TRL}`, '--with', 'trackio', ...extra, 'python', '-c', ownLine(), p.method, p.peft ? p.kind : 'none', p.r || '16', ...trainArgs(p)];
  // Several cards need a launcher, which the command of TRL brings along.
  if (many(p)) return ['uv', 'tool', 'run', '--from', `trl[peft]==${TRL}`, '--with', 'trackio', '--with', 'kernels', ...extra, 'trl', p.method, '--nproc_per_node', p.cards, ...(p.split_model ? ['--fsdp', 'full_shard'] : []), ...trainArgs(p)];
  return ['uv', 'run', ...extra, script(p), ...trainArgs(p)];
};
/** The same work for a terminal with uv. */
export const asLine = (p: Plan): string => { const all = trainCommand(p), from = all.length - trainArgs(p).length; return all.slice(0, from).map(quote).join(' ') + all.slice(from).map((x) => (x.startsWith('--') ? ` \\\n  ${x}` : ` ${quote(x)}`)).join(''); };
/** What is missing before it can start, in words. */
export function problems(p: Plan): string[] {
  const repo = /^[\w.-]+\/[\w.-]+$/;
  return [!repo.test(p.model.trim()) && say('Write the model as owner/name.'), !repo.test(p.data.trim()) && say('Write the dataset as owner/name.'), !/^[\w.-]{1,96}$/.test(p.name.trim()) && say('Give the new model a name of letters, numbers, dots and dashes.'), p.method === 'distillation' && !repo.test(p.teacher.trim()) && say('Choose the bigger model to copy.'), ['grpo', 'rloo'].includes(p.method) && !p.rewards.length && say('Choose at least one reward.'), usesOwn(p) && many(p) && say('Several graphics cards work with LoRA and the methods that are not being tried out.'), p.peft && p.kind !== 'lora' && ['grpo', 'rloo', 'distillation'].includes(p.method) && say('This method works with LoRA only.'), p.split_model && many(p) && !!p.bits && say('A model that is split over the cards cannot be loaded in fewer bits.'), !(Number(p.hours) > 0) && say('Say when it has to stop at the latest.')].filter((x): x is string => !!x);
}

const KEY = 'material-hugging-face.training.v1';
let plan: Plan = (() => { try { return { ...PLAN(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return PLAN(); } })();
const set = (x: Partial<Plan>) => { plan = { ...plan, ...x }; localStorage.setItem(KEY, JSON.stringify(plan)); redraw(); };
let started = '';

function dataCheck(m: Method): TemplateResult {
  if (!/^[\w.-]+\/[\w.-]+$/.test(plan.data.trim())) return html``;
  return load(`train-data:${plan.data}:${plan.subset}`, async () => {
    try {
      const { splits } = await get('viewer.splits', { dataset: plan.data.trim() });
      const s = splits.find((x: any) => (!plan.subset || x.config === plan.subset) && x.split === (plan.split || 'train')) ?? splits[0];
      return { split: s, columns: (await get('viewer.first', { dataset: s.dataset, config: s.config, split: s.split })).features.map((f: any) => f.name) as string[], subsets: [...new Set(splits.map((x: any) => x.config))] as string[] };
    } catch (e) { return { why: (e as Error).message }; }
  }, (r: any) => {
    if (r.why) return html`<p class="muted">${say`This dataset could not be looked into: ${r.why}`}</p>`;
    const needs = checksAnswers(plan) ? [['prompt', 'solution']] : m.needs, fits = needs.some((n) => n.every((c) => r.columns.includes(c)));
    return html`<p class=${fits ? 'muted' : 'h-error'} role="status">${icon(fits ? 'check_circle' : 'warning')} ${fits ? say`The dataset has what this method needs: ${r.columns.join(', ')}` : say`This method needs ${needs.map((n) => n.join(' + ')).join(` ${say('or')} `)}. The dataset has ${r.columns.join(', ')}.`}</p>${r.subsets.length > 1 && !plan.subset ? html`<p class="muted">${say`It has several subsets. Choose one: ${r.subsets.slice(0, 8).join(', ')}`}</p>` : nothing}`;
  }, () => html`<p class="muted">${say('Looking into the dataset…')}</p>`);
}

export function trainView(params: string[] = []): TemplateResult {
  if (!hub()) return html`${pageHeader(say('Train'))}${empty(WHY_NO_HUB, 'desktop_windows')}`;
  if (params[0] === 'runs') return html`${pageHeader(say('Train'), say('Follow what your models learn.'))}${shapeTabs('runs')}${runsPart(params.slice(1))}`;
  if (params[0] === 'merge') return html`${pageHeader(say('Train'), say('Mix finished models into a new one.'))}${shapeTabs('merge')}${mixPart()}`;
  if (params[0] === 'shrink') return html`${pageHeader(say('Train'), say('Make a model small enough for a home computer.'))}${shapeTabs('shrink')}${shrinkPart(params[1])}`;
  const m = METHODS.find((x) => x.id === plan.method) ?? METHODS[0], wrong = problems(plan), text = (k: keyof Plan, label: string, o: object = {}) => textField(label, String(plan[k] ?? ''), (v) => set({ [k]: v } as Partial<Plan>), { id: `train-${k}`, ...o });
  const start = async () => {
    const values = { namespace: me()?.name, dockerImage: 'ghcr.io/astral-sh/uv:python3.12-bookworm', command: trainCommand(plan).join('\n'), flavor: plan.flavor, timeoutSeconds: String(Math.round(Number(plan.hours) * 3600)), secrets: 'HF_TOKEN=', labels: `made-with=material-hugging-face\nmethod=${plan.method}`, ...(plan.report ? { environment: `TRACKIO_SPACE_ID=${me()?.name}/trackio` } : {}) };
    const r = await act('job.run', values, say`Train ${plan.name}`);
    if (r) { started = r.data?.id ?? ''; if (started) location.hash = at('compute', 'jobs', me()!.name, started); }
  };
  return html`${pageHeader(say('Train'), say('Teach a language model something new. The result is saved to your account.'))}${shapeTabs('')}
    <h2>${say('How it learns')}</h2>
    <ul class="h-grid small">${METHODS.map((x) => html`<li class="h-card ${x.id === m.id ? 'on' : ''}"><button aria-pressed=${String(x.id === m.id)} @click=${() => set({ method: x.id, ...(METHODS.some((k) => k.data === plan.data) ? { data: x.data } : {}) })}><span class="row"><strong class="f1">${say(x.name)}</strong><span class="badge">${x.id.toUpperCase()}</span></span><p>${say(x.about)}</p></button></li>`)}</ul>
    <div class="h-two-col"><div class="h-main">
      ${card(html`<h2>${say('What it learns from')}</h2><div class="h-two">${text('model', say('Model to start from'), { placeholder: 'owner/name' })}${text('data', say('Dataset'), { placeholder: 'owner/name' })}</div>${m.id === 'distillation' ? text('teacher', say('Bigger model to copy')) : nothing}
        <div class="h-two">${text('subset', say('Subset'), { placeholder: say('The first one') })}${text('split', say('Split'))}</div>${dataCheck(m)}
        ${['grpo', 'rloo'].includes(m.id) ? html`<h3>${say('What is rewarded')}</h3>${([['accuracy_reward', say('The right answer to a problem')], ['reasoning_accuracy_reward', say('The right answer after thinking')], ['think_format_reward', say('Thinking in the expected form')]] as const).map(([k, l]) => toggle(l, plan.rewards.includes(k), (v) => set({ rewards: v ? [...plan.rewards, k] : plan.rewards.filter((q) => q !== k) }), k))}` : nothing}`)}
      ${card(html`<h2>${say('How long and how fast')}</h2><div class="h-two">${text('epochs', say('Times through the data'), { type: 'number', supporting: plan.steps ? say('Not used, because steps are set') : '' })}${text('steps', say('Or a number of steps'), { type: 'number' })}${text('rate', say('Learning rate'), { placeholder: '2e-5' })}${text('batch', say('Examples at once'), { type: 'number', placeholder: '8' })}</div>
        <details class="h-more"><summary>${say('More choices')}</summary><div class="h-fields"><div class="h-two">${text('gather', say('Steps gathered before an update'), { type: 'number', placeholder: '1' })}${text('length', ['grpo', 'rloo', 'distillation'].includes(m.id) ? say('Longest answer') : say('Longest example'), { type: 'number' })}${['grpo', 'rloo'].includes(m.id) ? text('tries', say('Answers tried for each question'), { type: 'number', placeholder: '8' }) : nothing}${['dpo', 'kto', 'grpo', 'rloo', 'distillation'].includes(m.id) ? text('beta', 'Beta', { type: 'number' }) : nothing}${text('seed', say('Seed'), { type: 'number', placeholder: '42' })}</div>
          ${select(say('Number format'), plan.precision, [['', say('Usual one')], ['auto', 'auto'], ['bfloat16', 'bfloat16'], ['float16', 'float16'], ['float32', 'float32']], (v) => set({ precision: v }), 'train-precision')}
          <div class="h-two">${select(say('How numbers are changed'), plan.optim, [['', say('Usual one')], ['adamw_torch', 'AdamW'], ['adamw_bnb_8bit', 'AdamW, 8 bit'], ['adafactor', 'Adafactor'], ['lion_8bit', 'Lion, 8 bit'], ['sgd', 'SGD']], (v) => set({ optim: v }), 'train-optim')}${select(say('How the rate falls'), plan.schedule, [['', say('Usual one')], ['linear', say('In a straight line')], ['cosine', say('Along a curve')], ['constant_with_warmup', say('Not at all, after a slow start')], ['cosine_with_restarts', say('Along a curve, again and again')]], (v) => set({ schedule: v }), 'train-schedule')}${text('warmup', say('Steps of slow start'), { type: 'number', placeholder: '0' })}${text('keep', say('Saved steps to keep'), { type: 'number', supporting: say('Leave empty for all of them') })}${m.id === 'sft' ? text('noise', say('Noise in the examples'), { type: 'number', placeholder: '5', supporting: say('A little can make answers better') }) : nothing}</div>
          ${select(say('Graphics cards at once'), plan.cards, ['1', '2', '4', '8'].map((x): [string, string] => [x, x]), (v) => set({ cards: v }), 'train-cards')}${many(plan) ? toggle(say('Split the model over the cards'), plan.split_model, (v) => set({ split_model: v }), say('For models too large for one card. Otherwise each card holds all of it, which is faster.')) : nothing}
          ${m.id === 'sft' ? toggle(say('Put short examples together'), plan.packing, (v) => set({ packing: v }), say('Faster when examples are short')) : nothing}${toggle(say('Use less memory, take longer'), plan.saveMemory, (v) => set({ saveMemory: v }))}
          ${toggle(say('Draw curves while it learns'), plan.report, (v) => set({ report: v }), say('Makes a Space named trackio in your account. It is public.'))}
          ${text('more', say('Other options'), { multiline: true, rows: 3, supporting: say('One part on each line, for example --warmup_steps, then 100 on the next') })}</div></details>`)}
      ${card(html`<h2>${say('Train a small part only')}</h2>${toggle(say('Use an adapter (LoRA)'), plan.peft, (v) => set({ peft: v }), say('Much less memory, and the result is a small file that goes with the model'))}
        ${plan.peft ? html`${select(say('Kind of adapter'), plan.kind, ADAPTERS.map(([k, n, about]): [string, string] => [k, `${n}: ${say(about)}`]), (v) => set({ kind: v }), 'train-kind')}<div class="h-two">${text('r', say('Size (r)'), { type: 'number' })}${plan.kind === 'lora' ? text('alpha', say('Strength (alpha)'), { type: 'number' }) : nothing}</div>${plan.kind === 'lora' ? html`${toggle('DoRA', plan.dora, (v) => set({ dora: v }), say('Often a little better, and slower'))}${toggle('rsLoRA', plan.rslora, (v) => set({ rslora: v }), say('Steadier with a large size'))}` : nothing}${['ia3', 'prompt'].includes(plan.kind) ? nothing : text('layers', say('Parts of the model to teach'), { placeholder: 'q_proj v_proj', supporting: say('Leave empty for the usual ones') })}` : nothing}
        ${select(say('Load the model in fewer bits'), plan.bits, [['', say('No')], ['8', '8 bit'], ['4', '4 bit']], (v) => set({ bits: v }), 'train-bits')}`)}
    </div><div class="h-side">
      ${card(html`<h2>${say('Where it goes')}</h2>${text('name', say('Name of the new model'), { supporting: `${me()?.name ?? say('you')}/${plan.name || '…'}` })}${toggle(say('Only I can see it'), plan.private, (v) => set({ private: v }))}`)}
      ${card(html`<h2>${say('Run it at Hugging Face')}</h2>${load('jobs-hardware', () => get<any[]>('jobs.hardware'), (l) => html`${select(say('Hardware'), plan.flavor, [...(l.some((h) => h.name === plan.flavor) ? [] : [[plan.flavor, plan.flavor] as [string, string]]), ...l.map((h): [string, string] => [h.name, `${h.prettyName ?? h.name}${h.unitCostUSD ? `, $${(h.unitCostUSD * (h.unitLabel === 'minute' ? 60 : 1)).toFixed(2)}/h` : ''}`])], (v) => set({ flavor: v }), 'train-flavor')}`)}
        ${text('hours', say('Stop after this many hours at the latest'), { type: 'number' })}<p class="muted">${say('You pay for each minute it runs. It stops by itself when it is done.')}</p>
        ${wrong.length > 1 ? html`<ul class="h-notes">${wrong.map((x) => html`<li>${x}</li>`)}</ul>` : nothing}
        ${btn(say('Start training'), () => void start(), { icon: 'play_arrow', important: true, disabled: !me() || !!wrong.length, why: !me() ? say('Add an account first') : wrong[0] })}
        ${btn(say('Look over the job first'), () => openAction('job.run', { namespace: me()?.name, dockerImage: 'ghcr.io/astral-sh/uv:python3.12-bookworm', command: trainCommand(plan).join('\n'), flavor: plan.flavor, timeoutSeconds: String(Math.round(Number(plan.hours) * 3600)), secrets: 'HF_TOKEN=' }), { kind: 'text', disabled: !me(), why: say('Add an account first') })}`)}
      ${card(html`<h2>${say('Or on your own computer')}</h2><p class="muted">${say('It needs a graphics card with enough memory. The app fetches what else it needs and uses the account in use here.')}</p>${code(asLine(plan), 'a.sh')}${btn(t('action.copy'), () => copy(asLine(plan), 'Command'), { icon: 'content_copy', kind: 'tonal' })}${runHere(trainCommand(plan).slice(1), say`Train ${plan.name}`, 'train', wrong[0])}`)}
    </div></div>`;
}
