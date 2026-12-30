// The first page: make the owner account, or sign in.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn, icon, iconBtn, plain, textField, toggle } from '@app/c';
import { redraw } from '@app/load';
import { refuse, strength } from '../shared/rules.mjs';
import { enter, S, type Answer } from './net';
import { why } from './say';
import { blob, mark } from './parts';

const f = { name: '', word: '', again: '', stay: true, show: false }; let bad: Answer | undefined, busy = false, until = 0, tick: ReturnType<typeof setInterval> | undefined;
const say = (r: Answer | undefined) => { bad = r; if (r?.wait) { until = Date.now() + r.wait * 1000; tick ??= setInterval(() => { if (Date.now() >= until) { clearInterval(tick); tick = undefined; bad = undefined; } redraw(); }, 1000); } redraw(); };
async function go(first: boolean, form: HTMLFormElement): Promise<void> {
  // A password manager fills the boxes without telling anybody, so they are read here.
  const value = (id: string) => (form.querySelector(`#${id}`) as HTMLInputElement | null)?.value ?? '';
  f.name = value('w-name'); f.word = value('w-word'); if (first) f.again = value('w-again');
  if (busy || Date.now() < until) return;
  if (first) { const c = refuse(f.name, f.word); if (c) { say({ ok: false, code: c }); return; } if (f.word !== f.again) { say({ ok: false, error: tp('The two passwords are not the same.', '兩次密碼唔同。') }); return; } }
  busy = true; redraw(); const r = await enter(first ? 'register' : 'sign-in', { username: f.name, password: f.word, stay: first || f.stay }); busy = false;
  if (r.ok) { Object.assign(f, { word: '', again: '', show: false }); bad = undefined; redraw(); } else { if (r.code === 'closed') S.phase = 'out'; say(r); }
}
const secret = (label: string, id: string, value: string, set: (v: string) => void, eye = false): TemplateResult => html`<div class="w-secret">${textField(label, value, set, { type: f.show ? 'text' : 'password', id })}${eye ? iconBtn(f.show ? 'visibility_off' : 'visibility', f.show ? tp('Hide what is typed', '收埋打咗嘅字') : tp('Show what is typed', '顯示打咗嘅字'), () => { f.show = !f.show; redraw(); }) : nothing}</div>`;
export function enterView(): TemplateResult {
  const first = S.phase === 'register', s = strength(f.word, f.name), words = [tp('Too easy', '太易估'), tp('Weak', '弱'), tp('Good', '好'), tp('Strong', '強'), tp('Very strong', '好強')];
  const left = Math.ceil((until - Date.now()) / 1000);
  const points: [string, string][] = [['computer', tp('See and steer what each computer does', '睇住同控制每部電腦做緊乜')], ['forum', tp('Chat with the models on it, in the same conversations', '同上面嘅模型傾偈，用返同一啲對話')], ['smart_toy', tp('Let Codex and OpenCode work, and approve each step', '叫 Codex 同 OpenCode 做嘢，每步由你批准')]];
  return html`<main class="w-enter" id="content">
    ${plain() ? nothing : html`<section class="w-hero">${blob()}<div class="w-mark">${mark()}<strong>Material Hugging Face</strong></div><div class="w-say"><p class="w-big">${first ? tp('Your apps, from any browser', '喺邊個瀏覽器都用到你嘅程式') : tp('Welcome back', '歡迎返嚟')}</p><p>${tp('Everything stays on your own computers. This page only passes on what you press.', '所有嘢都留喺你自己啲電腦。呢版淨係傳達你撳嘅嘢。')}</p><ul>${points.map(([i, x]) => html`<li>${icon(i)}<span>${x}</span></li>`)}</ul></div></section>`}
    <form class="w-form" novalidate @submit=${(e: Event) => { e.preventDefault(); void go(first, e.currentTarget as HTMLFormElement); }} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && (e.target as HTMLElement).closest('md-outlined-text-field, input')) { e.preventDefault(); void go(first, e.currentTarget as HTMLFormElement); } }}>
      <header><h1>${first ? tp('Make the owner account', '整個主人戶口') : tp('Sign in', '登入')}</h1><p class="muted">${first ? tp('You are the first one here, so this page becomes yours. Nobody else can register after you.', '你係第一個嚟，所以呢版就係你嘅。之後冇人再登記到。') : tp('Use the username and password of the owner account.', '用主人戶口嘅用戶名同密碼。')}</p></header>
      ${bad ? html`<p class="w-bad" role="alert">${icon('warning')}<span>${left > 0 && bad.wait ? why({ ...bad, wait: left }) : why(bad)}</span></p>` : nothing}
      ${textField(tp('Username', '用戶名'), f.name, (v) => { f.name = v; }, { id: 'w-name' })}
      ${secret(tp('Password', '密碼'), 'w-word', f.word, (v) => { f.word = v; if (first) redraw(); }, true)}
      ${first ? html`<div class="w-strength" role="status" data-s=${f.word ? s : 0}><span aria-hidden="true"><i style=${`width:${f.word ? 10 + s * 22.5 : 0}%`}></i></span><b>${f.word ? words[s] : tp('At least 10 characters', '最少 10 個字')}</b></div>${secret(tp('Password again', '再打一次密碼'), 'w-again', f.again, (v) => { f.again = v; })}` : toggle(tp('Stay signed in on this device', '喺呢部機保持登入'), f.stay, (v) => { f.stay = v; }, tp('For 30 days. You can end it from any other device.', '30 日。喺第二部機都可以終止。'))}
      ${btn(busy ? tp('One moment…', '等等…') : first ? tp('Make account and go in', '整戶口入去') : tp('Sign in', '登入'), (e) => void go(first, (e.currentTarget as HTMLElement).closest('form')!), { disabled: busy || left > 0, important: true, id: 'w-go' })}
      <p class="muted w-foot">${icon('shield')}<span>${first ? tp('Only a scrambled form of the password is kept, so nobody can read it. Forgot it one day? Reset the account in the desktop app that hosts this page.', '淨係留住攪亂咗嘅密碼，冇人讀到。第日唔記得？喺裝住呢版嘅桌面程式度重設戶口。') : tp('Forgot the password? Open Web control in the desktop app that hosts this page and press Reset the account.', '唔記得密碼？喺裝住呢版嘅桌面程式打開「網頁控制」，撳「重設戶口」。')}</span></p>
    </form></main>`;
}
