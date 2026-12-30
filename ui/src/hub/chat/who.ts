// Who answers: a model that is on this computer, one that is fetched with one press, or one at Hugging
// Face through an account. Every way in is here, so a chat never ends with nobody to answer it.
import { nothing, TemplateResult } from 'lit';
import { canAct } from '../../bridge';
import { btn, icon, progress } from '../../c';
import { zh } from '../../cantonese';
import { tp } from '../../i18n';
import { load } from '../../load';
import { openModal } from '../../modal';
import { filterBy, newSearch, searchBox } from '../../regex/search-box';
import { place, share } from '../../../../desktop/src/hf/fits.mjs';
import { verdict } from '../../views/tools/models/fit';
import { html, say } from '../../words';
import { addAccount } from '../account';
import { get, hub } from '../api';
import { bytes } from '../format';
import { findModels } from '../find';
import { me } from '../state';
import { Here, Local, locals, machine, Machine, sameHere } from './here';
import type { Chat } from './store';

/** Models known to answer well for their size, each published by its maker for this kind of use. */
export const STARTERS: { repo: string; name: string; size: number; about: () => string }[] = [
  { repo: 'Qwen/Qwen3-0.6B-GGUF', name: 'Qwen3 0.6B', size: 6.4e8, about: () => tp('Tiny and quick, for trying it out', '好細好快，試吓先') },
  { repo: 'Qwen/Qwen3-1.7B-GGUF', name: 'Qwen3 1.7B', size: 1.83e9, about: () => tp('Small, for short questions', '細隻，問簡單嘢') },
  { repo: 'Qwen/Qwen3-4B-GGUF', name: 'Qwen3 4B', size: 2.5e9, about: () => tp('Good for everyday questions', '日常問嘢啱用') },
  { repo: 'Qwen/Qwen3-8B-GGUF', name: 'Qwen3 8B', size: 5.03e9, about: () => tp('Knows more, takes longer', '識多啲，慢啲') },
  { repo: 'Qwen/Qwen3-14B-GGUF', name: 'Qwen3 14B', size: 9e9, about: () => tp('Strong, wants a good graphics card', '勁，要好嘅顯示卡') },
  { repo: 'Qwen/Qwen3-30B-A3B-GGUF', name: 'Qwen3 30B', size: 1.86e10, about: () => tp('Very strong for its speed, wants much memory', '以佢嘅速度嚟講好勁，要好多記憶體') },
];
/** The one to suggest: the largest that answers quickly here, and is not a long wait before the first word. */
export const suggested = (m?: Machine) => {
  if (!m) return STARTERS[1];
  const quick = (s: (typeof STARTERS)[number]) => { const p = place(s.size, m, { works: share(s.repo) }); return p.where === 'card' ? !m.cards.some((c) => c.shared) || s.size <= m.room : p.group === 'well' && s.size <= 2.6e9; };
  return [...STARTERS].reverse().find((s) => quick(s) && (m.disk === undefined || s.size * 1.1 < m.disk)) ?? STARTERS[0];
};
export interface Choice { here?: Here; name?: string; model?: string; provider?: string }
export function use(c: Chat, x: Choice): void {
  if (x.here) { c.here = x.here; c.server = x.here.kind === 'server' ? x.here.url : 'http://127.0.0.1:11434'; c.model = x.here.kind === 'server' || x.here.kind === 'ollama' ? x.here.model : x.name ?? (x.here.kind === 'repo' ? x.here.repo : x.here.path.split(/[\\/]/).pop()!.replace(/\.gguf$/i, '')); }
  else { c.here = undefined; c.server = undefined; c.model = x.model!; c.provider = x.provider ?? 'fastest'; }
}
/** Whether somebody can answer this chat as it is. */
export const canAnswer = (c: Chat): boolean => !!hub() && !!c.model && (!!c.here || !!c.server || !!me());

const find = newSearch(), findHub = { text: '', busy: false, error: '', list: undefined as { id: string; downloads?: number; size?: number }[] | undefined };
export function openWho(c: Chat, done: () => void, o: { why?: string } = {}): void {
  let timer: ReturnType<typeof setTimeout> | undefined, turn = 0; find.text = ''; findHub.list = undefined; findHub.error = '';
  openModal((modal) => {
    const pick = (x: Choice) => { use(c, x); modal.close(); done(); };
    const online = () => {
      const q = find.regex ? '' : find.text.trim(); if (q === findHub.text) return; findHub.text = q; clearTimeout(timer); const mine = ++turn;
      if (q.length < 2 || !hub()) { findHub.list = undefined; findHub.busy = false; return; }
      findHub.busy = true;
      timer = setTimeout(() => void findModels(q, { gguf: true, limit: 12 }, get).then((l) => { if (mine === turn) { findHub.list = l.items; findHub.error = ''; } }, (e) => { if (mine === turn) findHub.error = (e as Error).message; }).then(() => { if (mine === turn) { findHub.busy = false; modal.redraw(); } }), 350);
    };
    online();
    const row = (key: string, i: string, name: string, about: TemplateResult | string, label: string, run: () => void, o: { on?: boolean; pill?: TemplateResult | typeof nothing; important?: boolean } = {}) => html`<li data-key=${key} class=${o.on ? 'on' : ''}><span class="h-shape type-model">${icon(i)}</span><span class="f1"><strong data-user-text>${name}</strong><small>${about}</small></span>${o.pill ?? nothing}${o.on ? html`<span class="badge good">${icon('check')}${tp('In use', '用緊')}</span>` : btn(label, run, { kind: o.important ? undefined : 'tonal', title: `${label}: ${name}` })}</li>`;
    return html`<div class="sheet-head"><h2>${tp('Who should answer?', '邊個答好？')}</h2><button class="plain-btn sheet-close" aria-label=${say('Close')} @click=${() => modal.close()}>×</button></div>
      ${o.why ? html`<p>${o.why}</p>` : nothing}
      ${searchBox({ label: tp('Search models here and at Hugging Face', '搵呢度同 Hugging Face 嘅模型'), state: find, onChange: () => modal.redraw(), id: 'who-search' })}
      ${canAct() ? load('here-list', locals, (l) => { const f = filterBy(find, l, (x: Local) => `${x.name} ${x.repo ?? ''} ${x.from}`, () => modal.redraw()).items; return l.length ? html`<h3>${tp('On this computer', '喺呢部電腦')}</h3>${f.length ? html`<ul class="c-who">${f.map((x) => row(`here ${x.from} ${x.name}`, 'memory', x.name, x.half ? tp(`Its download was stopped${x.size ? ` at ${bytes(x.size)}` : ''}, in the form for other programs. One press fetches a smaller version that runs here instead.`, `下載停咗${x.size ? `喺 ${bytes(x.size)}` : ''}，而且係俾其他程式用嘅格式。撳一下就改為攞個喺呢度行到嘅細版本。`) : x.original ? tp(`${x.size ? `${bytes(x.size)} here, ` : ''}in the form for other programs. One press fetches the version that runs here.`, `${x.size ? `呢度有 ${bytes(x.size)}，` : ''}係俾其他程式用嘅格式。撳一下就攞喺呢度行到嘅版本。`) : [x.from, x.size ? bytes(x.size) : '', x.running ? tp('running', '行緊') : x.group === 'no' ? tp('too large for this computer', '對呢部電腦嚟講太大') : x.group === 'push' ? tp('starts when you ask, slow here', '問佢就會開，呢度會慢') : tp('starts when you ask', '問佢就會開')].filter(Boolean).join(', '), x.original ? tp('Get it and chat', '攞同傾偈') : tp('Chat', '傾偈'), () => pick({ here: x.what, name: x.name }), { on: sameHere(x.what, c.here), important: !find.text && l.length < 3 && !x.original }))}</ul>` : html`<p class="muted">${tp('None of them matches.', '冇一個啱。')}</p>`}` : html``; }) : nothing}
      ${canAct() ? load('here-computer', machine, (pc) => { const best = suggested(pc), f = filterBy(find, STARTERS, (x) => `${x.repo} ${x.name}`, () => modal.redraw()).items; return f.length ? html`<h3>${tp('Get one for this computer', '攞個啱呢部電腦嘅')}</h3><p class="muted">${tp('One press fetches it with the program it needs, starts it and answers. Nothing you write leaves this computer.', '撳一下就連佢要嘅程式一齊攞、開好同答你。你寫嘅嘢唔會離開呢部電腦。')}</p><ul class="c-who">${f.map((s) => { const v = verdict(s.size, pc, { name: s.repo }); return row(s.repo, 'download', s.name, `${s.about()}, ${bytes(s.size)}`, tp('Get it and chat', '攞同傾偈'), () => pick({ here: { kind: 'repo', repo: s.repo }, name: s.name }), { on: c.here?.kind === 'repo' && c.here.repo === s.repo, important: s === best, pill: s === best ? html`<span class="status-pill ok" title=${v.why}>${tp('Suggested', '建議')}</span>` : v.is === 'unlikely' ? html`<span class="status-pill bad" title=${v.why}>${tp('Too big', '太大')}</span>` : v.is === 'limits' ? html`<span class="status-pill warn" title=${v.why}>${tp('Slow here', '呢度會慢')}</span>` : nothing }); })}</ul>` : html``; }) : nothing}
      ${findHub.busy ? progress() : findHub.error ? html`<p class="h-error" role="alert">${zh(findHub.error)}</p>` : findHub.list?.length && canAct() ? html`<h3>${tp('Found at Hugging Face, for this computer', '喺 Hugging Face 搵到，可以喺呢部電腦行')}</h3><ul class="c-who">${findHub.list.map((x) => row(x.id, 'download', x.id, tp(`${(x.downloads ?? 0).toLocaleString()} downloads. The version that fits is chosen for you.`, `${(x.downloads ?? 0).toLocaleString()} 次下載。會幫你揀啱嘅版本。`), tp('Get it and chat', '攞同傾偈'), () => pick({ here: { kind: 'repo', repo: x.id }, name: x.id.split('/').pop()! })))}</ul>` : nothing}
      <h3>${tp('At Hugging Face', '喺 Hugging Face')}</h3>
      ${me() ? load('router-models', () => get<{ data: any[] }>('router.models').then((r) => r.data), (l) => { const f = filterBy(find, l, (x: any) => x.id, () => modal.redraw()).items; return f.length ? html`<ul class="c-who">${f.slice(0, find.text ? 40 : 8).map((x: any) => row(`hub ${x.id}`, 'cloud', x.id, tp(`${x.providers.length} providers, uses the credits of your account`, `${x.providers.length} 個供應商，用你戶口嘅額度`), tp('Chat', '傾偈'), () => pick({ model: x.id }), { on: !c.here && !c.server && c.model === x.id }))}</ul>${!find.text && f.length > 8 ? html`<p class="muted">${tp(`${f.length - 8} more, search to find them`, `仲有 ${f.length - 8} 個，搵先見到`)}</p>` : nothing}` : html`<p class="muted">${tp('No running model there matches.', '嗰邊行緊嘅冇一個啱。')}</p>`; })
        : html`<p>${say('Models at Hugging Face answer through your account. A model on this computer needs none.')}</p><div class="row">${btn(say('Add your account'), () => void addAccount(() => { modal.redraw(); }), { kind: 'tonal', icon: 'person_add' })}</div>`}`;
  }, { label: tp('Who should answer?', '邊個答好？'), className: 'sheet wide' });
}
