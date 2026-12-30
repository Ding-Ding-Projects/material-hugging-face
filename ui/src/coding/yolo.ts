// Full yolo: one clear screen, one yes, then no more asking, and a sign that stays in sight.
import { nothing, TemplateResult } from 'lit';
import { btn, icon, plain, select } from '../c';
import { tp } from '../i18n';
import { redraw } from '../load';
import { openModal } from '../modal';
import { toast } from '../ui';
import { html } from '../words';
import { duration } from '../hub/format';
import { live, NAMES, run, type Session } from './state';

export type Scope = 'session' | 'folder' | 'always';
export const SCOPES = (folder: string): [string, string][] => [['session', tp('Only this session', '淨係呢個工作階段')], ['folder', tp(`Every session in ${folder.split(/[\\/]/).pop()}`, `喺 ${folder.split(/[\\/]/).pop()} 嘅每個工作階段`)], ['always', tp('Always, in every folder', '永遠，每個資料夾')]];
/** Gives how long it holds, or nothing when the person did not say yes. */
export function askYolo(name: string, folder: string): Promise<Scope | undefined> {
  return new Promise((ok) => {
    let scope: Scope = 'session', said = false; const line = (ic: string, t: string) => html`<li>${plain() ? nothing : icon(ic)}<span>${t}</span></li>`;
    openModal((m) => html`<div class="sheet-head"><h2>${plain() ? nothing : html`<span class="cd-fire">${icon('local_fire_department')}</span>`}${tp('Turn on full yolo?', '開全放手模式？')}</h2></div>
      <p>${tp(`${name} then runs every command without asking and without a sandbox, on this whole computer and with your rights.`, `之後 ${name} 行咩指令都唔會問，亦冇沙盒，成部電腦都掂得到，用嘅係你嘅權限。`)}</p>
      <ul class="cd-lines">${line('hard_drive', tp('It can change or delete anything you can, also outside the folder. That may not be possible to undo.', '你改得到刪得到嘅嘢佢都得，資料夾以外都係。未必救得返。'))}${line('public', tp('It can use the internet and the accounts that are signed in here, for example to send, publish or buy something.', '佢可以上網，用呢度登入咗嘅戶口，例如寄嘢、發佈或者買嘢。'))}${line('history', tp('A copy of the folder is kept before each turn. Only the folder can be taken back with it.', '每輪之前會留份資料夾備份，淨係個資料夾還原得返。'))}${line('stop_circle', tp('A sign stays in sight, and one press stops the agent and everything it started.', '會一直有個牌提住你，撳一下就停晒個助手同佢開嘅所有嘢。'))}</ul>
      ${select(tp('It holds for', '幾耐有效'), scope, SCOPES(folder), (v) => { scope = v as Scope; m.redraw(); })}
      <div class="row wrap end">${btn(tp('Keep asking me', '照問我'), () => m.close(), { kind: 'text' })}<button class="cd-hot" @click=${() => { said = true; m.close(); }}>${plain() ? nothing : icon('local_fire_department')}${tp('Yes, turn on full yolo', '好，開全放手')}</button></div>`, { label: tp('Turn on full yolo?', '開全放手模式？'), className: 'sheet cd-yolo', alert: true, onClose: () => ok(said ? scope : undefined) });
  });
}
const bad = (e: Error) => toast(e.message, { tone: 'error' });
export async function setRights(s: Session, rights: Session['rights']): Promise<void> {
  try { if (rights === 'yolo') { const scope = await askYolo(NAMES[s.tool], s.folder); if (!scope) return; await run('rights', { id: s.id, rights, sure: true, scope }); } else await run('rights', { id: s.id, rights }); } catch (e) { bad(e as Error); } redraw();
}
/** The sign of a session in full yolo. It stands above everything on the pages of coding while it works, and on its own page always. */
export function yoloSign(s: Session): TemplateResult {
  return html`<div class="cd-sign" role="status" data-key=${`y${s.id}`}>${plain() ? nothing : icon('local_fire_department')}<div><strong>${tp('Full yolo is on for', '全放手開咗：')} <span data-user-text>"${s.title}"</span></strong><small>${tp(`It never asks, on this whole computer. ${s.yoloSince ? `On for ${duration(Date.now() - s.yoloSince)}, ` : ''}${s.ran} commands in this session.`, `成部電腦都唔會問你。${s.yoloSince ? `開咗 ${duration(Date.now() - s.yoloSince)}，` : ''}呢個工作階段行咗 ${s.ran} 句指令。`)}${s.scope === 'folder' ? tp(' It holds for this folder.', ' 呢個資料夾都有效。') : s.scope === 'always' ? tp(' It holds for every new session.', ' 每個新工作階段都有效。') : ''}</small></div>
    <button class="cd-plain" @click=${() => void setRights(s, 'ask')}>${tp('Ask me again', '返去問我')}</button><button class="cd-hot out" ?disabled=${!s.live && !live(s)} @click=${() => void run('stop', { id: s.id, all: true }).catch(bad)}>${plain() ? nothing : icon('stop')}${tp('Stop everything', '停晒佢')}</button></div>`;
}
