// How each thing an agent says or does looks. Nothing here talks to the desktop side.
import { nothing, TemplateResult } from 'lit';
import { btn, icon, iconBtn, plain, select, textField } from '../c';
import { duration } from '../hub/format';
import { tp } from '../i18n';
import { redraw } from '../load';
import { rendered } from '../records/rendered';
import { html } from '../words';
import { type FileChange, type Item, type Question, safe } from './state';

const base = (p: string) => p.split('/').pop()!;
export const counts = (add = 0, del = 0): TemplateResult => html`<span class="cd-n"><b class="add">+${add}</b> <b class="del">-${del}</b></span>`;
const more = new Set<string>();
const flip = (k: string) => () => { if (more.has(k)) more.delete(k); else more.add(k); redraw(); };

/** A unified diff as numbered lines. */
export function diffRows(diff: string): { kind: ' ' | '+' | '-' | '@'; n: number | ''; text: string }[] {
  const out: { kind: ' ' | '+' | '-' | '@'; n: number | ''; text: string }[] = []; let a = 1, b = 1;
  for (const l of diff.replace(/\n$/, '').split('\n')) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l); if (m) { a = +m[1]; b = +m[2]; if (out.length) out.push({ kind: '@', n: '', text: '' }); continue; }
    if (/^(---|\+\+\+|diff |index |\\ No newline|new file|deleted file|similarity|rename )/.test(l)) continue;
    if (l[0] === '+') out.push({ kind: '+', n: b++, text: l.slice(1) }); else if (l[0] === '-') out.push({ kind: '-', n: a++, text: l.slice(1) }); else { out.push({ kind: ' ', n: b++, text: l.slice(1) }); a++; }
  }
  return out;
}
export function diffView(key: string, f: { diff?: string; text?: string; how: string }, most = 60): TemplateResult {
  const rows = f.diff !== undefined ? diffRows(f.diff) : (f.text ?? '').replace(/\n$/, '').split('\n').map((text, i) => ({ kind: f.how === 'delete' ? '-' as const : '+' as const, n: i + 1, text })), all = more.has(key), shown = all ? rows : rows.slice(0, most);
  return html`<div class="cd-diff" role="table" aria-label=${tp('What changed', '改咗啲咩')} tabindex="0">${shown.map((r) => (r.kind === '@' ? html`<div class="gap" role="row">⋯</div>` : html`<div role="row" class=${r.kind === '+' ? 'add' : r.kind === '-' ? 'del' : ''}><span>${r.n}</span><i aria-label=${r.kind === '+' ? tp('added', '加咗') : r.kind === '-' ? tp('removed', '刪咗') : nothing}>${r.kind}</i><code>${r.text || ' '}</code></div>`))}</div>
    ${rows.length > most ? html`<button class="cd-more" @click=${flip(key)}>${all ? tp('Show less', '收埋') : tp(`Show all ${rows.length} lines`, `睇晒 ${rows.length} 行`)}</button>` : nothing}`;
}
export const HOW: Record<string, () => string> = { add: () => tp('New', '新'), edit: () => tp('Changed', '改咗'), delete: () => tp('Deleted', '刪咗') };
const STATE: Record<string, () => TemplateResult | typeof nothing> = {
  running: () => html`<span class="cd-spin" role="status" aria-label=${tp('Running', '行緊')}>${plain() ? tp('Running', '行緊') : icon('progress_activity')}</span>`,
  done: () => html`<span class="pill ok">${plain() ? nothing : icon('check_circle')}${tp('Went well', '搞掂')}</span>`, failed: () => html`<span class="pill bad">${plain() ? nothing : icon('error')}${tp('Failed', '唔成功')}</span>`, refused: () => html`<span class="pill">${plain() ? nothing : icon('block')}${tp('You said no', '你話唔好')}</span>`,
};
const byCredit = (i: Item) => (i.credit ? html`<span class="pill cd-credit">${plain() ? nothing : icon('confirmation_number')}${tp(`Yes credit ${i.credit}`, `應承額 ${i.credit}`)}</span>` : nothing);
const card = (i: Item, name: string, title: unknown, sub: unknown, body: unknown, right: unknown): TemplateResult => html`<article class="cd-step ${i.state ?? ''}" data-key=${i.id}><header>${plain() ? nothing : icon(name)}<div><strong>${title}</strong>${sub ? html`<small>${sub}</small>` : nothing}</div>${byCredit(i)}${right}</header>${body}</article>`;
function output(i: Item): TemplateResult | typeof nothing {
  const t = safe(`${i.id}o`, i.output).replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').replace(/\r(?!\n)/g, '\n').replace(/\n+$/, ''); if (!t.trim()) return nothing; const lines = t.split('\n'), key = `${i.id}o`, all = more.has(key), most = i.state === 'running' ? 8 : 12;
  return html`<pre class="cd-out" tabindex="0">${(all ? lines : i.state === 'running' ? lines.slice(-most) : lines.slice(0, most)).join('\n')}</pre>${lines.length > most ? html`<button class="cd-more" @click=${flip(key)}>${all ? tp('Show less', '收埋') : tp(`Show all ${lines.length} lines`, `睇晒 ${lines.length} 行`)}</button>` : nothing}`;
}
const USES: Record<string, [string, () => string]> = { read: ['menu_book', () => tp('Read', '讀咗')], find: ['search', () => tp('Searched', '搵過')], web: ['public', () => tp('Looked on the internet', '上網睇過')], helper: ['smart_toy', () => tp('A helper worked', '幫手做過')], skill: ['school', () => tp('Used a skill', '用咗技能')], picture: ['image', () => tp('Looked at a picture', '睇咗張圖')], plan: ['checklist', () => tp('Changed the plan', '改咗計劃')] };
const NOTES: Record<string, () => string> = { same: () => tp('No file in the folder changed in this turn.', '呢一輪資料夾入面冇檔案改過。'), shorter: () => tp('The history was made shorter, so there is room again.', '紀錄縮短咗，又有位喇。'), stopped: () => tp('You stopped it here.', '你喺呢度停咗佢。'), back: () => tp('Taken back:', '還原咗：'), review: () => tp('It looks over the changes.', '佢睇返啲改動。'), hook: () => tp('A hook of yours added this:', '你嘅鈎加咗：'), warning: () => tp('It says:', '佢話：') };

export function itemView(i: Item, o: { took?: (path: string) => void } = {}): TemplateResult | typeof nothing {
  switch (i.kind) {
    case 'you': return html`<div class="cd-you" data-key=${i.id}><div data-user-text>${i.text}${i.files?.length ? html`<small>${i.files.map((f: string) => html`<span>${plain() ? nothing : icon('attach_file')}${base(String(f).replaceAll('\\', '/'))}</span>`)}</small>` : nothing}</div></div>`;
    case 'text': return i.text?.trim() ? html`<div class="cd-text" data-key=${i.id}>${rendered(safe(i.id, i.text), { label: tp('Answer', '回答') })}</div>` : nothing;
    case 'thought': return i.text?.trim() ? html`<details class="cd-thought" data-key=${i.id}><summary>${plain() ? nothing : icon('psychology')}${tp('What it thought', '佢諗咗啲咩')}</summary><div>${rendered(safe(i.id, i.text), { label: tp('Thoughts', '諗法') })}</div></details>` : nothing;
    case 'run': return card(i, 'terminal', html`<code>${safe(`${i.id}l`, i.line)}</code>`, [i.about, i.folder ? tp(`In ${i.folder}`, `喺 ${i.folder}`) : '', i.took !== undefined && i.took >= 1000 ? duration(i.took) : '', i.code ? tp(`Ended with ${i.code}`, `結束碼 ${i.code}`) : ''].filter(Boolean).join(', '), output(i), STATE[i.state ?? 'done']());
    case 'change': { const f = (i.files ?? []) as FileChange[], add = f.reduce((n, x) => n + (x.add ?? 0), 0), del = f.reduce((n, x) => n + (x.del ?? 0), 0);
      return card(i, 'edit_document', f.length === 1 ? html`${HOW[f[0].how]?.() ?? ''} <code>${f[0].path}</code>` : tp(`${f.length} files`, `${f.length} 個檔案`), i.state === 'refused' ? tp('Not done', '冇做到') : '', html`${f.slice(0, 12).map((x, n) => { const key = `${i.id} ${x.path}`; return f.length === 1 ? diffView(key, { ...x, diff: x.diff && safe(key, x.diff), text: x.text && safe(key, x.text) }, 30) : html`<details class="cd-file" ?open=${n < 2}><summary><code>${x.path}</code>${counts(x.add, x.del)}</summary>${diffView(key, { ...x, diff: x.diff && safe(key, x.diff), text: x.text && safe(key, x.text) }, 30)}</details>`; })}${f.length > 12 ? html`<p class="muted">${tp(`And ${f.length - 12} more, all under Changes.`, `仲有 ${f.length - 12} 個，全部喺「改動」。`)}</p>` : nothing}`, html`${counts(add, del)}${i.state === 'done' ? nothing : STATE[i.state ?? 'done']()}`); }
    case 'use': { const [ic, w] = USES[i.name ?? ''] ?? ['extension', () => i.name ?? '']; return html`<details class="cd-use ${i.state ?? ''}" data-key=${i.id}><summary>${plain() ? nothing : icon(ic)}<span>${w()} ${i.about ? html`<code>${safe(`${i.id}a`, i.about).slice(0, 160)}</code>` : nothing}</span>${byCredit(i)}${i.state === 'done' ? nothing : STATE[i.state ?? 'done']()}</summary>${output(i)}</details>`; }
    case 'error': return html`<p class="cd-bad" role="alert" data-key=${i.id}>${plain() ? nothing : icon('error')}<span>${safe(i.id, i.text)}</span></p>`;
    case 'ask': return i.open ? nothing : i.answer === 'gone' ? html`<p class="cd-note" data-key=${i.id}>${tp('That question ended before an answer.', '嗰條問題未答就完咗。')}</p>` : i.what === 'question' ? html`<p class="cd-note" data-key=${i.id}>${plain() ? nothing : icon('forum')}${i.questions?.[0]?.text ?? i.text}: ${i.answer === 'no' ? tp('no answer', '冇答') : Object.values((i as any).answers ?? {}).flat().join(', ') || tp('answered', '答咗')}</p>` : i.credit || i.answer === 'once' ? nothing : html`<p class="cd-note" data-key=${i.id}>${plain() ? nothing : icon(i.answer === 'session' ? 'verified' : 'block')}${i.answer === 'session' ? tp('You said yes for this whole session.', '你話成個工作階段都得。') : tp('You said no.', '你話唔好。')}</p>`;
    default: return html`<p class="cd-note" data-key=${i.id}>${NOTES[i.what ?? '']?.() ?? ''} ${i.text ? html`<span>${safe(i.id, i.text)}</span>` : nothing}</p>`;
  }
}

// What a person is about to answer, kept while the page draws again.
const answers = new Map<string, Record<string, string[]>>(), whys = new Map<string, string>(), numbers = new Map<string, string>();
const MORE: Record<string, () => string> = { external_directory: () => tp('It wants to go outside of the folder.', '佢想去資料夾以外嘅地方。'), webfetch: () => tp('It wants to read a page on the internet.', '佢想睇網頁。'), websearch: () => tp('It wants to search the internet.', '佢想上網搵嘢。'), doom_loop: () => tp('It did the same thing several times in a row. Shall it go on?', '佢重複做咗同一樣嘢幾次。仲繼續唔繼續？'), task: () => tp('It wants to send off a helper.', '佢想派個幫手去做。'), skill: () => tp('It wants to use a skill.', '佢想用個技能。') };
export type Reply = (choice: string, more?: { answers?: Record<string, any>; next?: number }) => void;
export const PICKS = [5, 10, 25];
export function askView(i: Item, who: string, reply: Reply): TemplateResult {
  const can = (c: string) => i.choices?.includes(c), a = answers.get(i.id) ?? {}, why = whys.get(i.id);
  if (i.what === 'question') {
    const put = (q: Question, v: string[]) => { answers.set(i.id, { ...a, [q.id]: v }); redraw(); }, full = (i.questions ?? []).every((q) => a[q.id]?.some((x) => x.trim()));
    return html`<section class="cd-ask" role="alertdialog" aria-label=${tp(`${who} asks you`, `${who} 問你`)} data-key=${i.id}><h2>${plain() ? nothing : icon('forum')}${tp(`${who} asks you`, `${who} 問你`)}</h2>${i.text ? html`<p>${i.text}</p>` : nothing}
      ${(i.questions ?? []).map((q) => { const v = a[q.id] ?? [], own = v.find((x) => !q.options.some((o) => o.label === x)) ?? ''; return html`<fieldset><legend>${q.text}</legend>${q.options.map((o) => html`<label class=${v.includes(o.label) ? 'on' : ''}><input type=${q.many ? 'checkbox' : 'radio'} name=${`${i.id}-${q.id}`} .checked=${v.includes(o.label)} @change=${() => put(q, q.many ? (v.includes(o.label) ? v.filter((x) => x !== o.label) : [...v, o.label]) : [o.label])}><span><strong>${o.label}</strong>${o.about ? html`<small>${o.about}</small>` : nothing}</span></label>`)}
        ${q.free ? textField(q.options.length ? tp('Or in your own words', '或者自己寫') : tp('Your answer', '你嘅答案'), own, (x) => put(q, [...(q.many ? v.filter((y) => q.options.some((o) => o.label === y)) : []), ...(x ? [x] : [])]), { type: q.secret ? 'password' : undefined }) : nothing}</fieldset>`; })}
      <div class="row wrap">${btn(tp('Answer', '答'), () => reply('once', { answers: a }), { icon: 'send', important: true, disabled: !full })}${can('no') ? btn(tp('Do not answer', '唔答'), () => reply('no'), { kind: 'text' }) : nothing}</div></section>`;
  }
  const title = i.what === 'change' ? tp('May it change this?', '可唔可以咁改？') : i.what === 'run' ? tp('May it run this?', '可唔可以行呢句？') : tp('May it do this?', '可唔可以做呢樣？'), num = numbers.get('n') ?? '10', n = Number(num);
  const fact = (ic: string, t: unknown) => html`<li>${plain() ? nothing : icon(ic)}<span>${t}</span></li>`;
  return html`<section class="cd-ask" role="alertdialog" aria-label=${title} data-key=${i.id}><h2>${plain() ? nothing : icon('shield')}${title}</h2>
    ${i.what === 'change' ? ((i.files ?? []) as FileChange[]).map((f) => html`<details class="cd-file" open><summary><code>${f.path}</code>${counts(f.add, f.del)}</summary>${diffView(`${i.id} ${f.path}`, f, 40)}</details>`) : i.line ? html`<pre class="cd-out big" tabindex="0">${safe(`${i.id}l`, i.line)}</pre>` : nothing}
    <ul>${i.folder ? fact('folder', html`${tp('In', '喺')} <code>${i.folder}</code>`) : nothing}${i.net ? fact('public', tp(`It wants to reach ${i.net}.`, `佢想連去 ${i.net}。`)) : nothing}${i.what === 'more' ? fact('open_in_full', MORE[i.name ?? '']?.() ?? tp('It wants more rights than it has.', '佢想要多啲權限。')) : i.beyond ? fact('open_in_full', tp('This goes beyond what it may do alone in this session.', '呢樣超出咗佢喺呢個工作階段可以自己做嘅範圍。')) : nothing}${i.text ? fact('forum', tp(`${who} says: ${safe(i.id, i.text)}`, `${who} 話：${safe(i.id, i.text)}`)) : nothing}</ul>
    <div class="row wrap">${can('once') ? btn(tp('Yes, once', '好，今次'), () => reply('once'), { icon: 'check', important: true }) : nothing}${can('session') ? btn(tp('Yes, for this session', '好，成個工作階段都得'), () => reply('session'), { kind: 'tonal' }) : nothing}${can('no') ? btn(tp('No', '唔好'), () => reply('no'), { kind: 'tonal', icon: 'close' }) : nothing}${can('no') && why === undefined ? btn(tp('No, and say why', '唔好，講埋點解'), () => { whys.set(i.id, ''); redraw(); }, { kind: 'text' }) : nothing}</div>
    ${why === undefined ? nothing : html`<div class="cd-why">${textField(tp('What should it do instead?', '改做咩好？'), why, (v) => { whys.set(i.id, v); }, { multiline: true, rows: 2 })}${btn(tp('No, do that', '唔好，做呢樣'), () => { const w = whys.get(i.id)?.trim(); reply('no', w ? { answers: { why: w } } : {}); }, { kind: 'tonal', icon: 'send' })}</div>`}
    ${can('once') ? html`<div class="cd-ahead"><span>${plain() ? nothing : icon('confirmation_number')}${tp('Yes, and give yes credits for the next ones:', '好，之後嘅都俾應承額：')}</span>${PICKS.map((x) => html`<button class="h-pill" @click=${() => reply('once', { next: x })}>${x}</button>`)}<label><span class="sr-only">${tp('Your own number', '自己寫個數')}</span><input type="number" min="1" max="1000" .value=${num} @input=${(e: Event) => { numbers.set('n', (e.target as HTMLInputElement).value); redraw(); }}></label>${btn(tp('Give', '俾'), () => reply('once', { next: n }), { kind: 'text', disabled: !(Number.isInteger(n) && n > 0 && n <= 1000) })}</div>` : nothing}</section>`;
}
export const pickList = (label: string, value: string, options: [string, string][], change: (v: string) => void) => select(label, value, options, change);
export { iconBtn };
