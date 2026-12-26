// Trying models that are not chat: pictures, film, sound, and text tools. One form for each kind,
// and results that stay until you clear them. Several can run at the same time.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, progress, select, textField } from '../c';
import { load, redraw } from '../load';
import { card, empty, pageHeader } from '../views/parts';
import { toast } from '../ui';
import { tp } from '../i18n';
import { notifications } from '../notifications';
import { get, hub, WHY_NO_HUB } from './api';
import { at, duration, repoHref } from './format';
import { answer, code } from './form';
import { me } from './state';

interface Task { id: string; gives: string; needs: string[] }
interface Result { key: string; task: string; model: string; provider: string; about: string; busy: boolean; value?: any; urls?: string[]; error?: string; ms?: number; at: number; picture?: string }
interface Given { data: Uint8Array; type: string; url: string; name: string }
const NAMES: Record<string, [string, string, string, string]> = {
  'text-to-image': ['Text to picture', '文字變圖', 'image', 'Pictures'], 'image-to-image': ['Change a picture', '改圖', 'auto_fix_high', 'Pictures'], 'text-to-video': ['Text to film', '文字變片', 'movie', 'Pictures'], 'image-to-video': ['Picture to film', '圖變片', 'animated_images', 'Pictures'],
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

const url = (f: any): string => URL.createObjectURL(new Blob([f.file as BlobPart], { type: f.type }));
async function run(t: Task, model: string): Promise<void> {
  const v = { ...(values.get(t.id) ?? {}) };
  for (const k of ['image', 'audio']) { const g = given.get(`${t.id}:${k}`); if (g) v[k] = { data: g.data, type: g.type }; }
  const r: Result = { key: `run-${Date.now()}`, task: t.id, model, provider: provider.get(t.id) ?? 'auto', about: String(v.prompt ?? v.text ?? v.question ?? given.get(`${t.id}:image`)?.name ?? given.get(`${t.id}:audio`)?.name ?? ''), busy: true, at: Date.now(), picture: given.get(`${t.id}:image`)?.url };
  results.unshift(r); redraw();
  const x = await hub()!.infer({ key: r.key, task: t.id, model, provider: r.provider, values: v });
  r.busy = false; r.ms = x.ms;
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
    const input = (k: string) => (k === 'multi_label' ? select(say(LABEL[k]), String(v[k] ?? ''), [['', say('No')], ['true', say('Yes')]], (x) => { v[k] = x === 'true' ? true : ''; redraw(); }) : textField(say(LABEL[k] ?? k), String(v[k] ?? ''), (x) => { v[k] = x; redraw(); }, { multiline: LONG.has(k), rows: k === 'prompt' || k === 'text' || k === 'context' ? 4 : 3, placeholder: HINT[k] ? say(HINT[k]) : undefined, type: LONG.has(k) || /lang|negative/.test(k) ? 'text' : 'number', id: `infer-${k}` }));
    return html`<a class="h-back" href=${at('inference')}>${icon('arrow_back')}${say('All kinds')}</a>${pageHeader(tp(name[0], name[1]), t.id)}
      <div class="h-split"><section class="card h-side">
        ${load(`infer-models:${t.id}`, () => get<any[]>('models.list', { pipeline_tag: t.id, inference: 'warm', sort: 'trendingScore', limit: 60, expand: ['inferenceProviderMapping', 'likes'] }), (l) => {
          const now = models.get(t.id) ?? l[0]?.id ?? '';
          if (now && !models.has(t.id)) models.set(t.id, now);
          const m = l.find((x) => x.id === now);
          const at1 = (Array.isArray(m?.inferenceProviderMapping) ? m.inferenceProviderMapping.map((p: any) => p.provider) : Object.keys(m?.inferenceProviderMapping ?? {})) as string[];
          return html`${select(say('Model'), now, [...new Set([...(now ? [now] : []), ...l.map((x) => x.id)])].map((x): [string, string] => [x, x]), (x) => { models.set(t.id, x); provider.delete(t.id); if (params[1]) location.hash = at('inference', t.id); redraw(); }, 'infer-model')}
            ${l.length ? nothing : html`<p class="muted">${say('No provider runs a model for this right now. You can still type the name of one.')}</p>${textField(say('Name of the model'), models.get(t.id) ?? '', (x) => { models.set(t.id, x.trim()); redraw(); }, { placeholder: 'owner/name' })}`}
            ${select(say('Provider'), provider.get(t.id) ?? 'auto', [['auto', say('My order on the website')], ...at1.map((p): [string, string] => [p, p])], (x) => { provider.set(t.id, x); redraw(); }, 'infer-provider')}${now ? html`<p><a href=${repoHref('model', now)}>${say('About this model')}</a></p>` : nothing}`;
        })}
        ${t.needs.includes('image') ? filePart(t, 'image') : nothing}${t.needs.includes('audio') ? filePart(t, 'audio') : nothing}${t.needs.includes('question') ? input('question') : nothing}${main.map(input)}
        ${rest.length ? html`<details class="h-more"><summary>${say('More choices')}</summary><div class="h-fields">${rest.map(input)}</div></details>` : nothing}
        ${btn(say('Run'), () => void run(t, models.get(t.id) ?? ''), { icon: 'play_arrow', important: true, disabled: !me() || !models.get(t.id), why: me() ? undefined : say('Add an account first') })}<p class="muted">${say('Each run uses the credits of your account.')}</p></section>
      <div class="h-main">${results.length ? html`<ul class="h-stack">${results.map((r) => html`<li class="card" data-key=${r.key} aria-busy=${String(r.busy)}><div class="row"><span class="h-shape">${icon(NAMES[r.task]?.[2] ?? 'bolt')}</span><span class="f1"><strong>${r.about.slice(0, 120) || tp(NAMES[r.task][0], NAMES[r.task][1])}</strong><small class="muted">${r.model}${r.ms ? html`, ${duration(r.ms)}` : nothing}</small></span>
          ${r.busy ? btn(say('Stop'), () => void hub()!.stopInfer(r.key), { kind: 'text' }) : html`${r.value?.file ? btn(say('Save'), () => void hub()!.save(`${r.task}-${r.at}.${EXT[r.value.type] ?? 'bin'}`, r.value.file), { kind: 'tonal', icon: 'download' }) : nothing}${btn(say('Clear'), () => { for (const u of r.urls ?? []) URL.revokeObjectURL(u); results.splice(results.indexOf(r), 1); redraw(); }, { kind: 'text' })}`}</div>
          ${r.busy ? progress() : r.error ? html`<p class="h-error" role="alert">${r.error}</p>` : show(r, tasks.find((x) => x.id === r.task)!.gives)}</li>`)}</ul>` : empty(say('Results appear here.'), name[2])}</div></div>`;
  });
}
