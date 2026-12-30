// Choosing what to download: how large a model, which of its versions, or files by their names, and where
// they go. One press takes the version that suits this computer; the sheet is for choosing another.
import { nothing, TemplateResult } from 'lit';
import { isHelper, pick, siblings, sizeOf, type Variant, variants } from '../../../desktop/src/hf/variants.mjs';
import { canAct } from '../bridge';
import { btn, icon, iconBtn, plain, progress, select, textField, toggle } from '../c';
import { zh } from '../cantonese';
import { t, tp } from '../i18n';
import { redraw } from '../load';
import { openModal } from '../modal';
import { toast } from '../ui';
import { verdict } from '../views/tools/models/fit';
import { html, say } from '../words';
import { addAccount } from './account';
import { get, hub, RepoType, WHY_NO_HUB } from './api';
import { machine, type Machine } from './chat/here';
import { at, bytes } from './format';
import { fail } from './form';
import { me, state } from './state';

type File = { path: string; size: number };
interface Plan { files: File[]; total: number; of: number; commit: string }
export async function startDownload(type: RepoType, repo: string, o: { files?: string[]; include?: string[]; exclude?: string[]; revision?: string; dir?: string; what?: string } = {}): Promise<boolean> {
  const h = hub(), { what, ...rest } = o;
  if (!h) { toast(WHY_NO_HUB, { tone: 'error' }); return false; }
  const r = await h.download({ type, repo, ...rest });
  if (r.ok) toast(what ? tp(`Downloading ${repo}, ${what}`, `下載緊 ${repo}，${what}`) : say`Downloading ${repo}`, { action: say('Show'), onAction: () => { location.hash = at('local', 'downloads'); } });
  else if (!r.cancelled) fail(Object.assign(new Error(r.error), { extra: { needs: r.needs } }));
  return r.ok;
}

let pc: Machine | undefined;
/** What this computer has, asked once. Without the desktop part only its memory is known. */
export const computer = async (): Promise<Machine | undefined> => { if (!pc && canAct()) pc = await machine().catch(() => undefined); return pc; };
/** The version to offer first. For files that are not packed for one computer it is the safest form, once. */
export function suggest(list: Variant[], m?: Machine): Variant | undefined {
  return pick(list, m?.room ?? (state.memory ? state.memory * 0.4 : undefined)) ?? list.find((v) => v.id === 'safetensors') ?? list.find((v) => v.kind === 'safetensors') ?? list.find((v) => v.kind === 'pytorch');
}
const FORMS: Record<string, () => string> = { safetensors: () => 'Safetensors', pytorch: () => 'PyTorch', onnx: () => 'ONNX', gguf: () => 'GGUF', h5: () => 'TensorFlow', msgpack: () => 'Flax', tflite: () => 'TensorFlow Lite', mlmodel: () => 'Core ML' };
export const variantName = (v: Variant): string => (v.helper ? v.first.split('/').pop()! : v.kind === 'gguf' ? v.quant || v.first.split('/').pop()! : `${FORMS[v.kind]?.() ?? v.kind}${v.id.includes('/') ? ` (${v.id.slice(0, v.id.lastIndexOf('/'))})` : ''}`);
/** What a packing means, for people who have not met it. */
export function about(v: Variant): string {
  if (v.helper) return tp('A small helper that makes the model faster. It does not answer by itself', '幫個模型行快啲嘅細檔案，自己唔識答');
  if (v.kind !== 'gguf') return ({ safetensors: tp('As its maker published it, for training and Python programs', '整佢嗰個人發佈嘅原裝，用嚟訓練同 Python 程式'), pytorch: tp('The older form of the same model', '同一個模型嘅舊格式'), onnx: tp('For ONNX Runtime and programs that use it', '俾 ONNX Runtime 同用佢嘅程式') } as Record<string, string>)[v.kind] ?? tp('The same model for another program', '同一個模型，俾第個程式用');
  const n = Number(/\d+/.exec(v.quant.replace(/^UD-/, ''))?.[0] ?? 0);
  if (/F16|BF16|F32/.test(v.quant)) return tp('Not packed, the largest', '冇壓縮，最大'); if (n >= 8) return tp('Nearly as good as the original', '差唔多同原裝一樣好'); if (n >= 5) return tp('A little better than four bits, and larger', '好過四位元少少，亦大啲'); if (n === 4) return tp('Half the size or less, little is lost', '細一半以上，差唔多冇蝕'); return n ? tp('The smallest, with clear mistakes now and then', '最細，間中會明顯出錯') : '';
}
const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

export function openDownload(type: RepoType, first: string): void {
  let repo = first, include = '', exclude = '', revision = 'main', where = 'cache', chosen = '', near = true, sees = '';
  let plan: Plan | undefined, list: Variant[] = [], error = '', needs = '', busy = false, sizes: { id: string; size: string }[] = [], packed: { id: string; downloads?: number }[] = [], m: Machine | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined, turn = 0;
  const v = () => list.find((x) => x.id === chosen), byName = () => chosen === 'names', all = () => chosen === '' || chosen === 'all';
  const files = (): string[] | undefined => { const x = v(); return x ? [...x.files, ...(near && x.near.length ? [x.near[0].path] : [])] : undefined; };
  const total = () => { const x = v(); return x ? x.size + (near && x.near.length ? x.near[0].size : 0) : plan?.total ?? 0; };
  const swap = (id: string) => { repo = id; revision = 'main'; chosen = ''; include = exclude = ''; plan = undefined; list = []; look(); };
  const choice = (id: string, name: string, note: string, size: number, o: { best?: boolean; run?: boolean } = {}): TemplateResult => { const on = chosen === id, f = o.run ? verdict(size, m ? { ...m } : undefined, { name: repo }) : undefined; return html`<label class="h-pickrow ${on ? 'on' : ''}" data-key=${id}><input type="radio" name="version" .checked=${on} @change=${() => { chosen = id; sheet.redraw(); }}><span class="f1"><strong>${name}</strong>${note ? html`<small>${note}</small>` : nothing}</span>${o.best ? html`<span class="status-pill ok">${tp('Suggested', '建議')}</span>` : nothing}${f && f.is !== 'unknown' ? html`<span class="status-pill ${{ well: 'ok', limits: 'warn', unlikely: 'bad' }[f.is]}" title=${f.why}>${{ well: tp('Runs well', '行得順'), limits: tp('Runs with limits', '行得，但有限制'), unlikely: tp('Unlikely to run', '多數行唔到') }[f.is]}</span>` : nothing}<b>${bytes(size)}</b></label>`; };
  const start = async (then?: () => void) => {
    const x = v(), more = { revision, ...(where === 'folder' ? { dir: 'choose' } : {}) }; sheet.close();
    const ok = await startDownload(type, repo, x ? { files: files(), what: variantName(x), ...more } : byName() ? { include: lines(include), exclude: lines(exclude), ...more } : more);
    if (ok) then?.();
  };
  const sheet = openModal((modal) => {
    const best = suggest(list, m), x = v(), runs = x?.kind === 'gguf' && !x.helper && canAct(), bare = !list.some((y) => y.kind === 'gguf');
    // For a model that is only there unpacked, the packed ones come before it.
    const others = packed.length ? html`<details class="h-packed" ?open=${bare}><summary>${tp('Packed smaller, to run on this computer', '壓縮細咗，可以喺呢部電腦行')}</summary><p class="muted">${tp('Made from this model by others. The most used one is first.', '其他人用呢個模型整嘅，最多人用嗰個排第一。')}${bare ? ` ${tp('The original below is not packed, and the chat of this app cannot run it.', '下面嗰個原裝冇壓縮，呢個程式嘅傾偈行唔到佢。')}` : ''}</p><ul class="h-rows small">${packed.map((p) => html`<li><span class="f1">${p.id}</span>${btn(tp('See its versions', '睇佢啲版本'), () => swap(p.id), { kind: bare && p === packed[0] ? 'tonal' : 'text', title: `${tp('See its versions', '睇佢啲版本')}: ${p.id}` })}</li>`)}</ul></details>` : nothing;
    return html`<div class="sheet-head"><h2>${say`Download ${repo}`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => modal.close()}>×</button></div>
    ${sizes.length > 1 ? html`<h3 id="dl-sizes">${tp('How large a model', '要幾大嘅模型')}</h3><div class="row wrap h-chips" role="radiogroup" aria-labelledby="dl-sizes">${sizes.map((s) => html`<button class="h-size ${s.id === repo ? 'on' : ''}" role="radio" aria-checked=${String(s.id === repo)} title=${s.id} @click=${() => { if (s.id !== repo) swap(s.id); }}>${s.size}</button>`)}</div><p class="muted">${tp('More parameters know more, and need more memory. B stands for a thousand million.', '參數越多識得越多，亦要越多記憶體。B 即係十億。')}</p>` : nothing}
    ${busy ? progress() : error ? html`<p class="h-error" role="alert">${zh(error)}</p>${needs === 'token' && !me() ? btn(say('Add your account'), () => void addAccount(() => { look(); }), { kind: 'tonal' }) : needs === 'terms' ? html`<a href=${`#/repo/model/${encodeURIComponent(repo)}`} @click=${() => modal.close()}>${say('Open its page')}</a>` : nothing}` : nothing}
    ${bare ? others : nothing}
    ${list.length && plan ? html`<h3>${tp('Which version', '要邊個版本')}</h3><div class="h-pickrows" role="radiogroup" aria-label=${tp('Which version', '要邊個版本')}>${list.map((y) => choice(y.id, variantName(y), about(y), y.size, { best: y === best && list.length > 1, run: y.kind === 'gguf' && !y.helper }))}
        ${choice('all', tp('Everything', '全部'), tp(`All ${plan.of} files`, `全部 ${plan.of} 個檔案`), plan.total)}</div>
      ${x?.near.length ? toggle(tp('With the part that lets it see pictures', '連埋睇到圖嗰部分'), near, (k) => { near = k; modal.redraw(); }, bytes(x.near[0].size)) : nothing}` : nothing}
    ${bare ? nothing : others}
    <details ?open=${type !== 'model' || byName()}><summary>${tp('Files by name, version and place', '用名揀檔案、版本同位置')}</summary>
      <div class="h-fields">${textField(say('Only these files'), include, (k) => { include = k; chosen = 'names'; look(); }, { placeholder: '*.safetensors, *.json', supporting: say('Leave empty for all of them') })}${textField(say('But not these'), exclude, (k) => { exclude = k; chosen = 'names'; look(); }, { placeholder: '*.bin' })}${textField(say('Version'), revision, (k) => { revision = k || 'main'; look(); })}
      ${select(say('Where to'), where, [['cache', say('The shared Hugging Face cache')], ['folder', say('A folder I choose')]], (k) => { where = k; modal.redraw(); })}</div>
      <p class="muted">${where === 'cache' ? say('Other Hugging Face programs on this computer find it there too.') : say('Ordinary files, easy to move or open.')}</p></details>
    ${plan && !busy ? html`<p role="status"><strong>${bytes(total())}</strong> ${x ? variantName(x) : say`in ${plan.files.length} of ${plan.of} files`}${state.free !== undefined ? html`, ${say`${bytes(state.free)} free`}` : nothing}</p><details><summary>${say('Show the files')}</summary><ul class="h-rows small">${plan.files.filter((f) => !x || files()!.includes(f.path)).slice(0, 300).map((f) => html`<li><code class="f1">${f.path}</code><small>${bytes(f.size)}</small></li>`)}</ul></details>${state.free !== undefined && total() > state.free ? html`<p class="h-error" role="alert">${say('There is not enough space on the drive.')}</p>` : nothing}` : nothing}
    <div class="row end">${btn(t('action.cancel'), () => modal.close(), { kind: 'text' })}${runs ? btn(tp('Download and chat', '下載同傾偈'), () => void start(() => { location.hash = at('chat', 'file', repo, x!.first); }), { kind: 'tonal', icon: 'forum' }) : nothing}${btn(say('Download'), () => void start(), { important: true, icon: 'download', disabled: busy || !plan || (!x && !plan.files.length) })}</div>`; }, { label: say`Download ${repo}`, className: 'sheet wide' });
  const look = () => { clearTimeout(timer); timer = setTimeout(async () => {
    const mine = ++turn, id = repo; busy = true; error = needs = ''; sheet.redraw();
    const [r, pcNow] = await Promise.all([hub()?.planDownload({ type, repo, revision, include: byName() ? lines(include) : [], exclude: byName() ? lines(exclude) : [] }), type === 'model' ? computer() : undefined]);
    if (mine !== turn) return;
    busy = false; m = pcNow;
    if (r?.ok) { plan = r; if (type === 'model' && !byName()) { list = variants(r.files); if (!v() && !all()) chosen = ''; if (chosen === '') chosen = suggest(list, m)?.id ?? 'all'; } else if (!byName()) chosen = 'all'; } else { plan = undefined; list = []; error = r?.error ?? WHY_NO_HUB; needs = r?.needs ?? ''; }
    sheet.redraw(); if (type === 'model' && sees !== id) { sees = id; void family(id); }
  }, plan ? 350 : 0); };
  /** The other sizes of the same model, and the versions others packed from it. */
  async function family(id: string): Promise<void> {
    const [owner, name] = id.split('/'), s = name && sizeOf(name);
    const [near, made] = await Promise.all([s ? get<{ id: string }[]>('models.list', { author: owner, search: s.before.replace(/[-_.]+$/, ''), sort: 'downloads', limit: 100 }).catch(() => []) : [], get<{ id: string; downloads?: number }[]>('models.list', { filter: ['gguf', `base_model:quantized:${id}`], sort: 'downloads', limit: 6 }).catch(() => [])]);
    if (repo !== id) return;
    sizes = siblings(id, near.map((x) => x.id)); packed = made.filter((x) => x.id !== id); sheet.redraw();
  }
  look();
}

/** An older version of the app could take a small helper for the model. Such a download is not the model. */
export const onlyHelper = (d: { type: string; files?: { path: string }[] }): boolean => { const g = d.type === 'model' ? (d.files ?? []).filter((f) => /\.gguf$/i.test(f.path) && !/mmproj/i.test(f.path)) : []; return g.length > 0 && g.every((f) => isHelper(f.path)); };
const asking = new Set<string>(), LARGE = 40e9;
/** One press: the version that suits this computer, at once. What is very large, or needs an answer first, is shown before. */
export async function quick(type: RepoType, repo: string, room?: number): Promise<void> {
  const h = hub(), key = `${type}/${repo}`; if (!h) { toast(WHY_NO_HUB, { tone: 'error' }); return; } if (asking.has(key)) return;
  asking.add(key); redraw();
  try {
    const [r, m] = await Promise.all([h.planDownload({ type, repo, revision: 'main', include: [], exclude: [] }), type === 'model' ? computer() : undefined]);
    const v = r.ok && type === 'model' ? suggest(variants(r.files), room && m ? { ...m, room } : m) : undefined, size = v?.size ?? (r.ok ? r.total : 0);
    if (!r.ok || !r.files.length || size > LARGE || (state.free !== undefined && size > state.free)) { openDownload(type, repo); return; }
    await startDownload(type, repo, v ? { files: [...v.files, ...v.near.slice(0, 1).map((f) => f.path)], what: `${variantName(v)}, ${bytes(size)}` } : { what: bytes(size) });
  } finally { asking.delete(key); redraw(); }
}
/** The button for one press, which tells how far it is once pressed, and the one for choosing. */
export function quickButtons(type: RepoType, repo: string, room?: number): TemplateResult {
  const d = state.downloads.find((x) => x.type === type && x.repo === repo && !onlyHelper(x)), share = d?.total ? Math.round((d.done / d.total) * 100) : 0, h = hub();
  const one = asking.has(`${type}/${repo}`) ? html`<span class="h-quick" role="status">${plain() ? nothing : icon('hourglass_top')}<small>${tp('Asking', '問緊')}</small></span>`
    : d && d.state !== 'done' ? html`<span class="h-quick on"><small>${share}%</small>${d.state === 'running' || d.state === 'waiting' ? iconBtn('pause', `${say('Pause')}: ${repo}`, () => void h?.pauseDownload(d.id)) : iconBtn('play_arrow', `${tp('Go on', '繼續')}: ${repo}`, () => void h?.resumeDownload(d.id))}</span>`
      : d ? iconBtn('download_done', `${tp('Downloaded, show it', '下載咗，睇吓')}: ${repo}`, () => { location.hash = at('local', 'downloads'); })
        : iconBtn('download', `${tp('Quick download', '即刻下載')}: ${repo}`, () => void quick(type, repo, room));
  return html`<span class="h-quicks">${one}${iconBtn('tune', `${tp('Choose size and version', '揀大細同版本')}: ${repo}`, () => openDownload(type, repo))}</span>`;
}
