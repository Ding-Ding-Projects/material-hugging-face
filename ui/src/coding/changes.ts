// What each turn changed, and taking it back: one file, one turn, or everything since the start.
import { nothing, TemplateResult } from 'lit';
import { btn, icon, iconBtn, plain, progress } from '../c';
import { hub } from '../hub/api';
import { bytes } from '../hub/format';
import { tp } from '../i18n';
import { redraw } from '../load';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { confirm, formatTime, toast } from '../ui';
import { html } from '../words';
import { openModal } from '../modal';
import { counts, diffView, HOW } from './parts';
import { type FileChange, href, know, live, run, safe, type Session, type Turn } from './state';

const held = new Map<string, { seq: number; turns: Turn[]; files: FileChange[]; left: string[]; busy?: boolean; error?: string }>(), diffs = new Map<string, any>(), pick = new Map<string, { turn: number; path?: string }>(), find = newSearch();
const bad = (e: unknown) => toast((e as Error).message, { tone: 'error' });
function read(s: Session) {
  const h = held.get(s.id), key = s.turns * 1000 + (live(s) ? 1 : 0) + (s.files?.length ?? 0) * 0.001; if (h && (h.seq === key || h.busy)) return h;
  const n = h ?? { seq: key, turns: [], files: [], left: [] }; n.busy = true; held.set(s.id, n);
  void run<{ turns: Turn[]; files: FileChange[]; left: string[] }>('changes', { id: s.id }).then((r) => held.set(s.id, { ...r, seq: key }), (e) => held.set(s.id, { ...n, seq: key, busy: false, error: e.message })).then(() => { diffs.clear(); redraw(); });
  return n;
}
export async function takeBack(s: Session, turn: number, path?: string): Promise<void> {
  const what = path ? path : turn === 0 ? tp('everything since the start', '由頭到而家嘅所有嘢') : tp(`turn ${turn}`, `第 ${turn} 輪`);
  if (!path && !(await confirm(tp(`Take back ${what}?`, `還原${what}？`), tp('The files go back to how they were. A copy of how they are now is kept, so this can be taken back too.', '啲檔案會變返之前咁。而家嘅樣都會留份，所以呢個都可以再還原。'), tp('Take back', '還原')))) return;
  try { const r = await run<{ done: string[]; failed: { path: string; why: string }[]; later: string[] }>('back', { id: s.id, turn, path }); toast([tp(`${r.done.length} files taken back`, `還原咗 ${r.done.length} 個檔案`), r.failed.length ? tp(`${r.failed.length} could not be`, `${r.failed.length} 個還原唔到`) : '', r.later.length ? tp(`${r.later.length} were changed again since and stay`, `${r.later.length} 個之後又改過，所以留低`) : ''].filter(Boolean).join(', '), { tone: r.failed.length ? 'error' : 'info' }); } catch (e) { bad(e); }
}
export const savePatch = async (s: Session, turn: number): Promise<void> => { try { const { text } = await run<{ text: string }>('patch', { id: s.id, turn }); await hub()!.save(`${s.title.slice(0, 40).replace(/[^\p{L}\p{N} _-]/gu, '')}.patch`, text); } catch (e) { bad(e); } };
/** The parts of a folder that copies leave out. */
export function openLeftOut(): void {
  let text = (know.prefs?.leave ?? []).join('\n');
  openModal((m) => html`<div class="sheet-head"><h2>${tp('Left out of the copies', '備份略過咩')}</h2></div><p>${tp('One name for each line. A folder or file with this name is left out wherever it stands, so changes in it cannot be taken back.', '一行一個名。邊度有呢個名嘅資料夾或者檔案都會略過，入面嘅改動就還原唔到。')}</p><label class="plain-field"><span>${tp('Names', '名')}</span><textarea rows="10" .value=${text} @input=${(e: Event) => { text = (e.target as HTMLTextAreaElement).value; }}></textarea></label><div class="row wrap end">${btn(tp('Cancel', '取消'), () => m.close(), { kind: 'text' })}${btn(tp('Save', '儲存'), () => void run('prefs', { leave: text.split('\n') }).then((p) => { know.prefs = p; m.close(); redraw(); }, bad), { important: true })}</div>`, { label: tp('Left out of the copies', '備份略過咩'), className: 'sheet' });
}
export function changesView(s: Session): TemplateResult {
  const h = read(s), turns = [...h.turns].reverse(), at = pick.get(s.id) ?? { turn: 0 }, now = at.turn === 0 ? undefined : h.turns.find((t) => t.n === at.turn), files = at.turn === 0 ? h.files : now?.files ?? [], still = live(s), found = filterBy(find, files, (f) => f.path, redraw), row = (n: number, ic: string, t: string, sub: string) => html`<li><button class="cd-turn ${at.turn === n ? 'on' : ''}" aria-current=${at.turn === n ? 'true' : nothing} @click=${() => { pick.set(s.id, { turn: n }); redraw(); }}>${plain() ? nothing : icon(ic)}<span><strong>${t}</strong><small>${sub}</small></span></button></li>`;
  return html`<div class="row wrap cd-head"><a class="h-round" href=${href(s)} aria-label=${tp('Back to the session', '返去工作階段')}>${plain() ? tp('Back', '返去') : icon('arrow_back')}</a><h2 class="f1">${tp('Changes in', '改動：')} <span data-user-text>${s.title}</span></h2>${btn(tp('Export as a patch', '匯出做 patch'), () => void savePatch(s, at.turn), { kind: 'text', icon: 'download', disabled: !files.length })}${btn(at.turn === 0 ? tp('Take all back', '全部還原') : tp('Take this turn back', '還原呢一輪'), () => void takeBack(s, at.turn), { kind: 'tonal', icon: 'undo', disabled: !files.length || still })}</div>
    ${still ? html`<p class="muted">${tp('While it works nothing can be taken back. Stop it first, or wait.', '做緊嘢嗰陣還原唔到。停咗佢先，或者等吓。')}</p>` : nothing}${h.error ? html`<p class="cd-bad">${h.error}</p>` : nothing}
    ${s.copies ? html`<div class="cd-changes"><section class="card"><h2>${plain() ? nothing : icon('history')}${tp('Turns', '每一輪')}</h2><ul class="cd-turns">${row(0, 'start', tp('Since the start', '由開頭計'), tp(`${h.files.length} files`, `${h.files.length} 個檔案`))}${turns.map((t) => row(t.n, t.back !== undefined ? 'undo' : 'schedule', t.back !== undefined ? tp(`Taken back, ${formatTime(t.at, { date: false, zone: false })}`, `還原咗，${formatTime(t.at, { date: false, zone: false })}`) : tp(`Turn ${t.n}, ${formatTime(t.at, { date: false, zone: false })}`, `第 ${t.n} 輪，${formatTime(t.at, { date: false, zone: false })}`), t.open ? tp('Working on it', '做緊') : [tp(`${t.files.length} files`, `${t.files.length} 個檔案`), t.git ? tp('and in Git', '同埋 Git') : '', t.error ?? ''].filter(Boolean).join(', ')))}</ul>
        ${h.left.length ? html`<p class="muted">${tp(`Not in the copies: ${h.left.slice(0, 5).join(', ')}${h.left.length > 5 ? '…' : ''}`, `備份冇嘅：${h.left.slice(0, 5).join('、')}${h.left.length > 5 ? '…' : ''}`)}</p>` : nothing}${btn(tp('Choose what is left out', '揀略過咩'), openLeftOut, { kind: 'text', icon: 'tune' })}</section>
      <div class="cd-files">${files.length > 5 ? searchBox({ label: tp('Search files', '搵檔案'), state: find, onChange: redraw, id: 'code-files' }) : nothing}${h.busy && !files.length ? progress() : files.length ? found.items.slice(0, 200).map((f, n) => { const key = `${s.id} ${at.turn} ${f.path}`, open = at.path === f.path || (at.path === undefined && n === 0), d = diffs.get(key);
        if (open && d === undefined) { diffs.set(key, null); void run('diff', { id: s.id, turn: at.turn, path: f.path }).then((r) => diffs.set(key, r), (e) => diffs.set(key, { error: e.message })).then(redraw); }
        return html`<section class="card cd-one" data-key=${key}><header><button class="f1" aria-expanded=${String(open)} @click=${() => { pick.set(s.id, { turn: at.turn, path: open ? '' : f.path }); redraw(); }}>${plain() ? nothing : icon(open ? 'keyboard_arrow_down' : 'chevron_right')}<code>${f.path}</code></button><span class="muted">${HOW[f.how]?.()}</span>${counts(f.add, f.del)}${iconBtn('undo', tp(`Take back ${f.path}`, `還原 ${f.path}`), () => void takeBack(s, at.turn, f.path), still)}</header>${!open ? nothing : !d ? progress() : d.error ? html`<p class="cd-bad">${d.error}</p>` : d.big || d.binary ? html`<p class="muted">${d.binary ? tp('Not text, so only whether it changed is known.', '唔係文字，淨係知改過。') : tp(`Too large to compare here${d.size ? `, ${bytes(d.size)}` : ''}.`, `太大，喺度比較唔到${d.size ? `，${bytes(d.size)}` : ''}。`)}</p>` : diffView(key, { how: 'edit', diff: safe(key, d.text) }, 300)}</section>`; }) : html`<div class="empty">${plain() ? nothing : icon('task_alt')}<p>${still ? tp('The changes of this turn show here when it ends.', '呢輪做完，改動就喺度。') : tp('Nothing changed.', '乜都冇改。')}</p></div>`}</div></div>`
      : html`<p>${tp('This session keeps no copies, so only the steps show what changed.', '呢個工作階段冇留備份，淨係步驟度睇到改咗咩。')}</p>`}`;
}
