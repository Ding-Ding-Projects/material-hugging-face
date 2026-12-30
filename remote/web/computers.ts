// The computers that joined. One is on screen at a time.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn, icon } from '@app/c';
import { copy, promptText, confirm, type MenuItem } from '@app/ui';
import { openModal } from '@app/modal';
import { when, pageHeader } from '@app/views/parts';
import { api, choose, S, type Computer } from './net';
import { badge, empty, level, lost, menuOn, more } from './parts';
import { told } from './say';

const go = (id: string, page: string) => { choose(id); location.hash = `#/${page}`; };
const items = (c: Computer) => (): MenuItem[] => [
  ...(c.online ? [{ label: tp('Open', '打開'), icon: 'open_in_new', run: () => go(c.id, 'now') }, { label: tp('Chat', '傾偈'), icon: 'forum', run: () => go(c.id, 'chat') }, { label: tp('Coding agents', '寫程式嘅幫手'), icon: 'smart_toy', run: () => go(c.id, 'agents') }, { label: tp('Models', '模型'), icon: 'deployed_code', run: () => go(c.id, 'models') }] : []),
  { label: tp('Give it another name', '改名'), icon: 'edit', run: () => void promptText(tp('Name', '名'), c.name).then(async (n) => { if (n) told(await api('computer-name', { id: c.id, name: n })); }) },
  { label: tp('Remove it', '移除'), icon: 'link_off', run: () => void confirm(tp(`Remove ${c.name}?`, `移除 ${c.name}？`), tp('It is cut off at once. To come back, it joins again with the username and password. Nothing on that computer is deleted.', '即刻斷開。想返嚟就用用戶名同密碼再加入。嗰部電腦上面嘅嘢唔會刪。'), tp('Remove', '移除')).then(async (y) => { if (y) told(await api('computer-out', { id: c.id })); }) },
];
export function joinHelp(): void {
  const steps = [[tp('Open the desktop app there', '喺嗰部電腦打開桌面程式'), tp('Material Hugging Face, the newest version', 'Material Hugging Face 最新版本')], [tp('Go to Local, Web control, then Join', '去「本機」嘅「網頁控制」，撳「加入」'), tp('Enter the link below with your username and password', '打下面條連結，加埋用戶名同密碼')], [tp('Say what this page may do there', '講明呢版喺嗰邊做得乜'), tp('Look only, or control. You can change it at any time', '淨係睇，或者控制。隨時改得')]];
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  openModal((m) => html`<h2>${tp('Join a computer', '加入一部電腦')}</h2><ol class="w-steps">${steps.map(([a, b]) => html`<li><b>${a}</b><span class="muted">${b}</span></li>`)}</ol>
    ${local ? html`<p class="w-limit">${icon('home')}<span>${tp('This link works on this computer only. For others, switch on the home network in the app that hosts this page and use the link it shows.', '呢條連結淨係呢部電腦用得。想畀其他電腦用，喺裝住呢版嘅程式度開家居網絡，用佢顯示嗰條連結。')}</span></p>` : nothing}
    <div class="w-link"><code>${location.origin}</code>${btn(tp('Copy', '複製'), () => void copy(location.origin, tp('Link', '連結')), { kind: 'tonal', icon: 'content_copy' })}</div>
    <div class="row end">${btn(tp('Close', '關閉'), () => m.close(), { kind: 'text' })}</div>`, { label: tp('Join a computer', '加入一部電腦') });
}
const one = (c: Computer): TemplateResult => html`<section class="w-pc ${c.id === S.at && c.online ? 'on' : ''} ${c.online ? '' : 'gone'}" @contextmenu=${menuOn(items(c))}>
  <header>${badge('computer', c.online ? 'P' : 'n')}<div class="f1"><h2 data-user-text>${c.name}</h2><p class="muted">${c.system}${c.host ? `${c.system ? ', ' : ''}${tp('hosts this page', '裝住呢版')}` : ''}</p></div>${more(tp(`More for ${c.name}`, `${c.name} 更多`), items(c))}</header>
  <p class="w-state"><i class=${c.online ? 'live' : ''}></i><b>${level(c)}</b>${c.online ? nothing : html`<span class="muted">${c.seen ? html`${tp('since', '由')} ${when(c.seen)}` : tp('not seen yet', '仲未見過')}</span>`}</p>
  ${c.online && c.brief ? html`<ul>${c.brief.asking.map((a) => html`<li class="ask">${icon('front_hand')}<span>${tp(`${a.tool} waits for your yes`, `${a.tool} 等你批准`)}</span></li>`)}${c.brief.notes.slice(0, 3).map((n) => html`<li>${icon(n.icon)}<span data-user-text>${n.text}</span></li>`)}${c.brief.asking.length || c.brief.notes.length ? nothing : html`<li>${icon('done_all')}<span>${tp('Nothing runs right now', '而家冇嘢行緊')}</span></li>`}</ul>` : c.online ? nothing : html`<ul><li>${icon('schedule')}<span>${tp('Its app is closed, or it sleeps', '佢個程式閂咗，或者佢瞓咗')}</span></li></ul>`}
  <footer>${c.online && c.level !== 'off' ? html`${btn(c.level === 'control' ? tp('Open', '打開') : tp('Look', '睇'), () => go(c.id, 'now'), { kind: c.level === 'control' ? 'filled' : 'tonal' })}${btn(tp('Chat', '傾偈'), () => go(c.id, 'chat'), { kind: 'text' })}` : nothing}</footer></section>`;
export const computersView = (): TemplateResult => html`${pageHeader(tp('Your computers', '你嘅電腦'), tp('Pick the one to work with. Each stays in charge of itself.', '揀部嚟用。每部都係自己話事。'), html`${btn(tp('Join a computer', '加入一部電腦'), joinHelp, { kind: 'tonal', icon: 'add' })}`)}
  ${lost()}${S.computers.length ? html`<div class="w-pcs">${S.computers.map(one)}</div>` : empty('computer', tp('No computer has joined yet.', '仲未有電腦加入。'), btn(tp('How to join one', '點樣加入'), joinHelp))}`;
