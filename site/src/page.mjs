// The page itself. The build makes the site from it, and site/boards.mjs makes the design boards from it.
import { esc, icon, shape, badge, face, listbox, findbox, mb, navLinks } from './ui.js';
import { app, areas, start } from './live.js';
import { small } from './meter.js';
import { fill } from './strings.mjs';
export const REPO = 'https://github.com/Ding-Ding-Projects/material-hugging-face';
const RAW = 'https://raw.githubusercontent.com/Ding-Ding-Projects/material-hugging-face/main/';
export const COMMANDS = { win: `irm ${RAW}setup.ps1 | iex`, linux: `curl -fsSL ${RAW}setup.sh | bash` };
export const FILES = [
  ['online', 'win', 'burst', 'var(--pc)', 'var(--onpc)'], ['setup', 'win', 'cookie', 'var(--pc)', 'var(--onpc)'], ['portable', 'win', 'flower', 'var(--pc)', 'var(--onpc)'],
  ['deb', 'linux', 'clover', 'var(--gr)', 'var(--ongr)'], ['appimage', 'linux', 'sunny', 'var(--gr)', 'var(--ongr)'], ['tar', 'linux', 'puffy', 'var(--gr)', 'var(--ongr)'],
  ['ext', 'win', 'gem', 'var(--pk)', 'var(--onpk)'],
];
export const day = (iso, tag) => new Intl.DateTimeFormat(tag === 'yue-Hant-HK' ? 'zh-Hant-HK' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

export function chat(t, turn = 0) {
  const d = t.demo[turn];
  return `<div class="h-chat"><p class="h-chat-top"><span class="h-pill">${icon('cube')}${esc(t.demoModel)}</span><span class="h-pill h-where">${icon('local')}${esc(t.demoWhere)}</span></p>
<div class="h-log" id="log" role="log" tabindex="0" aria-label="${esc(t.demoTitle)}"><p class="h-msg h-me">${esc(d.q)}</p><p class="h-msg h-ai">${esc(d.a)}</p></div>
<div class="h-asks"><p id="demo-note">${esc(t.demoNote)}</p><div class="h-chips" role="group" aria-labelledby="demo-note">${t.demo.map((x, i) => `<button type="button" class="h-chip" data-ask="${i}" aria-pressed="${i === turn}">${esc(x.q)}</button>`).join('')}</div></div></div>`;
}
export function bar(t, o) {
  return `<header class="h-bar"><div class="h-wrap h-bar-in"><a class="h-brand" href="#top">${face()}<span>${esc(t.name)}</span></a><nav class="h-nav" aria-label="${esc(t.menu)}">${navLinks(t).filter(([h]) => h !== '#get').map(([h, n]) => `<a href="${h}">${esc(n)}</a>`).join('')}</nav><button type="button" class="h-ib" id="options" aria-haspopup="dialog" aria-expanded="${!!o.sheet}" aria-label="${esc(t.options)}">${icon('tune')}</button><a class="h-btn h-sun" href="#get">${esc(t.navGet)}</a></div>${o.sheet || ''}</header>`;
}
export function hero(t, o) {
  const v = o.releases[0], s = v.files.setup;
  return `<section class="h-hero" id="top"><div class="h-wrap h-hero-in"><div><h1 class="h-h1">${esc(t.h1)}</h1><p class="h-lead">${esc(t.lead)}</p>
<div class="h-acts"><a class="h-btn h-sun h-big" id="primary" data-file="setup" href="${esc(s.url)}">${icon('down')}<span>${esc(t.dlWin)}</span></a><a class="h-btn h-ton h-big" href="#get">${esc(t.allDl)}</a></div>
<p class="h-meta" id="meta">${esc(fill(t.meta, { v: v.v, size: mb(s.size), date: day(v.date, o.tag) }))}</p><p class="h-meta">${esc(t.independent)}</p>
<div class="h-phone" id="phone"${o.phone ? '' : ' hidden'}><span>${esc(t.phone)}</span><button type="button" class="h-btn h-gho" data-act="share">${icon('link')}${esc(t.share)}</button></div></div>
<div class="h-stagebox"><svg class="h-cookie" id="cookie" viewBox="0 0 100 100" aria-hidden="true">${shape('cookie').replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>${app(t, o, chat(t, o.turn || 0))}</div></div></section>`;
}
export function what(t, o) {
  const at = o.at || 0, f = t.features[at];
  return `<section class="h-what" id="what"><div class="h-wrap"><h2 class="h-h2">${esc(t.tourH)}</h2><p class="h-sub">${esc(t.whatP)}</p>
<div class="h-explore"><div class="h-tabs" role="tablist" aria-label="${esc(t.tourH)}" aria-orientation="vertical">${t.features.map((x, i) => `<a class="h-tab" role="tab" id="tab-${x.id}" href="${o.designs}app/${x.id}.html" aria-selected="${i === at}" aria-controls="panel"${i === at ? '' : ' tabindex="-1"'} data-i="${i}">${icon(x.icon)}<span>${esc(x.t)}</span></a>`).join('')}</div>
<div class="h-panel" id="panel" role="tabpanel" aria-labelledby="tab-${f.id}"><div class="h-panel-top"><div><h3 class="h-h3" id="feat-t">${esc(f.t)}</h3><p id="feat-d">${esc(f.d)}</p></div><a class="h-btn h-ton" id="feat-open" href="${o.designs}app/${f.id}.html" data-open="app/${f.id}">${esc(t.openDesign)}</a></div><div class="h-frame" id="stage"><span class="h-ph">${shape('cookie')}${icon('spark')}</span>${o.inside ? o.inside(f.id) : ''}</div></div></div></div></section>`;
}
export function get(t, o) {
  const v = o.releases[0];
  const row = ([id, os, sh, bg, ink]) => { const x = v.files[id]; return `<li class="h-file" data-row="${id}" data-os="${os}">${badge(sh, bg, ink, t.files[id].icon)}<div><b>${esc(t.files[id].t)}</b><span class="d">${esc(t.files[id].d)}</span></div><span class="h-size" data-size>${x ? mb(x.size) : esc(t.notInVersion)}</span><a class="h-btn h-ink" data-file="${id}" href="${esc(x ? x.url : REPO + '/releases')}"${x ? '' : ' hidden'} aria-label="${esc(t.download + ': ' + t.files[id].t)}">${icon('down')}${esc(t.download)}</a></li>`; };
  return `<section class="h-get" id="get"><div class="h-wrap"><div class="h-get-in"><div class="h-get-side"><div><h2 class="h-h2">${esc(t.getH)}</h2><p class="h-sub">${esc(t.getP)}</p></div>${o.versionBox}<p class="h-small" id="offline" hidden>${esc(t.offline)}</p><p class="h-small" id="mac" hidden>${esc(t.mac)}</p><p class="h-small">${esc(t.unsigned)}</p><p class="h-links h-small"><a class="h-link" id="sums-win" href="${esc(v.files.sumsWin?.url || REPO + '/releases')}">${esc(t.sumsWin)}</a><a class="h-link" id="sums-linux" href="${esc(v.files.sumsLinux?.url || REPO + '/releases')}">${esc(t.sumsLinux)}</a><a class="h-link" href="${REPO}/releases">${esc(t.releases)}</a></p></div><ul class="h-files" id="files">${FILES.map(row).join('')}</ul></div>
<div class="h-one"><div><h3 class="h-h3">${esc(t.oneH)}</h3><p>${esc(t.oneP)}</p></div><div class="h-one-r"><div class="h-seg" role="group" aria-label="${esc(t.oneH)}"><button type="button" data-cmd="win" aria-pressed="${o.cmd !== 'linux'}">${esc(t.windows)}</button><button type="button" data-cmd="linux" aria-pressed="${o.cmd === 'linux'}">${esc(t.linux)}</button></div>${['win', 'linux'].map((k) => `<div class="h-code" data-code="${k}"${(o.cmd || 'win') === k ? '' : ' hidden'}><code aria-label="${esc(k === 'win' ? t.shellWin : t.shellLinux)}">${esc(COMMANDS[k])}</code><button type="button" class="h-btn" data-copy="${k}">${icon('copy')}<span>${esc(t.copy)}</span></button></div>`).join('')}</div></div></div></section>`;
}
const PH = ['cookie', 'flower', 'clover', 'gem', 'sunny'], tint = (g) => [...g].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
export function designs(t, o) {
  const card = (d, i) => `<li data-id="${esc(d.id)}" data-g="${esc(d.gid)}" data-s="${esc(d.search)}" data-w="${d.w}"${i < (o.show || 12) ? '' : ' data-later'}><div class="h-card"><div class="h-thumb" data-c="${tint(d.gid)}"><span class="h-ph">${shape(PH[tint(d.gid)])}${icon(d.icon)}</span>${o.thumb ? o.thumb(d) : ''}</div><a class="h-cap" href="${o.designs}${esc(d.id)}.html" data-open="${esc(d.id)}"><b>${esc(d.t)}</b><span>${esc(d.g)}</span></a><button type="button" class="h-ib h-take1" data-file2="${esc(d.file2)}" aria-haspopup="menu" aria-label="${esc(fill(t.takeOne, { n: d.t }))}">${icon('down')}</button></div></li>`;
  return `<section class="h-des" id="designs"><div class="h-wrap"><h2 class="h-h2">${esc(t.desH)}</h2><p class="h-sub">${esc(fill(t.desP, { n: o.list.length }))}</p>
<div class="h-takeall"><a class="h-btn h-sun" id="take-all" href="${o.designs}all-designs.zip" download="material-hugging-face-designs.zip">${icon('down')}<span>${esc(fill(t.takeAll, { size: mb(o.zip) }))}</span></a><p>${esc(t.takeP)} <a class="h-link" href="${REPO}/blob/main/LICENSE">${esc(t.takeLic)}</a>.</p></div>
<div class="h-tools">${findbox(t, { id: 'dq', hint: t.desSearch, q: o.q, rx: o.rx })}${o.groupBox}<p class="h-count" id="dcount" role="status">${esc(fill(t.desCount, { n: o.count ?? o.list.length }))}</p></div>
<ul class="h-gal" id="gal">${(o.cards || o.list).map(card).join('')}</ul><p class="h-none" id="dnone" hidden>${esc(t.desNone)}</p><div class="h-more"${o.noMore ? ' hidden' : ''}><button type="button" class="h-btn h-ton h-big" id="more">${esc(t.desMore)}</button></div></div></section>`;
}
export function questions(t, o) {
  return `<section class="h-ask" id="questions"><div class="h-wrap h-ask-in"><h2 class="h-h2">${esc(t.askH)}</h2><div class="h-qs">${[...t.asks.slice(0, 1), ...o.faq, ...t.asks.slice(1)].map((x, i) => `<details class="h-qd"${o.openQ === i ? ' open' : ''}><summary class="h-q"><span>${esc(x.q)}</span>${icon('chev')}</summary><p>${esc(x.a)}</p></details>`).join('')}</div></div></section>`;
}
/* The workshop: the tools that work right in the browser. */
const DOORS = [['converter', 'drag', 'cookie', 'sun', 'onsun'], ['writer', 'edit', 'flower', 'gr', 'ongr'], ['web', 'globe', 'sunny', 'pc', 'onpc'], ['json', 'code', 'gem', 'sun', 'onsun'], ['colour', 'palette', 'puffy', 'gr', 'ongr'], ['draw', 'trend', 'clover', 'pc', 'onpc'], ['codes', 'key', 'burst', 'sun', 'onsun'], ['help', 'book', 'circle', 'gr', 'ongr']];
const PLACE = { draw: 'draw', codes: 'authenticator', help: 'help' };
export function shop(t) {
  const to = t.shop || '#';
  return `<section class="h-shop" id="workshop"><div class="h-wrap"><h2 class="h-h2">${esc(t.shopH)}</h2><p class="h-sub">${esc(t.shopP)}</p><ul class="h-doors">${DOORS.map(([k, ic, s, bg, fg]) => `<li><a href="${to}#/${PLACE[k] || 'tools/' + k}">${badge(s, `var(--${bg})`, `var(--${fg})`, ic)}<span><b>${esc(t.doors[k][0])}</b><small>${esc(t.doors[k][1])}</small></span></a></li>`).join('')}</ul><a class="h-btn h-sun h-big" href="${to}">${icon('tools')}<span>${esc(t.shopGo)}</span></a></div></section>`;
}
/* The small Codex reset meter. The browser fills it in; nothing live is ever written into the page. */
export const reset = (t, o) => `<section class="h-reset" id="reset"><div class="h-wrap" id="meter">${small({ lang: o.tag === 'en' ? 'en' : 'yue', now: 0, href: (t.shop || '') + '#/reset', ...o.reset })}</div></section>`;
export function foot(t) {
  return `<footer class="h-foot"><div class="h-wrap h-foot-in"><div><p>${esc(t.footP)}</p><p>${esc(t.privacy)}</p></div><nav aria-label="GitHub"><a href="${REPO}">${esc(t.source)}</a><a href="${REPO}/blob/main/LICENSE">${esc(t.licence)}</a><a href="${REPO}/issues">${esc(t.report)}</a></nav></div></footer>`;
}
export function versionBox(t, o, x = {}) {
  return listbox(t, { id: 'version', label: t.version, find: t.findVersion, value: o.releases[0].v, all: versions(t, o), options: versions(t, o), ...x });
}
export const versions = (t, o) => o.releases.map((r, i) => ({ v: r.v, t: r.v + (i ? '' : ' ' + (o.tag === 'en' ? `(${t.newest.toLowerCase()})` : `（${t.newest}）`)), s: day(r.date, o.tag) }));
export const groups = (t, o) => [{ v: '', t: t.allGroups, s: '' }, ...o.groups.map((g) => ({ v: g.id, t: g.t, s: g.n === 1 ? t.desCount1 : fill(t.desCount, { n: g.n }) }))];
export const groupBox = (t, o, x = {}) => listbox(t, { id: 'group', label: t.desGroup, find: t.findGroup, value: '', all: groups(t, o), options: groups(t, o), ...x });
export function body(t, o) {
  return `<a class="h-skip" href="#try">${esc(t.skip)}</a>${bar(t, o)}<main>${hero(t, o)}${areas(t, o)}${what(t, o)}${get(t, o)}${start(t)}${reset(t, o)}${shop(t)}${designs(t, o)}${questions(t, o)}</main>${foot(t)}`;
}
