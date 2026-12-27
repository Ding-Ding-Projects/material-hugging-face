// Trying models that are not chat: pictures, film, sound, and text tools. One form for each kind,
// and results that stay until you clear them. Several can run at the same time.
import { zh } from '../cantonese';
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, iconBtn, progress, select, slider, textField } from '../c';
import { copy } from '../ui';
import { javascript, python } from './infer-code';
import { load, redraw } from '../load';
import { card, empty, pageHeader } from '../views/parts';
import { toast } from '../ui';
import { tp } from '../i18n';
import { jobs } from '../jobs';
import { notifications } from '../notifications';
import { get, hub, WHY_NO_HUB } from './api';
import { at, duration, repoHref } from './format';
import { answer, code } from './form';
import { me } from './state';

interface Task { id: string; gives: string; needs: string[] }
interface Result { key: string; task: string; model: string; provider: string; about: string; busy: boolean; value?: any; urls?: string[]; error?: string; ms?: number; at: number; picture?: string; batch: number; file?: Given }
interface Given { data: Uint8Array; type: string; url: string; name: string }
const NAMES: Record<string, [string, string, string, string]> = {
  'text-to-image': ['Text to picture', '文字變圖', 'image', 'Pictures'], 'image-to-image': ['Change a picture', '改圖', 'wand_stars', 'Pictures'], 'text-to-video': ['Text to film', '文字變片', 'movie', 'Pictures'], 'image-to-video': ['Picture to film', '圖變片', 'animated_images', 'Pictures'],
  'image-classification': ['What is in it', '圖入面係乜', 'image_search', 'Pictures'], 'zero-shot-image-classification': ['Sort a picture', '將圖分類', 'category', 'Pictures'], 'object-detection': ['Find things', '搵物件', 'frame_inspect', 'Pictures'], 'image-segmentation': ['Cut out things', '分割圖片', 'layers', 'Pictures'], 'image-to-text': ['Describe a picture', '描述圖片', 'subtitles', 'Pictures'], 'visual-question-answering': ['Ask about a picture', '問圖片', 'contact_support', 'Pictures'], 'document-question-answering': ['Ask about a document', '問文件', 'quick_reference_all', 'Pictures'],
  'text-to-speech': ['Read aloud', '讀出嚟', 'record_voice_over', 'Sound'], 'automatic-speech-recognition': ['Write down speech', '聽寫', 'hearing', 'Sound'], 'audio-classification': ['What sound is it', '係咩聲', 'graphic_eq', 'Sound'], 'audio-to-audio': ['Change a sound', '改聲', 'equalizer', 'Sound'],
  'text-generation': ['Go on writing', '續寫', 'edit_note', 'Text'], summarization: ['Make it shorter', '摘要', 'summarize', 'Text'], translation: ['Translate', '翻譯', 'translate', 'Text'], 'text-classification': ['Judge a text', '文字分類', 'thumbs_up_down', 'Text'], 'zero-shot-classification': ['Sort a text', '將文字分類', 'label', 'Text'], 'token-classification': ['Find names', '搵名稱', 'person_search', 'Text'], 'question-answering': ['Answer from a text', '喺文章搵答案', 'quiz', 'Text'], 'table-question-answering': ['Answer from a table', '喺表格搵答案', 'table_chart', 'Text'], 'fill-mask': ['Fill the gap', '填空', 'more_horiz', 'Text'], 'feature-extraction': ['Turn into numbers', '變做向量', 'grid_4x4', 'Text'], 'sentence-similarity': ['Compare sentences', '比較句子', 'compare_arrows', 'Text'],
};
const LABEL: Record<string, string> = { prompt: 'Description', negative_prompt: 'What to avoid', width: 'Width', height: 'Height', num_inference_steps: 'Steps', guidance_scale: 'How closely it follows', seed: 'Seed', num_frames: 'Frames', text: 'Text', labels: 'Labels', question: 'Question', context: 'Text to look in', table: 'Table', sentences: 'Sentences to compare', src_lang: 'From language', tgt_lang: 'To language', multi_label: 'More than one may fit', max_new_tokens: 'Longest answer', temperature: 'Temperature', top_p: 'Top P' };
const LONG = new Set(['prompt', 'text', 'labels', 'context', 'table', 'sentences']);
const HINT: Record<string, string> = { labels: 'One on each line', sentences: 'One on each line', table: '{ "City": ["Paris"], "People": ["2 million"] }' };

const values = new Map<string, Record<string, any>>(), models = new Map<string, string>(), provider = new Map<string, string>();
const results: Result[] = [];
const given = new Map<string, Given>();

/** Opens the picture page with its description already written. */
export function drawWith(words: string): void { values.set('text-to-image', { ...(values.get('text-to-image') ?? {}), prompt: words }); location.hash = at('inference', 'text-to-image'); redraw(); }

const url = (f: any): string => URL.createObjectURL(new Blob([f.file as BlobPart], { type: f.type }));
async function run(t: Task, model: string, batch = Date.now(), nth = 0): Promise<void> {
  const v = { ...(values.get(t.id) ?? {}) };
  if (nth && v.seed !== undefined && v.seed !== '') v.seed = Number(v.seed) + nth;
  if (!nth) picked = batch;
  for (const k of ['image', 'audio']) { const g = given.get(`${t.id}:${k}`); if (g) v[k] = { data: g.data, type: g.type }; }
  const r: Result = { key: `run-${batch}-${nth}`, batch, task: t.id, model, provider: provider.get(t.id) ?? 'auto', about: String(v.prompt ?? v.text ?? v.question ?? given.get(`${t.id}:image`)?.name ?? given.get(`${t.id}:audio`)?.name ?? ''), busy: true, at: Date.now(), picture: given.get(`${t.id}:image`)?.url };
  results.unshift(r); redraw();
  const job = jobs.start('Inference', r.about.slice(0, 60) || model, [`Asked ${model}`], { icon: 'bolt', detail: model, href: at('inference', t.id), stop: () => void hub()!.stopInfer(r.key), again: () => run(t, model) });
  const x = await hub()!.infer({ key: r.key, task: t.id, model, provider: r.provider, values: v });
  r.busy = false; r.ms = x.ms; if (x.ok) jobs.finish(job); else jobs.fail(job, x.error ?? '');
  if (x.ok) { r.value = x.value; if (x.value?.file) r.urls = [url(x.value)]; } else r.error = x.error;
  if (!location.hash.startsWith('#/inference')) notifications.add({ source: 'action', tone: x.ok ? 'info' : 'error', title: x.ok ? `${model} is done` : `${model} could not do it`, detail: x.error, href: at('inference', t.id) });
  redraw();
}
async function take(key: string, f: File | undefined): Promise<void> {
  if (!f) return;
  if (f.size > 25_000_000) { toast(say('That file is too large. Up to 25 MB works.'), { tone: 'error' }); return; }
  given.set(key, { data: new Uint8Array(await f.arrayBuffer()), type: f.type, url: URL.createObjectURL(f), name: f.name }); redraw();
}
let mic: MediaRecorder | undefined;
async function record(key: string): Promise<void> {
  if (mic) { mic.stop(); return; }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true }); const parts: Blob[] = [];
    mic = new MediaRecorder(s); mic.ondataavailable = (e) => parts.push(e.data);
    mic.onstop = () => { for (const x of s.getTracks()) x.stop(); mic = undefined; void take(key, new File(parts, 'recording.webm', { type: 'audio/webm' })); };
    mic.start(); redraw();
  } catch { toast(say('The microphone is not available. Check its permission in the settings of this computer.'), { tone: 'error' }); }
}

function filePart(t: Task, k: 'image' | 'audio'): TemplateResult {
  const key = `${t.id}:${k}`, g = given.get(key);
  return html`<div class="h-drop small" @dragover=${(e: Event) => e.preventDefault()} @drop=${(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); void take(key, e.dataTransfer?.files[0]); }}>${g ? k === 'image' ? html`<img src=${g.url} alt=${g.name}>` : html`<audio controls src=${g.url}></audio>` : icon(k === 'image' ? 'add_photo_alternate' : 'audio_file')}
    <div class="row wrap center"><label class="h-pill">${g ? say('Choose another') : k === 'image' ? say('Choose a picture') : say('Choose a sound')}<input type="file" accept="${k}/*" hidden @change=${(e: Event) => void take(key, (e.target as HTMLInputElement).files?.[0])}></label>${k === 'audio' ? html`<button class="h-pill" @click=${() => void record(key)}>${icon(mic ? 'stop_circle' : 'mic')}${mic ? say('Stop recording') : say('Record')}</button>` : nothing}</div></div>`;
}
const bar = (label: string, n: number): TemplateResult => html`<li><span>${label}</span><meter min="0" max="1" value=${n}></meter><small>${(n * 100).toFixed(1)}%</small></li>`;
function show(r: Result, gives: string): TemplateResult {
  const v = r.value;
  if (gives === 'image' && r.urls) return html`<img class="h-made" src=${r.urls[0]} alt=${r.about}>`;
  if (gives === 'video' && r.urls) return html`<video class="h-made" controls loop src=${r.urls[0]}></video>`;
  if (gives === 'audio' && r.urls) return html`<audio controls src=${r.urls[0]}></audio>`;
  if (gives === 'text') { const x = typeof v === 'string' ? v : v?.text ?? v?.generated_text ?? v?.summary_text ?? v?.translation_text ?? v?.[0]?.generated_text; if (typeof x === 'string') return html`<p class="c-plain h-said">${x}</p>`; }
  if (gives === 'labels') { const l = (Array.isArray(v) ? (typeof v[0] === 'number' ? v.map((score: number, i: number) => ({ label: String(values.get(r.task)?.sentences ?? '').split('\n').filter((s: string) => s.trim())[i] ?? `${i + 1}`, score })) : v) : v?.labels ? v.labels.map((label: string, i: number) => ({ label, score: v.scores[i] })) : []) as any[]; if (l.length) return html`<ul class="h-freq wide">${l.slice(0, 20).map((x) => bar(x.label ?? x.token_str ?? x.answer ?? '', x.score ?? 0))}</ul>`; }
  if (gives === 'boxes' && Array.isArray(v) && r.picture) return html`<div class="h-boxes"><img src=${r.picture} alt="" @load=${(e: Event) => { const i = e.target as HTMLImageElement; const p = i.parentElement!; p.style.setProperty('--w', String(i.naturalWidth)); p.style.setProperty('--h', String(i.naturalHeight)); }}>${v.map((b: any, i: number) => html`<span style=${`--x:${b.box.xmin};--y:${b.box.ymin};--r:${b.box.xmax};--b:${b.box.ymax};--hue:${(i * 67) % 360}`}><b>${b.label} ${(b.score * 100).toFixed(0)}%</b></span>`)}</div>`;
  if (gives === 'masks' && Array.isArray(v)) return html`<ul class="h-grid small">${v.map((m: any) => html`<li class="card"><strong>${m.label}</strong>${typeof m.mask === 'string' ? html`<img src=${`data:image/png;base64,${m.mask}`} alt=${m.label}>` : nothing}</li>`)}</ul>`;
  if (gives === 'entities' && Array.isArray(v)) return html`<p class="h-said">${v.map((e: any) => html`<mark>${e.word}<small>${e.entity_group ?? e.entity}</small></mark> `)}</p>`;
  if (gives === 'vector') { const f = Array.isArray(v) ? v.flat(3) as number[] : []; return html`<p>${say`${f.length} numbers`}</p>${code(JSON.stringify(f.slice(0, 64)))}`; }
  return answer(v, 'text');
}
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/wav': 'wav', 'audio/mpeg': 'mp3', 'audio/flac': 'flac', 'audio/x-wav': 'wav' };
let picked = 0, tongue: 'python' | 'javascript' = 'python';
const howMany = new Map<string, number>();
/** What each number may be, for its slider. Left alone, the model keeps its own. */
const SLIDE: Record<string, [number, number, number, number]> = { num_inference_steps: [1, 60, 1, 28], guidance_scale: [0, 20, 0.5, 3.5], num_frames: [8, 160, 8, 80], max_new_tokens: [16, 4096, 16, 512], temperature: [0, 2, 0.1, 0.7], top_p: [0.05, 1, 0.05, 0.95] };
const SHAPES: [string, string, number, number][] = [['Square', '正方', 1024, 1024], ['Wide', '橫', 1344, 768], ['Tall', '直', 768, 1344], ['Photo', '相', 1152, 896]];
const pass = (r: Result, to: string) => { const f = r.value; given.set(`${to}:image`, { data: f.file, type: f.type, url: url(f), name: `made.${EXT[f.type] ?? 'png'}` }); location.hash = at('inference', to); };
const clear = (l: Result[]) => { for (const r of l) { for (const u of r.urls ?? []) URL.revokeObjectURL(u); results.splice(results.indexOf(r), 1); } redraw(); };

function settingsCard(t: Task, v: Record<string, any>, rest: string[]): TemplateResult {
  const set = (k: string, x: any) => { v[k] = x; redraw(); }, sized = rest.includes('width'), own = sized && v.width && !SHAPES.some(([, , w, h]) => w === Number(v.width) && h === Number(v.height));
  return html`<section class="card"><h2>${icon('tune')}${say('Settings')}</h2>
    ${sized ? html`<div role="group" aria-label=${tp('Shape', '形狀')} class="h-shapes">${SHAPES.map(([en, yue, w, h]) => { const on = Number(v.width) === w && Number(v.height) === h; return html`<button class=${on ? 'on' : ''} aria-pressed=${String(on)} @click=${() => { v.width = on ? '' : w; v.height = on ? '' : h; redraw(); }}><i style=${`aspect-ratio:${w}/${h};${w >= h ? 'width:26px' : 'height:26px'}`}></i><span>${tp(en, yue)}</span></button>`; })}</div>
      <details class="h-more" ?open=${!!own}><summary>${tp('Own size', '自訂大細')}</summary><div class="h-fields">${['width', 'height'].map((k) => textField(say(LABEL[k]), String(v[k] ?? ''), (x) => set(k, x), { type: 'number', id: `infer-${k}` }))}</div></details>` : nothing}
    ${rest.filter((k) => k !== 'width' && k !== 'height').map((k) => { const s = SLIDE[k], name = say(LABEL[k] ?? k), has = v[k] !== undefined && v[k] !== '';
      return s ? html`<div class="h-slide">${slider(name, has ? Number(v[k]) : s[3], s[0], s[1], s[2], (x) => set(k, x), `infer-${k}`)}<output>${has ? v[k] : tp('Model', '模型')}</output>${has ? iconBtn('undo', tp(`Leave ${name} to the model`, `${name}交俾模型`), () => set(k, '')) : nothing}</div>`
        : k === 'multi_label' ? select(name, String(v[k] ?? ''), [['', say('No')], ['true', say('Yes')]], (x) => set(k, x === 'true' ? true : ''))
          : textField(name, String(v[k] ?? ''), (x) => set(k, x), { type: /lang|negative/.test(k) ? 'text' : 'number', id: `infer-${k}`, multiline: k === 'negative_prompt', rows: 2 }); })}</section>`;
}
function codeCard(t: Task): TemplateResult {
  const v = values.get(t.id) ?? {}, asked = { task: t.id, model: models.get(t.id) || 'owner/name', provider: provider.get(t.id) ?? 'auto', values: v, file: given.get(`${t.id}:image`)?.name ?? given.get(`${t.id}:audio`)?.name }, text = tongue === 'python' ? python(asked) : javascript(asked);
  return html`<section class="card"><h2>${icon('code')}${tp('The same in code', '用碼寫')}</h2><div class="h-kinds slim" role="group" aria-label=${tp('Language', '語言')}>${(['python', 'javascript'] as const).map((k) => html`<button class=${tongue === k ? 'on' : ''} aria-pressed=${String(tongue === k)} @click=${() => { tongue = k; redraw(); }}>${k === 'python' ? 'Python' : 'JavaScript'}</button>`)}</div>${code(text, tongue === 'python' ? 'a.py' : 'a.js')}<div class="row">${btn(tp('Copy', '複製'), () => void copy(text, 'Code'), { kind: 'tonal', icon: 'content_copy' })}</div></section>`;
}
/** One result with what can be done with it. */
function resultCard(r: Result, gives: string): TemplateResult {
  return html`<li class="h-result" data-key=${r.key} aria-busy=${String(r.busy)}>${r.busy ? html`<div class="h-wait">${icon(NAMES[r.task]?.[2] ?? 'bolt')}${progress()}</div>` : r.error ? html`<p class="h-error" role="alert">${zh(r.error)}</p>` : show(r, gives)}
    <div class="row wrap"><small class="muted f1">${r.model}${r.ms ? html`, ${duration(r.ms)}` : nothing}</small>${r.busy ? btn(say('Stop'), () => void hub()!.stopInfer(r.key), { kind: 'text' }) : html`${r.value?.file ? iconBtn('download', say('Save'), () => void hub()!.save(`${r.task}-${r.at}.${EXT[r.value.type] ?? 'bin'}`, r.value.file)) : nothing}${gives === 'image' && r.urls ? html`${iconBtn('wand_stars', tp('Change it', '改佢'), () => pass(r, 'image-to-image'))}${iconBtn('movie', tp('Make a film of it', '變片'), () => pass(r, 'image-to-video'))}` : nothing}${iconBtn('delete', say('Clear'), () => clear([r]))}`}</div></li>`;
}

export function playgroundView(params: string[]): TemplateResult {
  if (!hub()) return html`${pageHeader(say('Inference'))}${empty(WHY_NO_HUB, 'desktop_windows')}`;
  return load('infer-tasks', () => hub()!.inferTasks(), (tasks: Task[]) => {
    const t = tasks.find((x) => x.id === params[0]);
    const groups = [...new Set(Object.values(NAMES).map((n) => n[3]))];
    if (!t) return html`${pageHeader(say('Inference'), say('Try a model without installing anything. Chat has a page of its own.'))}
      ${params[0] && params[0] !== 'all' ? html`<p class="muted">${say`This app has no form for ${params[0]} yet. The model may still work in code.`}</p>` : nothing}
      ${groups.map((g) => html`<h2>${say(g)}</h2><ul class="h-grid small">${tasks.filter((x) => NAMES[x.id]?.[3] === g).map((x) => html`<li class="h-card"><a href=${at('inference', x.id)}><span class="row"><span class="h-shape">${icon(NAMES[x.id][2])}</span><span class="f1"><strong>${tp(NAMES[x.id][0], NAMES[x.id][1])}</strong><small class="muted">${x.id}</small></span></span></a></li>`)}</ul>`)}`;
    const v = values.get(t.id) ?? {}; values.set(t.id, v);
    if (params[1]) { models.set(t.id, params[1]); }
    const name = NAMES[t.id];
    const main = t.needs.filter((k) => k !== 'image' && k !== 'audio' && LONG.has(k)), rest = t.needs.filter((k) => k !== 'image' && k !== 'audio' && !LONG.has(k) && k !== 'question');
    const input = (k: string) => textField(say(LABEL[k] ?? k), String(v[k] ?? ''), (x) => { v[k] = x; redraw(); }, { multiline: LONG.has(k), rows: k === 'prompt' ? 2 : k === 'text' || k === 'context' ? 4 : 3, placeholder: HINT[k] ? say(HINT[k]) : undefined, id: `infer-${k}` });
    const many = t.gives === 'image' ? howMany.get(t.id) ?? 1 : 1, mine = results.filter((r) => r.task === t.id), batch = mine.some((r) => r.batch === picked) ? picked : mine[0]?.batch, now = mine.filter((r) => r.batch === batch).reverse();
    const older = [...new Map(results.filter((r) => r.batch !== batch || r.task !== t.id).map((r) => [`${r.task}${r.batch}`, r])).values()];
    const start = () => { const b = Date.now(); for (let n = 0; n < many; n++) void run(t, models.get(t.id) ?? '', b, n); };
    return html`<a class="h-back" href=${at('inference')}>${icon('arrow_back')}${say('All kinds')}</a>${pageHeader(tp(name[0], name[1]), t.id)}
      <nav class="h-near" aria-label=${tp('Others like it', '同類')}>${tasks.filter((x) => NAMES[x.id]?.[3] === name[3]).map((x) => html`<a href=${at('inference', x.id)} class=${x.id === t.id ? 'on' : ''} aria-current=${x.id === t.id ? 'page' : nothing}>${icon(NAMES[x.id][2])}<span>${tp(NAMES[x.id][0], NAMES[x.id][1])}</span></a>`)}</nav>
      <div class="h-two-col"><div class="h-main"><section class="card">
        ${load(`infer-models:${t.id}`, () => get<any[]>('models.list', { pipeline_tag: t.id, inference: 'warm', sort: 'trendingScore', limit: 60, expand: ['inferenceProviderMapping', 'likes'] }), (l) => {
          const now = models.get(t.id) ?? l[0]?.id ?? '';
          if (now && !models.has(t.id)) { models.set(t.id, now); queueMicrotask(redraw); }
          const m = l.find((x) => x.id === now);
          const at1 = (Array.isArray(m?.inferenceProviderMapping) ? m.inferenceProviderMapping.map((p: any) => p.provider) : Object.keys(m?.inferenceProviderMapping ?? {})) as string[];
          return html`<div class="h-two">${select(say('Model'), now, [...new Set([...(now ? [now] : []), ...l.map((x) => x.id)])].map((x): [string, string] => [x, x]), (x) => { models.set(t.id, x); provider.delete(t.id); if (params[1]) location.hash = at('inference', t.id); redraw(); }, 'infer-model')}
            ${select(say('Provider'), provider.get(t.id) ?? 'auto', [['auto', say('My order on the website')], ...at1.map((p): [string, string] => [p, p])], (x) => { provider.set(t.id, x); redraw(); }, 'infer-provider')}</div>
            ${l.length ? nothing : html`<p class="muted">${say('No provider runs a model for this right now. You can still type the name of one.')}</p>${textField(say('Name of the model'), models.get(t.id) ?? '', (x) => { models.set(t.id, x.trim()); redraw(); }, { placeholder: 'owner/name' })}`}${now ? html`<p><a href=${repoHref('model', now)}>${say('About this model')}</a></p>` : nothing}`;
        })}
        ${now.length ? html`<ul class="h-results ${now.length > 1 ? 'many' : ''}">${now.map((r) => resultCard(r, t.gives))}</ul>` : t.needs.includes('image') || t.needs.includes('audio') ? nothing : html`<div class="h-stage">${empty(say('Results appear here.'), name[2])}</div>`}
        ${t.needs.includes('image') ? filePart(t, 'image') : nothing}${t.needs.includes('audio') ? filePart(t, 'audio') : nothing}${t.needs.includes('question') ? input('question') : nothing}${main.map(input)}
        <div class="row wrap">${btn(many > 1 ? tp(`Make ${many}`, `整 ${many} 張`) : say('Run'), start, { icon: 'play_arrow', important: true, disabled: !me() || !models.get(t.id), why: me() ? undefined : say('Add an account first') })}
          ${t.gives === 'image' ? html`<div class="h-kinds slim" role="group" aria-label=${tp('How many', '幾多張')}>${[1, 2, 3, 4].map((n) => html`<button class=${many === n ? 'on' : ''} aria-pressed=${String(many === n)} @click=${() => { howMany.set(t.id, n); redraw(); }}>${n}</button>`)}</div>` : nothing}<small class="muted f1">${many > 1 ? tp(`Uses the credits of your account ${many} times.`, `會用你帳戶嘅額度 ${many} 次。`) : say('Each run uses the credits of your account.')}</small></div></section></div>
      <div class="h-side">${rest.length ? settingsCard(t, v, rest) : nothing}${codeCard(t)}
        ${older.length ? html`<section class="card"><div class="row sb"><h2>${icon('history')}${tp('Tried before', '之前試過')}</h2>${btn(tp('Clear all', '全部清走'), () => clear(older.flatMap((r) => results.filter((x) => x.batch === r.batch && x.task === r.task && !x.busy))), { kind: 'text' })}</div><ul class="h-rows small">${older.slice(0, 12).map((r) => html`<li data-key=${r.key}>${r.urls && tasks.find((x) => x.id === r.task)?.gives === 'image' ? html`<img class="h-thumb" src=${r.urls[0]} alt="">` : html`<span class="h-shape">${icon(NAMES[r.task]?.[2] ?? 'bolt')}</span>`}<a class="f1" href=${at('inference', r.task)} @click=${() => { picked = r.batch; redraw(); }}><strong>${r.about.slice(0, 60) || tp(NAMES[r.task][0], NAMES[r.task][1])}</strong><small class="muted">${r.busy ? tp('Still working', '仲做緊') : r.error ? tp('Did not work', '唔得') : r.model}</small></a></li>`)}</ul></section>` : nothing}</div></div>`;
  });
}
