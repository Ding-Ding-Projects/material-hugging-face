// A copy of a repository in one of your accounts or organizations. Hugging Face copies it by itself
// where it can; where it cannot, the files go by way of this computer, and which of the two it was is said.
import { nothing } from 'lit';
import { html, say } from '../words';
import { btn, icon, progress, select, textField } from '../c';
import { openModal } from '../modal';
import { toast } from '../ui';
import { jobs } from '../jobs';
import { t } from '../i18n';
import { change, hub, RepoType } from './api';
import { bytes, repoHref } from './format';
import { accountPicker } from './account';
import { me, namespaces, onUpload } from './state';

let n = 0;
export function copySheet(type: RepoType, from: string, sdk?: string): void {
  let owner = me()?.name ?? '', name = from.split('/').pop()!, visibility = 'private', way: 'hub' | 'here' = 'hub', busy = false, error = '', at = 0, step: { step: string; sent: number; total: number; file?: string } | undefined;
  const key = `copy-${Date.now()}-${++n}`;
  const m = openModal((x) => {
    if (!namespaces().includes(owner)) owner = me()?.name ?? '';
    const to = `${owner}/${name.trim()}`, good = /^[\w.-]+\/[A-Za-z0-9](?:[\w.-]{0,94}[A-Za-z0-9])?$/.test(to) && to !== from;
    const done = (how: string) => { x.close(); toast(how, { action: say('Open'), onAction: () => { location.hash = repoHref(type, to); }, timeout: 9000 }); };
    const go = async () => {
      busy = true; error = ''; x.redraw();
      if (way === 'hub') {
        try { await change(`Copy ${from}`, 'repo.duplicate', { repo_type: type, repo_id: from, repository: to, visibility }); done(say`Hugging Face copied it to ${to}.`); return; }
        catch (e) { error = (e as Error).message; way = 'here'; }
      } else {
        const job = jobs.start('Action', `Copy ${from}`, ['Fetching the files'], { icon: 'content_copy', href: repoHref(type, from), stop: () => void hub()!.stopCommit(key) }); at = job;
        const r = await hub()!.copyRepo({ key, type, from, to, owner: me()!.name, visibility, sdk });
        if (r.ok) { jobs.finish(job); done(say`${r.files} files went by way of this computer to ${to}.`); return; }
        jobs.fail(job, r.error ?? ''); error = r.error ?? '';
      }
      busy = false; step = undefined; x.redraw();
    };
    return html`<div class="sheet-head"><h2>${say`Copy ${from}`}</h2><button class="plain-btn sheet-close" aria-label=${t('action.close')} @click=${() => x.close()}>×</button></div>
      ${accountPicker(() => x.redraw())}
      <div class="h-two">${select(say('Owner'), owner, namespaces().map((o): [string, string] => [o, o]), (v) => { owner = v; x.redraw(); }, 'copy-owner')}${textField(say('Name'), name, (v) => { name = v; x.redraw(); }, { id: 'copy-name', supporting: to === from ? say('Choose another name or owner') : to })}
        ${select(say('Who can see it'), visibility, [['private', say('Only you or your organization')], ['public', say('Everyone')]], (v) => { visibility = v; x.redraw(); }, 'copy-visibility')}
        ${select(say('How'), way, [['hub', say('Hugging Face copies it')], ['here', say('Fetch the files here and send them')]], (v) => { way = v as typeof way; x.redraw(); }, 'copy-way')}</div>
      ${way === 'here' ? html`<p class="muted">${say('Slower, and it needs room on this computer. It works when Hugging Face cannot copy it. History, likes and discussions stay behind.')}</p>` : nothing}
      ${error ? html`<p class="h-error" role="alert">${error}</p>${way === 'here' && !busy ? html`<p>${icon('info')} ${say('You can still fetch the files here and send them.')}</p>` : nothing}` : nothing}
      ${busy ? html`${step?.total ? html`<div class="h-bar" role="progressbar" aria-label=${say('Copied')} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round((step.sent / step.total) * 100)}><i style=${`width:${Math.min(100, (step.sent / step.total) * 100)}%`}></i></div><p class="muted" role="status">${step.step === 'fetching' ? say`Fetched ${bytes(step.sent)} of ${bytes(step.total)}` : say`Sent ${bytes(step.sent)} of ${bytes(step.total)}`} ${step.file ? html`<code>${step.file}</code>` : nothing}</p>` : progress()}` : nothing}
      <div class="row end">${busy && way === 'here' ? btn(say('Stop'), () => void hub()!.stopCommit(key), { kind: 'text', icon: 'stop' }) : btn(t('action.cancel'), () => x.close(), { kind: 'text' })}${btn(say('Copy it'), () => void go(), { important: true, disabled: busy || !good || !me(), why: me() ? say('Choose another name or owner') : say('Add an account first') })}</div>`;
  }, { label: say`Copy ${from}`, className: 'sheet', onClose: () => off() });
  const off = onUpload((e) => { if (e.key === key) { step = e; if (at && e.total) jobs.tell(at, { share: e.sent / e.total, detail: `${bytes(e.sent)} / ${bytes(e.total)}` }); m.redraw(); } });
}
