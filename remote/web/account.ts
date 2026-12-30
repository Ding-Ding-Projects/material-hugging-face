// Settings of the page itself: who is signed in, the password, the look, and what the computer on
// screen lets this page do and change.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn, icon, iconBtn, select, textField, toggle } from '@app/c';
import { redraw } from '@app/load';
import { settings } from '@app/settings';
import { confirm, toast } from '@app/ui';
import { card, pageHeader, when } from '@app/views/parts';
import { refuse } from '../shared/rules.mjs';
import { api, ask, here, may, S, signOut, hear, type Answer } from './net';
import { badge, empty, limits, tag } from './parts';
import { homeCard } from './home-screen';
import { told, why } from './say';

interface Device { id: string; agent: string; from: string; made: number; seen: number; me: boolean }
let devices: Device[] | undefined, tries: { at: number; from: string }[] = [], asked = 0, bad: Answer | undefined, show = false; const w = { now: '', next: '' };
async function load(): Promise<void> { asked = Date.now(); const r = await api('devices'); if (r.ok) { devices = r.list; tries = r.tries; redraw(); } }
hear((topic) => { if (topic === 'devices') asked = 0; });
const nameOf = (a: string): string => { const own = /MaterialHuggingFacePhone\/.*(Android|iPhone|iPad)/.exec(a)?.[1]; if (own) return tp(`The app on ${own}`, `${own} 程式`); const b = /Edg\//.test(a) ? 'Edge' : /OPR\//.test(a) ? 'Opera' : /Firefox|FxiOS/.test(a) ? 'Firefox' : /CriOS|Chrome\//.test(a) ? 'Chrome' : /Safari\//.test(a) ? 'Safari' : tp('A browser', '瀏覽器'), o = /iPhone/.test(a) ? 'iPhone' : /iPad/.test(a) ? 'iPad' : /Android/.test(a) ? 'Android' : /Windows/.test(a) ? 'Windows' : /Mac OS/.test(a) ? 'Mac' : /Linux/.test(a) ? 'Linux' : ''; return o ? tp(`${b} on ${o}`, `${o} 嘅 ${b}`) : b; };
const phone = (a: string) => /iPhone|Android|iPad/.test(a);
const where = (f: string) => (/^(127\.|::1|172\.(1[6-9]|2\d|3[01])\.)/.test(f) ? tp('The computer that hosts this page, or through it', '裝住呢版嗰部電腦，或者經佢嚟') : f);
async function change(form: HTMLElement): Promise<void> {
  const v = (id: string) => (form.querySelector(`#${id}`) as HTMLInputElement).value; w.now = v('w-old'); w.next = v('w-new');
  const c = refuse(S.me.name, w.next); if (c) { bad = { ok: false, code: c }; redraw(); return; }
  const r = await api('password', { password: w.now, next: w.next }); bad = r.ok ? undefined : r; if (r.ok) { w.now = w.next = ''; toast(tp('The password is changed. Every other device was signed out.', '密碼改咗，其他裝置全部登出咗。')); void load(); } redraw();
}
interface Offered { id: string; label: string; about?: string; kind: 'switch' | 'pick'; value: any; options?: [string, string][] }
export function accountView(): TemplateResult {
  if (Date.now() - asked > 60_000) queueMicrotask(() => void load());
  const s = settings.get(), c = here(), far = S.topics.settings as { list: Offered[]; agents: boolean } | undefined, others = devices?.filter((d) => !d.me) ?? [];
  const eye = iconBtn(show ? 'visibility_off' : 'visibility', show ? tp('Hide what is typed', '收埋打咗嘅字') : tp('Show what is typed', '顯示打咗嘅字'), () => { show = !show; redraw(); });
  return html`${pageHeader(tp('Settings', '設定'), undefined, html`${btn(tp('All settings of this page', '呢版所有設定'), () => { location.hash = '#/settings/all'; }, { kind: 'tonal', icon: 'tune' })}${btn(tp('Sign out', '登出'), () => void signOut(), { kind: 'text', icon: 'logout' })}`)}
  <div class="w-two even"><div class="col">
    ${card(html`<h2>${tp('Signed in', '登入咗')}</h2>${devices ? html`<ul class="w-rows">${devices.map((d) => html`<li class="w-row" data-key=${d.id}>${badge(phone(d.agent) ? 'smartphone' : 'computer', d.me ? 'P' : 'n')}<div class="f1"><b>${nameOf(d.agent)}</b><small class="muted">${where(d.from)}, ${d.me ? tp('this device', '呢部機') : when(d.seen)}</small></div>${d.me ? tag(tp('You', '你'), 'p') : btn(tp('Throw out', '趕走'), () => void api('device-out', { id: d.id }).then((r) => { if (told(r).ok) void load(); }), { kind: 'text' })}</li>`)}</ul>${others.length ? btn(tp('Throw out everyone but me', '淨係留低我'), () => void confirm(tp('Throw out every other device?', '趕走其他所有裝置？'), tp('They have to sign in again.', '佢哋要再登入過。'), tp('Throw out', '趕走')).then(async (y) => { if (y && told(await api('device-out', { others: true })).ok) void load(); }), { kind: 'outlined', icon: 'lock' }) : nothing}` : empty('devices', tp('One moment…', '等等…'))}`)}
    ${card(html`<h2>${tp('Password', '密碼')}</h2><form class="col" @submit=${(e: Event) => { e.preventDefault(); void change(e.currentTarget as HTMLElement); }}><input type="text" autocomplete="username" .value=${S.me.name} hidden>
      <div class="w-secret">${textField(tp('Password now', '而家嘅密碼'), w.now, (v) => { w.now = v; }, { type: show ? 'text' : 'password', id: 'w-old' })}${eye}</div>${textField(tp('New password', '新密碼'), w.next, (v) => { w.next = v; }, { type: show ? 'text' : 'password', id: 'w-new' })}
      ${bad ? html`<p class="w-bad" role="alert">${icon('warning')}<span>${why(bad)}</span></p>` : nothing}<div class="row wrap">${btn(tp('Change it', '改'), (e) => void change((e.currentTarget as HTMLElement).closest('form')!), { id: 'w-change' })}<small class="muted">${tp('Every other device is signed out then.', '到時其他裝置會全部登出。')}</small></div></form>`)}
    ${card(html`<h2>${tp('Wrong tries', '錯嘅登入')}</h2>${tries.length ? html`<ul class="w-rows">${tries.slice(0, 8).map((x) => html`<li class="w-row">${badge('gpp_maybe', 'e')}<span class="f1">${where(x.from)}</span><small>${when(x.at)}</small></li>`)}</ul>` : html`<p class="muted">${tp('None in the last 7 days.', '過去 7 日冇。')}</p>`}`)}
  </div><div class="col">
    ${card(html`<h2>${tp('Look', '外觀')}</h2>${select(tp('Style', '風格'), s.look, [['modern', tp('Google Material, with a touch of glass', 'Google Material，少少玻璃')], ['plain', tp('Plain, simple and light on memory', '簡單樸素，慳記憶體')]], (v) => settings.set({ look: v as any }), 'w-look')}
      ${select(tp('Language', '語言'), s.language, [['en', 'English'], ['yue', '廣東話'], ['both', 'English · 廣東話']], (v) => settings.set({ language: v as any }), 'w-language')}
      ${select(tp('Light or dark', '光定暗'), s.theme, [['system', tp('As this device', '跟呢部機')], ['light', tp('Light', '光')], ['dark', tp('Dark', '暗')]], (v) => settings.set({ theme: v as any }), 'w-theme')}
      ${select(tp('Movement', '動畫'), String(s.reducedMotion), [['system', tp('As this device', '跟呢部機')], ['on', tp('Less', '少啲')], ['off', tp('All of it', '全部')]], (v) => settings.set({ reducedMotion: v } as any), 'w-motion')}`)}
    ${homeCard()}
    ${c ? card(html`<h2>${tp(`What this page may do on ${c.name}`, `呢版喺 ${c.name} 做得乜`)}</h2>${limits()}<div class="row g16">${badge(c.level === 'control' ? 'edit' : c.level === 'look' ? 'visibility' : 'block', c.level === 'control' ? 'P' : 'n')}<div class="f1"><h3>${c.level === 'control' ? tp('Control', '控制') : c.level === 'look' ? tp('Look only', '淨係睇') : tp('Nothing', '乜都唔得')}</h3><p class="muted">${tp('Set in the app there, and changed only there', '喺嗰邊個程式度設定，亦都淨係嗰度改到')}</p></div></div>
      <dl class="w-kv"><dt>${tp('Coding agents', '寫程式嘅幫手')}</dt><dd>${c.level === 'control' ? tp('Yes, each step asks', '得，每步都會問') : tp('Looking only', '淨係睇')}</dd><dt>${tp('YOLO mode', 'YOLO 模式')}</dt><dd>${tp('Only from the app itself', '淨係由程式本身開')}</dd><dt>${tp('Your tokens and passwords', '你嘅權杖同密碼')}</dt><dd>${tp('Never shown here', '呢度永遠唔會顯示')}</dd></dl>`) : nothing}
    ${far?.list.length ? card(html`<h2>${tp(`Settings of the app on ${c?.name ?? ''}`, `${c?.name ?? ''} 上面個程式嘅設定`)}</h2>${far.list.map((o) => (o.kind === 'switch' ? toggle(o.label, !!o.value, (v) => void ask('settings.set', { id: o.id, value: v }).then(told), o.about) : html`${select(o.label, String(o.value), o.options ?? [], (v) => void ask('settings.set', { id: o.id, value: v }).then(told), `w-far-${o.id}`)}${o.about ? html`<small class="muted">${o.about}</small>` : nothing}`))}${may() ? nothing : html`<p class="muted">${tp('This computer allows looking only.', '呢部電腦淨係畀人睇。')}</p>`}`) : nothing}
  </div></div>`;
}
