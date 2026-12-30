// 🐤 What is going on, what waits for you and what the words on this page mean, in plain words.
import { html, nothing, TemplateResult } from 'lit';
import { tp } from '@app/i18n';
import { btn } from '@app/c';
import { card, pageHeader } from '@app/views/parts';
import { choose, S, type Computer } from './net';
import { badge, empty, level } from './parts';
const go = (c: Computer, page: string) => () => { choose(c.id); location.hash = `#/${page}`; };
export function confusionView(): TemplateResult {
  const asks = S.computers.flatMap((c) => (c.brief?.asking ?? []).map((a) => ({ c, a }))), runs = S.computers.filter((c) => c.online).flatMap((c) => (c.brief?.notes ?? []).map((n) => ({ c, n }))), away = S.computers.filter((c) => !c.online);
  const faq: [string, string][] = [
    [tp('A computer says it is away. Why?', '有部電腦話唔喺度，點解？'), tp('Its app is closed, it sleeps, or it lost the network. Open Material Hugging Face there and it comes back by itself.', '個程式閂咗、佢瞓咗，或者斷咗網。喺嗰度打開 Material Hugging Face 就會自己返嚟。')],
    [tp('Buttons are missing on one computer.', '有部電腦少咗啲掣。'), tp('That computer allows looking only. In its app, go to Local, Web control and choose Control.', '嗰部電腦淨係畀人睇。喺嗰個程式去「本機」嘅「網頁控制」揀「控制」。')],
    [tp('The browser says the page is not private.', '瀏覽器話呢版唔安全。'), tp('At home no company vouches for an address, so this page made its own certificate. Compare the fingerprint in the browser with the one in the app that hosts this page. If they are the same, it is really yours.', '屋企嘅地址冇公司擔保，所以呢版自己整咗張證書。將瀏覽器顯示嘅指紋同裝住呢版嗰個程式嘅對一對，一樣就真係你嘅。')],
    [tp('Where is what I write kept?', '我寫嘅嘢留喺邊？'), tp('On the computer you picked. This page passes it on and keeps nothing of it.', '喺你揀嗰部電腦。呢版淨係傳過去，乜都唔留。')],
    [tp('Can this page turn YOLO mode on?', '呢版可唔可以開 YOLO 模式？'), tp('No. That is done in the app on that computer. This page can always stop it.', '唔可以，要喺嗰部電腦個程式度開。呢版隨時可以停。')],
  ];
  return html`${pageHeader(tp('Help with confusing parts', '搞唔清楚就嚟呢度'), tp('What runs, what waits for you, and what things mean.', '做緊乜、等你乜、啲嘢係乜意思。'))}
  <div class="w-two even"><div class="col">
    ${card(html`<h2>${tp('Waits for you', '等緊你')}</h2>${asks.length ? html`<ul class="w-rows">${asks.map(({ c, a }) => html`<li class="w-row">${badge('front_hand', 't')}<div class="f1"><b>${tp(`${a.tool} waits for your yes`, `${a.tool} 等你批准`)}</b><small class="muted">${c.name}: ${a.text}</small></div>${btn(tp('See it', '睇下'), go(c, `agents/${encodeURIComponent(a.id)}`), { kind: 'tonal' })}</li>`)}</ul>` : empty('sentiment_satisfied', tp('Nothing waits for you.', '冇嘢等你。'))}`)}
    ${card(html`<h2>${tp('Running now', '而家行緊')}</h2>${runs.length ? html`<ul class="w-rows">${runs.map(({ c, n }) => html`<li class="w-row">${badge(n.icon, 's')}<div class="f1"><b data-user-text>${n.text}</b><small class="muted">${c.name}</small></div>${btn(tp('Open', '打開'), go(c, 'now'), { kind: 'text' })}</li>`)}</ul>` : empty('done_all', tp('Nothing runs right now.', '而家冇嘢行緊。'))}`)}
    ${away.length ? card(html`<h2>${tp('Not here right now', '而家唔喺度')}</h2><ul class="w-rows">${away.map((c) => html`<li class="w-row">${badge('computer')}<div class="f1"><b data-user-text>${c.name}</b><small class="muted">${level(c)}</small></div></li>`)}</ul>`) : nothing}
  </div><div class="col">${card(html`<h2>${tp('What things mean', '啲嘢係乜意思')}</h2><dl class="w-faq">${faq.map(([q, a]) => html`<dt>${q}</dt><dd>${a}</dd>`)}</dl>`)}</div></div>`;
}
