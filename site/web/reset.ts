// The page of the Codex reset meter, its small card on the first page, and the colourful news about it.
// The logic and the shapes are shared with the start page: site/src/reset.js and site/src/meter.js.
import { nothing, TemplateResult } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { html } from '@app/words';
import { tp } from '@app/i18n';
import { cantonese } from '@app/cantonese';
import { btn, chip, icon, plain, textField, toggle } from '@app/c';
import { settings } from '@app/settings';
import { redraw } from '@app/load';
import { openModal } from '@app/modal';
import { pageHeader, empty } from '@app/views/parts';
import { newSearch, searchBox, filterBy } from '@app/regex/search-box';
import { exportData } from '@app/exports';
import { notifications } from '@app/notifications';
import { formatTime, record, sound, toast } from '@app/ui';
import * as R from '../src/reset.js';
import * as M from '../src/meter.js';
type Kind = keyof typeof M.KINDS; type Which = 'five' | 'week'; interface Event1 { id: string; at: number; kind: Kind; text: string; url?: string }
const KINDS = R.KIND_LIST as Kind[], lang = () => (cantonese() ? 'yue' : 'en'), name = (k: Kind) => tp(M.KINDS[k].en, M.KINDS[k].yue), art = (s: string) => (plain() ? nothing : unsafeHTML(s));
const credit = () => html`<span class="cm-credit">${tp('Data: ', '資料：')}<a href=${M.SOURCE} target="_blank" rel="noopener noreferrer">codex-reset.com</a></span>`;

/** Counts by itself every second, so the page around it is left alone. */
class Live extends HTMLElement {
  static observedAttributes = ['at', 'to'];
  private clock?: ReturnType<typeof setInterval>;
  connectedCallback() { this.tell(); this.clock = setInterval(() => this.tell(), 1000); }
  disconnectedCallback() { clearInterval(this.clock); }
  attributeChangedCallback() { if (this.isConnected) this.tell(); }
  tell() { const now = Date.now(), at = this.getAttribute('at'), to = this.getAttribute('to'), text = R.span(at ? now - Number(at) : Number(to) - now, lang()); if (this.textContent !== text) this.textContent = text; if (to && Number(to) <= now && !this.dataset.over) { this.dataset.over = '1'; redraw(); } }
}
if (!customElements.get('cm-live')) customElements.define('cm-live', Live);

/* Reading, and telling what is new */
let fresh = new Set<string>(), party = 0;
const onScreen = () => !document.hidden && [...document.querySelectorAll('.cm-page, .cm-small, .cm-plain')].some((e) => e.checkVisibility?.() ?? true);
async function look(pressed = false): Promise<void> {
  const o = R.own(); if (!o.read || !(pressed || onScreen() || (o.notify && o.met))) return;
  const asking = R.read({ pressed }); if (pressed) redraw(); // the button says that it is reading
  const news = (await asking) as Event1[];
  if (news.length) tell(news); redraw();
}
function tell(news: Event1[]): void {
  fresh = new Set(news.map((e) => (e.id.startsWith('at') ? (R.seen().list as Event1[]).find((x) => x.kind === 'reset')?.id ?? e.id : e.id)));
  if (news.some((e) => e.kind === 'reset')) party = Date.now();
  const o = R.own(), l = o.notify ? news.filter((e) => o.kinds[e.kind]) : []; if (!l.length) return;
  for (const e of l) notifications.add({ source: 'watch', tone: 'info', title: `Codex: ${name(e.kind)}`, detail: `${e.text ? e.text + ' ' : ''}${tp('Data: codex-reset.com', '資料：codex-reset.com')}`, href: '#/reset' });
  sound(l[0].kind === 'reset' ? 'tada' : 'success'); show(l[0], l.length);
}
/** A message in the colour of its kind. It blocks nothing and leaves by itself. */
function show(e: Event1, n: number): void {
  document.querySelector('.cm-news')?.remove(); const x = M.KINDS[e.kind], el = document.createElement('div'); el.className = 'cm cm-news'; el.setAttribute('role', 'status');
  el.style.cssText = `--k:var(--cm-${x.c});--onk:var(--cm-on${x.c})`; if (!plain()) el.innerHTML = M.kindBadge(e.kind);
  const text = document.createElement('div'), b = document.createElement('b'), p = document.createElement('span'), a = document.createElement('a'), c = document.createElement('small');
  b.textContent = `Codex: ${name(e.kind)}`; p.textContent = n > 1 ? tp(`and ${n - 1} more`, `仲有 ${n - 1} 個`) : e.text; a.href = '#/reset'; a.textContent = tp('Open the meter', '打開重置計'); a.addEventListener('click', () => el.remove()); c.innerHTML = M.credit(lang() === 'en');
  text.append(b, p, c); el.append(text, a); document.body.append(el); setTimeout(() => el.remove(), 9000);
}
setTimeout(() => void look(), 400); setInterval(() => void look(), 15_000);
document.addEventListener('visibilitychange', () => void look()); addEventListener('hashchange', () => setTimeout(() => void look(), 400));
R.watch(() => redraw());
const wait = () => Math.max(0, R.nextAsk(true) - Date.now());

/* The parts of the page */
function hero(s: ReturnType<typeof R.seen>): TemplateResult {
  const last = R.lastReset(s), o = R.own(), away = o.read && s.bad > 0, w = wait(), newest = Math.max(s.read ?? 0, s.listRead ?? 0), yay = document.documentElement.dataset.motion !== 'reduced' && party && Date.now() - party < 2500;
  return html`<section class="cm-card cm-hero">${plain() ? nothing : html`<div class="cm-art">${art(M.turn())}</div>`}${yay && !plain() ? art(burst()) : nothing}
    <h2>${tp('Last reset for everyone', '上次全部人重置')}</h2>
    ${last ? html`<p class="cm-big">${lang() === 'yue' ? html`<cm-live at=${last}></cm-live><small>前</small>` : html`<cm-live at=${last}></cm-live> <small>ago</small>`}</p><p>${formatTime(last)}${away ? tp(', as last read', '，上次讀到嘅') : ''}</p>` : html`<p class="cm-big none">${tp('Not known yet', '未知')}</p><p>${!o.read ? tp('Reading is switched off below.', '讀取喺下面熄咗。') : away ? '' : tp('Asking codex-reset.com', '問緊 codex-reset.com')}</p>`}
    <div class="cm-end"><span role="status">${away ? html`<b>${tp('codex-reset.com cannot be reached.', '連唔到 codex-reset.com。')}</b> ` : nothing}${newest ? tp(`Read ${formatTime(newest)}.`, `${formatTime(newest)} 讀取。`) : nothing} ${credit()}</span>
      ${o.read ? btn(R.reading() ? tp('Reading', '讀緊') : away ? tp('Try again', '再試') : tp('Read again', '再讀'), () => { if (wait()) toast(tp(`That site asks for a minute between reads. Try in ${R.span(wait())}.`, `嗰個網站要求每次相隔一分鐘。${R.span(wait(), 'yue')}後再試。`)); else void look(true); }, { kind: 'tonal', icon: 'refresh', disabled: R.reading(), title: w ? tp('At most once a minute', '最多一分鐘一次') : undefined }) : nothing}</div></section>`;
}
const burst = () => { const c = ['gr', 'pk', 'pc', 'sc', 'c3'], s = ['cookie', 'flower', 'burst', 'clover', 'gem', 'sunny', 'puffy']; return `<div class="cm-yay" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * 6.283 + (i % 3) / 5, r = 190 + (i % 4) * 70; return `<i style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r * .7)}px;--r:${(i % 2 ? 1 : -1) * (120 + i * 9)}deg;animation-delay:${(i % 5) * 60}ms;color:var(--cm-${c[i % 5]})">${M.shapeOf(s[i % 7])}</i>`; }).join('')}</div>`; };
const SURE: Record<string, [string, string]> = { low: ['low', '低'], medium: ['medium', '中等'], high: ['high', '高'] };
function estimate(s: ReturnType<typeof R.seen>): TemplateResult {
  const c = R.chances(s), row = (n: number | undefined, en: string, yue: string) => html`<div><dt>${tp(en, yue)}</dt>${n === undefined ? html`<dd class="none">${tp('not known', '未知')}</dd>` : html`<dd>${n}%</dd>${plain() ? html`<progress value=${n} max="100" aria-label=${tp(en, yue)}></progress>` : art(M.waveOf(n))}`}</div>`, any = c.p24 !== undefined || c.p48 !== undefined, sure = c.sure && (SURE[c.sure] ? tp(...SURE[c.sure]) : c.sure);
  return html`<section class="cm-card cm-est"><h2>${tp('Chance of another one', '再有一次嘅機會')}</h2><dl>${row(c.p24, 'Within 24 hours', '24 小時內')}${row(c.p48, 'Within 48 hours', '48 小時內')}</dl>
    <p class="cm-dim">${any ? html`${sure ? tp(`An estimate with ${sure} confidence. `, `估計，信心${sure}。`) : tp('An estimate. ', '估計。')}${tp('A community guess, not OpenAI’s word.', '社群估嘅，唔係 OpenAI 講嘅。')}` : s.now ? tp('An estimate older than a day is not shown, because it no longer means anything.', '過咗一日嘅估計唔會顯示，因為已經冇意思。') : tp('Shown when codex-reset.com answers.', 'codex-reset.com 答咗就會顯示。')}</p>
    <p class="cm-end"><span>${any && c.made ? tp(`Made ${formatTime(c.made)}, read ${formatTime(s.read!)}. `, `${formatTime(c.made)} 估計，${formatTime(s.read!)} 讀取。`) : nothing}${credit()}</span></p></section>`;
}
const TITLE: Record<Which, () => string> = { five: () => tp('Your 5 hours', '你嘅 5 小時'), week: () => tp('Your week', '你嘅一星期') };
function change(which: Which, at: number | undefined): void {
  const before = R.own()[which]; R.setTime(which, at); record('reset meter', at ? `${TITLE[which]()}: ${formatTime(at)}` : `${TITLE[which]()}: ${tp('cleared', '清咗')}`); sound('toggle');
  toast(at ? tp(`Full again ${formatTime(at)}`, `${formatTime(at)} 再滿`) : tp('The time was cleared', '時間清咗'), { action: tp('Undo', '復原'), onAction: () => { R.setOwn({ [which]: before }); } });
}
function mine(which: Which): TemplateResult {
  const w = R.windowOf(which), five = which === 'five', now = btn(w.empty ? tp('My 5 hours start now', '我嘅 5 小時而家開始') : tp('They start now', '而家開始'), () => change('five', Date.now() + R.FIVE), { kind: w.empty || w.over ? 'filled' : 'tonal', icon: 'play_arrow' }), type = btn(w.at ? tp('Change', '改') : tp('Type a time', '打個時間'), () => askTime(which), { kind: !five && w.empty ? 'filled' : 'tonal', icon: 'edit' });
  return html`<section class="cm-card cm-mine ${which}">${w.off || (plain() && w.empty) ? nothing : html`<div class="cm-dial">${plain() ? (w.at ? html`<progress value=${w.part ?? 0} max="1" aria-label=${TITLE[which]()}></progress>` : nothing) : art(M.ringOf(w.at ? w.part : null))}<span>${w.empty ? html`<strong>?</strong>${tp('no time yet', '未有時間')}` : w.over ? html`<strong>${tp('Full', '滿')}</strong>${tp('it should be', '應該係')}` : html`<strong><cm-live to=${w.at}></cm-live></strong>${tp('to go', '之後')}`}</span></div>`}
    <div><h2>${TITLE[which]()}</h2><p>${w.off ? tp('Switched off below.', '喺下面熄咗。') : w.empty ? (five ? tp('Type the time that Codex shows you, or start the clock now.', '打 Codex 顯示嘅時間，或者而家開始計。') : tp('Codex shows when your week starts again. Type that time here.', 'Codex 會顯示你幾時重新計一星期。將個時間打喺度。')) : w.over ? tp(`The time you typed has passed: ${formatTime(w.at!)}. When is the next one?`, `你打嘅時間過咗：${formatTime(w.at!)}。下次係幾時？`) : tp(`Full again ${formatTime(w.at!)}.`, `${formatTime(w.at!)} 再滿。`)}</p>
      ${w.check ? html`<p class="cm-ask">${tp('Everyone was reset after you typed this. Is the time still right?', '你打完之後全部人重置過。個時間仲啱唔啱？')}</p>` : w.again ? html`<p class="cm-ask">${tp(`Same time next week? That would be ${formatTime(w.again)}.`, `下星期同一時間？即係 ${formatTime(w.again)}。`)}</p>` : nothing}
      ${w.off ? nothing : html`<div class="cm-acts">${w.check ? btn(tp('Still right', '仲啱'), () => change(which, w.at), { icon: 'check' }) : w.again ? btn(tp('Yes, use that', '好，用佢'), () => change(which, w.again), { icon: 'check' }) : nothing}${five && (w.empty || w.over) ? html`${now}${type}` : html`${type}${five ? now : nothing}`}</div>`}</div></section>`;
}
const zoneOf = () => { const z = settings.effective().timeZone; return z === 'device' ? undefined : z; };
/** How far the clock of the chosen time zone is ahead of the one of this device, so that typed times mean what the page shows. */
function zoneAhead(now = Date.now()): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zoneOf(), year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, Number(x.value)]));
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute).getTime() - Math.floor(now / 6e4) * 6e4;
}
/** Words or the calendar. The line under them repeats what was understood, and nothing is guessed. */
function askTime(which: Which): void {
  const was = R.own()[which].at; let words = '', at: number | undefined = was;
  const ahead = zoneAhead(), read = (v: string) => { const t = R.typedTime(v, Date.now() + ahead); return t && t - ahead; };
  const local = (t?: number) => { if (!t) return ''; const x = t + ahead; return new Date(x - new Date(x).getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
  const m = openModal((x) => html`<div class="cm-form"><h2>${which === 'five' ? tp('When are your 5 hours full again?', '你嘅 5 小時幾時再滿？') : tp('When is your week full again?', '你嘅一星期幾時再滿？')}</h2><p class="help">${tp('Type /status in Codex, or open Usage in its settings.', '喺 Codex 打 /status，或者打開佢設定入面嘅用量。')}</p>
    ${textField(tp('In words', '用字打'), words, (v) => { words = v; at = v ? read(v) : was; x.redraw(); }, { id: 'cm-words', placeholder: tp('fri 2:30 pm', '星期五 14:30') })}
    <p role="status" id="cm-got">${at && at > Date.now() ? html`<b>${formatTime(at)}</b>, ${tp(`in ${R.span(at - Date.now())}`, `${R.span(at - Date.now(), 'yue')}後`)}` : at ? tp(`${formatTime(at)} has already passed.`, `${formatTime(at)} 已經過咗。`) : tp('Write it like 3 h 20 min, tomorrow 9:00, fri 2:30 pm or 31 Dec 14:30.', '好似咁打：3 個鐘 20 分鐘、聽日 9:00、星期五 14:30 或者 12月31日 14:30。')}</p>
    ${textField(tp('Or pick it', '或者揀'), local(at), (v) => { if (!v) return; words = ''; at = read(v); x.redraw(); }, { id: 'cm-pick', type: 'datetime-local' })}
    <div class="cm-kinds" role="group" aria-label=${tp('Quick times', '快速時間')}>${([[R.HOUR, 'In 1 hour', '1 個鐘後'], [R.FIVE, 'In 5 hours', '5 個鐘後'], [R.WEEK, 'In 7 days', '7 日後']] as [number, string, string][]).filter(([n]) => which === 'week' || n <= R.FIVE).map(([n, en, yue]) => btn(tp(en, yue), () => { words = ''; at = Date.now() + n; x.redraw(); }, { kind: 'outlined' }))}</div>
    <div class="row cm-go2">${was ? btn(tp('Clear', '清除'), () => { m.close(); change(which, undefined); }, { kind: 'text' }) : nothing}${btn(tp('Cancel', '取消'), () => m.close(), { kind: 'text' })}${btn(tp('Keep it', '留低'), () => { if (at && at > Date.now()) { const v = at; m.close(); change(which, v); } }, { icon: 'check', disabled: !at || at <= Date.now(), title: tp('Keep this time', '留低呢個時間') })}</div></div>`, { label: TITLE[which](), className: 'sheet' });
}

/* Updates */
const find = newSearch(); let only = '';
const source = (e: Event1) => (e.url ? html`<a href=${e.url} target="_blank" rel="noopener noreferrer" aria-label="${tp('Source', '出處')}: ${name(e.kind)}, ${formatTime(e.at)}">${tp('Source', '出處')}</a>` : nothing);
function updates(s: ReturnType<typeof R.seen>): TemplateResult {
  const all = s.list as Event1[], { items } = filterBy(find, all.filter((e) => !only || e.kind === only), (e) => `${name(e.kind)} ${e.text} ${formatTime(e.at)}`, redraw), had = KINDS.filter((k) => all.some((e) => e.kind === k) || only === k);
  return html`<section class="cm-updates"><div class="cm-bar2"><h2>${tp('Updates', '最新消息')}</h2>${all.length ? btn(tp('Export', '匯出'), () => exportData('codex-reset', items.map((e) => ({ when: new Date(e.at).toISOString(), kind: M.KINDS[e.kind].en, what: e.text, link: e.url ?? '', source: M.SOURCE }))), { kind: 'text', icon: 'download' }) : nothing}</div>
    ${all.length ? html`<div class="wd-filter">${searchBox({ label: tp('Search updates', '搜尋消息'), state: find, onChange: redraw, id: 'reset-search' })}</div><div class="cm-kinds" role="group" aria-label=${tp('Show', '顯示')}>${chip(tp('Everything', '全部'), !only, () => { only = ''; redraw(); })}${had.map((k) => chip(name(k), only === k, () => { only = only === k ? '' : k; redraw(); }))}</div>
    ${items.length ? html`<ul class="cm-list">${items.map((e) => { const x = M.KINDS[e.kind]; return html`<li class=${fresh.has(e.id) ? 'new' : ''} data-m="reset:${e.id}" style="--k:var(--cm-${x.c});--onk:var(--cm-on${x.c})">${art(M.kindBadge(e.kind))}<div><b>${name(e.kind)}</b> <span class="t" data-user-text>${e.text}</span> <time datetime=${new Date(e.at).toISOString()}>${formatTime(e.at)}</time></div> ${source(e)}</li>`; })}</ul>` : empty(tp('No update says that.', '冇消息係咁講。'), 'search_off')}` : html`<p class="muted">${R.own().read ? tp('Updates show here when codex-reset.com answers.', 'codex-reset.com 答咗，消息就會喺度出現。') : tp('Reading is switched off.', '讀取熄咗。')}</p>`}
    <p class="cm-dim">${credit()}</p></section>`;
}
function choices(): TemplateResult {
  const o = R.own(), set = (p: Parameters<typeof R.setOwn>[0], what: string) => { R.setOwn(p); record('reset meter', what); sound('toggle'); };
  return html`<section class="cm-card cm-set"><h2>${tp('What it may do', '佢可以做乜')}</h2>
    ${toggle(tp('Read codex-reset.com', '讀取 codex-reset.com'), o.read, (v) => { set({ read: v }, v ? 'Reading switched on' : 'Reading switched off'); if (v) void look(); }, tp('At most every five minutes. That site then sees your internet address, as any site you open does. Nothing you type is sent.', '最多五分鐘一次。嗰個網站會見到你嘅網絡地址，同你開任何網站一樣。你打嘅嘢唔會送出。'), 'reset-read')}
    ${toggle(tp('Tell me about updates', '有消息就話我知'), o.notify, (v) => set({ notify: v }, v ? 'News switched on' : 'News switched off'), tp('While this workshop is open, on any page of it.', '呢個工作室開住嗰陣，邊一頁都會。'), 'reset-notify')}
    ${o.notify ? html`<div class="cm-kinds" role="group" aria-label=${tp('Tell me about', '話我知')}>${KINDS.map((k) => chip(name(k), o.kinds[k], () => set({ kinds: { ...o.kinds, [k]: !o.kinds[k] } }, `${M.KINDS[k].en}: ${o.kinds[k] ? 'off' : 'on'}`)))}</div>` : nothing}
    ${(['five', 'week'] as Which[]).map((k) => toggle(TITLE[k](), o[k].on, (v) => set({ [k]: { ...o[k], on: v } }, `${k}: ${v ? 'on' : 'off'}`), k === 'five' ? tp('Not every plan has this limit.', '唔係個個計劃都有呢個上限。') : undefined, `reset-${k}`))}
    <div class="row wrap">${btn(tp('Save my times', '儲存我嘅時間'), () => exportData('codex-reset-times', (['five', 'week'] as Which[]).filter((k) => o[k].at).map((k) => ({ window: k === 'five' ? '5 hours' : 'week', 'full again': new Date(o[k].at!).toISOString() }))), { kind: 'text', icon: 'download', disabled: !o.five.at && !o.week.at, why: tp('There is no time to save yet.', '未有時間可以儲存。') })}${btn(tp('Forget my times', '忘記我嘅時間'), () => { R.setOwn({ five: { ...o.five, at: undefined, typed: undefined }, week: { ...o.week, at: undefined, typed: undefined } }); toast(tp('Your times are gone from this browser', '你嘅時間已經喺呢個瀏覽器刪除'), { action: tp('Undo', '復原'), onAction: () => R.setOwn({ five: o.five, week: o.week }) }); }, { kind: 'text', icon: 'delete', disabled: !o.five.at && !o.week.at })}</div>
    <p class="help">${tp('This meter is not tied to OpenAI or to codex-reset.com. Codex itself always knows your limit best.', '呢個重置計同 OpenAI 同 codex-reset.com 都冇關係。你嘅上限，始終係 Codex 自己最清楚。')} <a href="#/help/codex-reset-meter">${tp('How it works', '點運作')}</a></p></section>`;
}
export function resetView(): TemplateResult {
  if (!R.own().met) queueMicrotask(() => R.setOwn({ met: true }));
  const s = R.seen();
  return html`${pageHeader(tp('Codex reset meter', 'Codex 重置計'), tp('When everyone’s Codex limit was last given back, and when yours fills up. This page cannot see your account: the times are the ones you type, and they stay in this browser.', '上次幾時全部人嘅 Codex 上限重置，同埋你嘅幾時再滿。呢頁睇唔到你個戶口：時間係你打嘅，淨係留喺呢個瀏覽器。'))}
    <div class="cm cm-page"><div class="cm-top">${hero(s)}${estimate(s)}</div><div class="cm-two">${mine('five')}${mine('week')}</div>${updates(s)}${choices()}</div>`;
}
/** The small card for the first page. */
export function resetSmall(): TemplateResult {
  const s = R.seen(), c = R.chances(s), o = R.own(), newest = Math.max(s.read ?? 0, s.listRead ?? 0);
  return html`${unsafeHTML(M.small({ lang: lang(), plain: plain(), now: Date.now(), last: R.lastReset(s), p24: c.p24, p48: c.p48, off: !o.read, away: s.bad > 0, href: '#/reset', read: newest ? tp(`Read ${formatTime(newest)}.`, `${formatTime(newest)} 讀取。`) : '' }))}`;
}
