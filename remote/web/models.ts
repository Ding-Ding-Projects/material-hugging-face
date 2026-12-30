// The models on the computer, and finding more of them.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn, icon, select } from '@app/c';
import { redraw } from '@app/load';
import { filterBy, newSearch, searchBox } from '@app/regex/search-box';
import { card, pageHeader } from '@app/views/parts';
import { ask, may, S, hear, type Answer } from './net';
import { badge, empty, limits, tag, waiting } from './parts';
import { modelRow, type Model } from './now';
import { told, why } from './say';

interface Found { id: string; by: string; about: string; size?: string; fit: 'well' | 'push' | 'no' | 'unknown'; gated: boolean; have: boolean; pick?: string; coming?: number }
const words = newSearch(), q = { fits: 'well', sort: 'downloads' }, own = newSearch(); let list: Found[] | undefined, bad: Answer | undefined, busy = false, asked = 0, timer: ReturnType<typeof setTimeout> | undefined;
hear((topic) => { if (topic === '') { list = undefined; bad = undefined; } });
async function look(): Promise<void> { const mine = ++asked; busy = true; redraw(); const r = await ask('models.search', { ...q, text: words.regex ? '' : words.text }); if (mine !== asked) return; busy = false; bad = r.ok ? undefined : r; list = r.ok ? r.list : list ?? []; redraw(); }
const later = () => { clearTimeout(timer); timer = setTimeout(look, 450); };
const FIT = (f: Found['fit']): TemplateResult | typeof nothing => (f === 'well' ? tag(tp('Runs well', '行得順'), 'p') : f === 'push' ? tag(tp('With a push', '谷下行得'), 't') : f === 'no' ? tag(tp('Too large', '太大')) : nothing);
const found = (m: Found): TemplateResult => html`<li class="w-row w-found" data-key=${m.id}>${badge('deployed_code', 's')}<div class="f1"><b data-user-text>${m.id.split('/').pop()}</b><small class="muted">${m.by}${m.about ? `, ${m.about}` : ''}${m.size ? `, ${m.size}` : ''}</small></div>${FIT(m.fit)}${m.have ? tag(tp('On the disk', '喺磁碟度'), '', 'check') : m.gated ? tag(tp('Terms in the app', '喺程式度接受條款'), '', 'gavel') : may() && m.pick ? btn(tp('Get', '攞'), () => void ask('models.get', { id: m.id, pick: m.pick }).then((r) => { if (told(r).ok) { m.have = false; location.hash = '#/now'; } }), { kind: 'tonal', icon: 'download' }) : nothing}</li>`;
export function modelsView(params: string[]): TemplateResult {
  const more = params[0] === 'find', models = S.topics.models as Model[] | undefined, seg = html`<nav class="w-seg" aria-label=${tp('Models', '模型')}><a href="#/models" aria-current=${more ? nothing : 'page'}>${icon('computer')}${tp('On this computer', '喺呢部電腦')}</a><a href="#/models/find" aria-current=${more ? 'page' : nothing}>${icon('search')}${tp('Find more', '搵多啲')}</a></nav>`;
  if (more && !list && !busy && !bad) queueMicrotask(() => void look());
  const seen = list && (words.regex ? filterBy(words, list, (m) => `${m.id} ${m.about}`, redraw).items : list), mine = models && filterBy(own, models, (m) => `${m.name} ${m.note}`, redraw);
  return html`${pageHeader(tp('Models', '模型'), undefined, seg)}${limits()}
    ${more ? html`<div class="w-find"><div class="f1">${searchBox({ label: tp('Name, link or plain words', '名、連結或者普通字'), state: words, onChange: () => { redraw(); if (!words.regex) later(); }, id: 'w-model-find' })}</div>${select(tp('Fits', '啱唔啱行'), q.fits, [['well', tp('Runs well here', '呢度行得順')], ['push', tp('Can be pushed to run', '谷下都行到')], ['all', tp('Everything', '全部')]], (v) => { q.fits = v; void look(); }, 'w-fits')}${select(tp('Sort', '排序'), q.sort, [['downloads', tp('Most downloaded', '最多人下載')], ['trending', tp('Most talked about', '最多人講')], ['new', tp('Newest', '最新')], ['small', tp('Smallest', '最細')]], (v) => { q.sort = v; void look(); }, 'w-sort')}</div>
      ${bad ? empty('error', why(bad), btn(tp('Try again', '再試'), () => void look(), { kind: 'tonal' })) : !list ? waiting() : seen!.length ? html`<ul class="w-rows ${busy ? 'busy' : ''}" aria-busy=${String(busy)}>${seen!.map(found)}</ul>` : empty('search_off', tp('Nothing fits. Try other words or show everything.', '搵唔到。試下其他字，或者睇晒全部。'))}
      ${card(html`<p class="row g16">${icon('shield')}<span class="f1">${tp('Models whose maker asks you to accept terms are fetched in the desktop app. Terms are accepted there, never from this page.', '要接受條款嘅模型喺桌面程式度攞。條款淨係喺嗰度接受，唔會喺呢版。')}</span></p>`)}`
      : !models ? waiting() : html`${searchBox({ label: tp('Search the models here', '搵呢度嘅模型'), state: own, onChange: redraw, id: 'w-model-own' })}${mine!.items.length ? html`<ul class="w-rows">${mine!.items.map(modelRow)}</ul>` : empty('deployed_code', models.length ? tp('No model matches.', '冇模型啱。') : tp('No model is on this computer yet.', '呢部電腦仲未有模型。'), btn(tp('Find one', '搵一個'), () => { location.hash = '#/models/find'; }, { kind: 'tonal' }))}`}`;
}
