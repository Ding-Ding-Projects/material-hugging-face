// Everything that moves or answers on the page. Without it the page still reads, downloads and links.
import * as Reset from './reset.js';
import { small } from './meter.js';
import * as U from './ui.js';
import { pick } from './releases.js';
import { setup } from './try.js';
import { parts, html as alone, svg } from './export.js';
const D = JSON.parse(document.getElementById('data').textContent), t = D.t;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement, body = document.body;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), touch = matchMedia('(pointer: coarse)'), sysDark = matchMedia('(prefers-color-scheme: dark)');
const store = { get(k) { try { return localStorage.getItem('mhf.' + k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('mhf.' + k) : localStorage.setItem('mhf.' + k, v); } catch { /* private window */ } } };
const plain = () => root.classList.contains('plain'), dark = () => root.classList.contains('dark'), still = () => calm.matches || plain();
const el = (html) => { const x = document.createElement('div'); x.innerHTML = html; return x.firstElementChild; };
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* The shape behind the chat, and the one that jumps out of a button */
const spring = (x) => 1 - Math.exp(-6 * x) * Math.cos(9 * x);
function shaper(path) {
  let now = U.points('cookie').slice(), turn = 0, run = 0;
  const draw = () => { path.setAttribute('d', U.outline(now)); path.setAttribute('transform', `rotate(${turn.toFixed(2)} 50 50)`); };
  return (name, by = 0, ms = 1100) => {
    const to = U.points(name), a = now.slice(), a0 = turn, id = ++run;
    if (still()) return;
    const t0 = performance.now();
    (function step(n) { if (id !== run) return; const x = Math.min(1, (n - t0) / ms), k = x === 1 ? 1 : spring(x); for (let i = 0; i < a.length; i++) now[i] = a[i] + (to[i] - a[i]) * k; turn = a0 + by * k; draw(); if (x < 1) requestAnimationFrame(step); })(t0);
  };
}
const cookie = shaper($('#cookie path'));
cookie('cookie', 30, 1400);

/* The example chat */
const log = $('#log'), queue = []; let busy = false;
async function answer(i) {
  busy = true; const d = t.demo[i];
  $$('[data-ask]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ask === String(i)));
  const say = (cls, text) => { const p = document.createElement('p'); p.className = 'h-msg in ' + cls; p.textContent = text; log.append(p); log.scrollTop = log.scrollHeight; return p; };
  say('h-me', d.q);
  if (still()) { say('h-ai', d.a); busy = false; return next(); }
  log.setAttribute('aria-busy', 'true'); cookie('flower', 45);
  const a = say('h-ai', ''); a.append(el('<span class="h-wait"><i></i><i></i><i></i></span>')); log.scrollTop = log.scrollHeight;
  await wait(1000); a.textContent = ''; cookie('sunny', 45);
  const words = D.lang === 'yue' ? d.a.match(/[A-Za-z0-9.\- ]+|[\s\S]/g) : d.a.match(/\S+\s*/g);
  for (const w of words) { const s = document.createElement('span'); s.className = 'w'; s.textContent = w; a.append(s); log.scrollTop = log.scrollHeight; await wait(D.lang === 'yue' ? 38 : 55); }
  a.textContent = d.a; log.removeAttribute('aria-busy'); cookie('cookie', 30, 1400); busy = false; next();
}
const next = () => { if (queue.length) answer(queue.shift()); };
$$('[data-ask]').forEach((b) => b.addEventListener('click', () => { busy ? queue.length < 3 && queue.push(+b.dataset.ask) : answer(+b.dataset.ask); }));

setup({ t, lang: D.lang, still, el, wait, cookie, $, $$ });

/* List boxes */
class List {
  constructor(o) { Object.assign(this, { q: '', rx: false, at: 0 }, o); this.el = $(`[data-lb="${o.id}"]`, o.root || document); this.btn = $('.h-lb-b', this.el); this.btn.addEventListener('click', () => (this.pop ? this.close(true) : this.open())); this.btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !this.pop) { e.preventDefault(); this.open(); } }); }
  filter() { const m = U.match(this.q, this.rx); this.bad = m.bad; this.options = this.all.filter((x) => m.ok(x.t) || m.ok(`${x.t} ${x.s || ''}`)); this.at = m.bad ? -1 : Math.min(Math.max(0, this.at), this.options.length - 1); }
  open() {
    List.now?.close(); List.now = this; this.q = ''; this.at = Math.max(0, this.all.findIndex((x) => x.v === this.value)); this.filter();
    this.pop = el(U.listpop(t, this)); this.el.append(this.pop); this.btn.setAttribute('aria-expanded', 'true'); this.onopen?.(true);
    if (this.el.getBoundingClientRect().left + this.pop.offsetWidth > innerWidth - 8) this.pop.classList.add('end');
    this.in = $('input', this.pop); this.ul = $('ul', this.pop); this.ul.tabIndex = -1;
    this.pop.addEventListener('input', () => { this.q = this.in.value; this.at = 0; this.draw(); });
    this.pop.addEventListener('keydown', (e) => this.key(e));
    this.pop.addEventListener('click', (e) => { if (e.target.closest('.h-rx')) { this.rx = !this.rx; e.target.closest('.h-rx').setAttribute('aria-pressed', this.rx); this.at = 0; this.draw(); this.in.focus(); return; } const li = e.target.closest('.h-opt'); if (li) this.take(li.dataset.v); });
    this.pop.addEventListener('pointermove', (e) => { const li = e.target.closest('.h-opt'); if (li && !touch.matches) { const i = $$('.h-opt', this.ul).indexOf(li); if (i !== this.at) { this.at = i; this.mark(false); } } });
    (touch.matches ? this.ul : this.in).focus({ preventScroll: true }); this.mark();
    this.pop.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
  }
  draw() { this.filter(); this.ul.innerHTML = U.options(this); $('.h-lb-s', this.pop).textContent = U.status(t, this); this.mark(); }
  mark(scroll = true) { $$('.h-opt', this.ul).forEach((li, i) => { li.classList.toggle('at', i === this.at); if (i === this.at) { this.in.setAttribute('aria-activedescendant', li.id); if (scroll) this.ul.scrollTop = Math.max(0, li.offsetTop - this.ul.offsetTop - this.ul.clientHeight / 2 + li.clientHeight / 2); } }); if (this.at < 0) this.in.removeAttribute('aria-activedescendant'); }
  key(e) {
    const n = this.options.length, go = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key];
    if (go && n) { e.preventDefault(); this.at = Math.abs(go) === 1 ? (this.at + go + n) % n : Math.min(n - 1, Math.max(0, this.at + go)); this.mark(); }
    else if (e.key === 'Enter' && !e.target.closest('.h-rx')) { e.preventDefault(); if (this.options[this.at]) this.take(this.options[this.at].v); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(true); }
    else if (e.key === 'Tab' && !(e.target === this.in && !e.shiftKey)) this.close(false);
  }
  set(v) { this.value = v; $('.v', this.btn).textContent = (this.all.find((x) => x.v === v) || this.all[0]).t; }
  take(v) { this.set(v); this.close(true); this.onpick?.(v); }
  close(back) { if (!this.pop) return; this.pop.remove(); this.pop = null; if (List.now === this) List.now = null; this.btn.setAttribute('aria-expanded', 'false'); this.onopen?.(false); if (back) this.btn.focus({ preventScroll: true }); }
}
addEventListener('pointerdown', (e) => { if (List.now && !List.now.el.contains(e.target)) List.now.close(); });

/* Files and versions */
let rel = D.releases; const day = new Intl.DateTimeFormat(D.lang === 'yue' ? 'zh-Hant-HK' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const versionList = () => rel.map((r, i) => ({ v: r.v, t: r.v + (i ? '' : D.lang === 'yue' ? `（${t.newest}）` : ` (${t.newest.toLowerCase()})`), s: day.format(new Date(r.date)) }));
const ua = navigator.userAgent, os = /Android|iPhone|iPad|Mobile/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? 'phone' : /Mac OS/.test(ua) ? 'mac' : /Linux|X11|CrOS/.test(ua) ? 'linux' : 'win';
const main = os === 'linux' ? 'appimage' : 'setup';
const version = new List({ id: 'version', label: t.version, find: t.findVersion, value: rel[0].v, all: versionList(), onpick: () => showFiles() });
function showFiles() {
  const r = rel.find((x) => x.v === version.value) || rel[0], top = rel[0].files[main] || rel[0].files.setup;
  $$('[data-row]').forEach((li) => { const f = r.files[li.dataset.row], a = $('a', li); $('[data-size]', li).textContent = f ? U.mb(f.size) : t.notInVersion; a.hidden = !f; if (f) a.href = f.url; });
  for (const [id, k] of [['#sums-win', 'sumsWin'], ['#sums-linux', 'sumsLinux']]) { $(id).hidden = !r.files[k]; if (r.files[k]) $(id).href = r.files[k].url; }
  const p = $('#primary'); p.href = top.url; p.dataset.file = main; $('span', p).textContent = main === 'setup' ? t.dlWin : t.dlLinux;
  $('#meta').textContent = fill(t.meta, { v: rel[0].v, size: U.mb(top.size), date: day.format(new Date(rel[0].date)) });
}
if (os === 'linux') { const ul = $('#files'); $$('[data-os=linux]', ul).reverse().forEach((li) => ul.prepend(li)); command('linux'); }
if (os === 'phone' || os === 'mac') { const p = $('#phone'); p.hidden = false; if (os === 'mac') $('span', p).textContent = t.mac; }
showFiles();
(async () => {
  try {
    let list; try { const c = JSON.parse(sessionStorage.getItem('mhf.releases')); if (c && Date.now() - c.at < 6e5) list = c.list; } catch { /* no store */ }
    if (!list) { const a = await fetch('https://api.github.com/repos/Ding-Ding-Projects/material-hugging-face/releases?per_page=20', { headers: { accept: 'application/vnd.github+json' } }); if (!a.ok) throw 0; list = pick(await a.json()); try { sessionStorage.setItem('mhf.releases', JSON.stringify({ at: Date.now(), list })); } catch { /* no store */ } }
    if (!list.length) return;
    const was = version.value === rel[0].v; rel = [...list, ...rel.filter((r) => !list.some((x) => x.v === r.v))];
    version.all = versionList(); version.set(was ? rel[0].v : version.value); if (version.pop) version.draw(); showFiles();
  } catch { $('#offline').hidden = false; }
})();
function command(k) { $$('[data-cmd]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cmd === k)); $$('[data-code]').forEach((c) => (c.hidden = c.dataset.code !== k)); }
$$('[data-cmd]').forEach((b) => b.addEventListener('click', () => command(b.dataset.cmd)));

/* A download starts */
let snackOff;
function snack(inner) { $('.h-snack')?.remove(); clearTimeout(snackOff); const s = el(`<div class="h-snack" role="status">${inner}</div>`); (view?.open ? view : body).append(s); snackOff = setTimeout(() => s.remove(), 6500); }
async function leap(from, then) {
  if (still() || !from.animate) return then();
  const r = from.getBoundingClientRect(), b = el(`<div class="h-burst">${U.shape('cookie', 'var(--sun)')}${U.icon('down')}</div>`); body.append(b);
  const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2, x1 = innerWidth / 2, y1 = innerHeight / 2, m = shaper($('path', b)), ic = $('.h-ic', b);
  ic.animate([{ transform: 'translateY(-90px)', opacity: 0 }, { transform: 'translateY(-90px)', opacity: 0, offset: .35 }, { transform: 'none', opacity: 1 }], { duration: 720, easing: 'cubic-bezier(.42,1.67,.21,.9)', fill: 'both' });
  const a = b.animate([{ transform: `translate(${x0}px,${y0}px) scale(.18)` }, { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 40}px) scale(.62)`, offset: .45 }, { transform: `translate(${x1}px,${y1}px) scale(1)` }], { duration: 640, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards' });
  setTimeout(() => m('burst', 60, 1000), 240);
  await a.finished; await wait(620);
  const z = b.animate([{ transform: `translate(${x1}px,${y1}px) scale(1)` }, { transform: `translate(${x1}px,${innerHeight - 56}px) scale(.16)` }], { duration: 360, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
  await z.finished; b.remove(); then();
}
addEventListener('click', (e) => {
  const a = e.target.closest?.('a[data-file]'); if (!a || e.defaultPrevented) return;
  const r = a.id === 'primary' ? rel[0] : rel.find((x) => x.v === version.value) || rel[0], f = r.files[a.dataset.file]; if (!f) return;
  leap(a, () => snack(U.snack(t, f.name, U.mb(f.size))));
});

/* What it does */
const tabs = $$('.h-tab'), stage = $('#stage'); let feat = 0;
const src = (id) => `${D.base}designs/${id}.html`;
const paintFrame = (f) => f.contentWindow?.postMessage({ light: !dark() }, location.origin);
const repaint = () => $$('iframe').forEach(paintFrame);
function frame(id, title, calmly) { const f = document.createElement('iframe'); f.src = `${src(id)}#${calmly ? 'still-' : 'x-'}${dark() ? 'dark' : 'light'}`; f.title = title; f.tabIndex = calmly ? -1 : 0; if (calmly) f.setAttribute('aria-hidden', 'true'); f.addEventListener('load', () => paintFrame(f)); return f; }
function fit(box, f, w) { const k = box.clientWidth / w; f.style.width = w + 'px'; f.style.height = Math.ceil(box.clientHeight / k) + 'px'; f.style.transform = `scale(${k})`; }
const stageWidth = () => (stage.clientWidth < 560 ? 440 : 1240);
function show(i, focus) {
  feat = i; const x = t.features[i];
  tabs.forEach((b, j) => { b.setAttribute('aria-selected', j === i); b.tabIndex = j === i ? 0 : -1; });
  $('#panel').setAttribute('aria-labelledby', 'tab-' + x.id); $('#feat-t').textContent = x.t; $('#feat-d').textContent = x.d; const o = $('#feat-open'); o.href = src('app/' + x.id); o.dataset.open = 'app/' + x.id;
  if (focus) tabs[i].focus({ preventScroll: true });
  const bar = tabs[i].parentElement; if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: tabs[i].offsetLeft - (bar.clientWidth - tabs[i].offsetWidth) / 2, behavior: still() ? 'auto' : 'smooth' });
  if (stage.dataset.on) mountStage();
}
const ph = $('.h-ph', stage);
function mountStage() { stage.dataset.on = '1'; if (plain()) return stage.replaceChildren(); const x = t.features[feat], f = frame('app/' + x.id, x.t, true), b = el(`<button type="button" class="h-frame-btn h-ib" data-open="app/${x.id}" style="width:auto;height:auto;background:none;border-radius:inherit" aria-label="${U.esc(t.openDesign + ': ' + x.t)}"></button>`); stage.replaceChildren(ph.cloneNode(true), f, b); f.addEventListener('load', () => f.classList.add('there')); fit(stage, f, stageWidth()); }
tabs.forEach((b, i) => { b.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); show(i); }); b.addEventListener('keydown', (e) => { const g = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (g) { e.preventDefault(); show((i + g + tabs.length) % tabs.length, true); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); show(e.key === 'Home' ? 0 : tabs.length - 1, true); } else if (e.key === ' ') { e.preventDefault(); show(i); } }); });
new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); mountStage(); } }, { rootMargin: '1500px' }).observe(stage);

/* The designs */
const cards = $$('#gal>li').map((li) => ({ li, file: $('.h-take1', li).dataset.file2, box: $('.h-thumb', li), id: li.dataset.id, g: li.dataset.g, s: li.dataset.s, w: +li.dataset.w, t: $('b', li).textContent, gn: $('span', $('.h-cap', li)).textContent }));
const near = new IntersectionObserver((es) => es.forEach((e) => { const c = cards.find((x) => x.box === e.target); if (e.isIntersecting && !c.f && !plain()) { c.f = frame(c.id, c.t, true); c.f.addEventListener('load', () => c.f?.classList.add('there')); c.box.append(c.f); fit(c.box, c.f, thumbWidth(c)); } }), { rootMargin: '900px' });
const far = new IntersectionObserver((es) => es.forEach((e) => { const c = cards.find((x) => x.box === e.target); if (!e.isIntersecting && c.f) { c.f.remove(); c.f = null; } }), { rootMargin: '2400px' });
const thumbWidth = (c) => (c.id.startsWith('page/') || c.w < 500 ? c.w : c.box.clientWidth < 380 && innerWidth < 861 ? 560 : 1440);
let group = '', dq = '', drx = false, limit = 0;
const step = () => (innerWidth < 1101 ? 8 : 12);
function gallery(reset) {
  if (reset) limit = step(); const m = U.match(dq, drx), hit = cards.filter((c) => (!group || c.g === group) && m.ok(c.s)), n = plain() ? hit.length : limit;
  let i = 0; for (const c of cards) { const on = hit.includes(c) && i++ < n; if (c.li.hidden === on || c.on !== on) { c.li.hidden = !on; c.on = on; for (const o of [near, far]) on && !plain() ? o.observe(c.box) : o.unobserve(c.box); if ((!on || plain()) && c.f) { c.f.remove(); c.f = null; } } }
  $('#dcount').textContent = m.bad ? t.badRegex : hit.length === 1 ? t.desCount1 : fill(t.desCount, { n: hit.length }); $('#dnone').hidden = hit.length > 0; $('#more').parentElement.hidden = hit.length <= n; shown = hit;
}
let shown = cards;
const groupList = new List({ id: 'group', label: t.desGroup, find: t.findGroup, value: '', all: [{ v: '', t: t.allGroups, s: '' }, ...D.groups.map((g) => ({ v: g.id, t: g.t, s: g.n === 1 ? t.desCount1 : fill(t.desCount, { n: g.n }) }))], onpick: (v) => { group = v; gallery(true); } });
const search = $('#dq'), srx = $('.h-rx', search.parentElement);
search.addEventListener('input', () => { dq = search.value; gallery(true); });
srx.addEventListener('click', () => { drx = !drx; srx.setAttribute('aria-pressed', drx); gallery(true); search.focus(); });
$('#more').addEventListener('click', () => { const first = shown[limit]; limit += step(); gallery(); $('a', first?.li)?.focus({ preventScroll: true }); });
gallery(true);

/* One design, opened */
let view, at, mode, backTo;
function openView(id, push = true) {
  const c = cards.find((x) => x.id === id); if (!c) return;
  if (!view) { view = el(`<dialog class="h-view" aria-labelledby="view-t"></dialog>`); body.append(view); view.addEventListener('close', () => { view.replaceChildren(); body.style.overflow = ''; if (location.hash.startsWith('#design=')) history.replaceState(null, '', '#designs'); backTo?.focus({ preventScroll: true }); }); view.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const l = shown.includes(at) ? shown : cards, i = l.indexOf(at); if (b.dataset.act === 'take') takeMenu(b, at); else if (b.dataset.act === 'close-view') view.close(); else if (b.dataset.act === 'next' || b.dataset.act === 'prev') openView(l[(i + (b.dataset.act === 'next' ? 1 : -1) + l.length) % l.length].id); else if (b.dataset.w) { mode = b.dataset.w; $$('[data-w]', view).forEach((x) => x.setAttribute('aria-pressed', x === b)); place(); } }); view.addEventListener('keydown', (e) => { if (e.target.closest('.h-seg,[role=menu]')) return; if (e.key === 'ArrowRight') $('[data-act=next]', view).click(); if (e.key === 'ArrowLeft') $('[data-act=prev]', view).click(); }); }
  const had = view.contains(document.activeElement) ? document.activeElement.dataset.act : null;
  at = c; mode ||= innerWidth < 700 ? 'narrow' : 'wide'; view.innerHTML = U.viewer(t, { t: c.t, g: c.gn, w: mode });
  $('.h-seg', view).hidden = c.id.startsWith('page/') || c.w < 500; $('.h-canvas', view).append(frame(c.id, c.t, false));
  if (!view.open) { view.showModal(); body.style.overflow = 'hidden'; } place(); $(`[data-act=${had || 'close-view'}]`, view).focus();
  if (push) history.replaceState(null, '', '#design=' + id);
}
function place() { if (!view?.open) return; const box = $('.h-canvas', view), f = $('iframe', box), W = box.clientWidth, fixed = at.id.startsWith('page/') || at.w < 500; const w = fixed ? at.w : mode === 'narrow' ? 440 : W >= 1000 ? W : 1280; const k = Math.min(1, W / w); f.style.width = w + 'px'; f.style.height = Math.ceil(box.clientHeight / k) + 'px'; f.style.transform = `scale(${k})`; f.style.left = Math.max(0, (W - w * k) / 2) + 'px'; }
addEventListener('click', (e) => { const a = e.target.closest?.('[data-open]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); backTo = a; openView(a.dataset.open); });
const fromHash = () => { const m = /^#design=((?:app|page)\/\w+)$/.exec(location.hash); if (m) openView(m[1], false); else if (view?.open) view.close(); };
addEventListener('hashchange', fromHash); fromHash();
let sizing; addEventListener('resize', () => { cancelAnimationFrame(sizing); sizing = requestAnimationFrame(() => { const f = $('iframe', stage); if (f) fit(stage, f, stageWidth()); for (const c of cards) if (c.f) fit(c.box, c.f, thumbWidth(c)); place(); closeMenu(); }); });

/* Colours and look */
function setTheme(k, from) {
  const go = () => { store.set('theme', k === 'system' ? null : k); const d = k === 'dark' || (k === 'system' && sysDark.matches); root.classList.toggle('dark', d); root.classList.toggle('light', !d); repaint(); tint(); $$('[data-theme]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === k)); };
  const change = k === 'system' ? sysDark.matches !== dark() : (k === 'dark') !== dark();
  if (!change || still() || !document.startViewTransition) return go();
  const r = from?.getBoundingClientRect(), x = r ? r.left + r.width / 2 : innerWidth / 2, y = r ? r.top + r.height / 2 : 0, far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(go).ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: 620, easing: 'cubic-bezier(.3,0,.1,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}
const tint = () => $$('meta[name=theme-color]').forEach((m) => { m.removeAttribute('media'); m.content = getComputedStyle(root).backgroundColor; });
const theme = () => store.get('theme') || 'system';
sysDark.addEventListener('change', () => { if (theme() === 'system') setTheme('system'); });
tint();
function setPlain(on) {
  store.set('look', on ? 'plain' : null); root.classList.toggle('plain', on); $('#css-plain').media = on ? 'all' : 'not all'; $('#css-modern').media = on ? 'not all' : 'all';
  List.now?.close(); gallery(); if (stage.dataset.on) mountStage(); requestAnimationFrame(() => { tint(); $('#options').scrollIntoView({ block: 'nearest' }); });
}

/* Page options */
const opt = $('#options'); let sh, langList;
const langs = D.langs.map((l) => ({ v: l.id, t: l.name, s: l.also === l.name ? '' : l.also }));
function openSheet() {
  sh = el(U.sheet(t, { theme: theme(), plain: plain(), lang: U.listbox(t, { id: 'lang', label: t.language, value: D.lang, all: langs, options: langs }) }));
  opt.after(sh); opt.setAttribute('aria-expanded', 'true');
  langList = new List({ id: 'lang', root: sh, label: t.language, find: t.findLang, value: D.lang, all: langs, onopen: (o) => sh?.classList.toggle('has-pop', o), onpick: (v) => { const l = D.langs.find((x) => x.id === v); if (v !== D.lang) location.href = D.base + l.path + (location.hash.startsWith('#design=') ? '' : location.hash); } });
  sh.addEventListener('click', (e) => { const b = e.target.closest('button,a'); if (!b) return; if (b.dataset.theme) setTheme(b.dataset.theme, b); else if (b.dataset.act === 'close-sheet') closeSheet(true); else if (b.dataset.act === 'plain') { setPlain(!plain()); b.setAttribute('aria-checked', plain()); } else if (b.matches('a')) closeSheet(); });
  $('.h-ib', sh).focus({ preventScroll: true });
}
function closeSheet(back) { if (!sh) return; sh.remove(); sh = null; opt.setAttribute('aria-expanded', 'false'); if (back) opt.focus({ preventScroll: true }); }
opt.addEventListener('click', () => (sh ? closeSheet(true) : openSheet()));
addEventListener('pointerdown', (e) => { if (sh && !sh.contains(e.target) && !opt.contains(e.target)) closeSheet(); });
addEventListener('focusin', (e) => { if (sh && !sh.contains(e.target) && e.target !== opt) closeSheet(); });

/* The menu on a right click */
let menu, menuBack;
function closeMenu(back) { if (!menu) return; menu.remove(); menu = null; if (back) menuBack?.focus?.({ preventScroll: true }); }
const partOf = (x) => { const s = x.closest('section[id]'); return s ? '#' + s.id : '#top'; };
addEventListener('contextmenu', (e) => {
  if (plain() || e.shiftKey || touch.matches || e.target.closest('input,textarea') || view?.open) return;
  e.preventDefault(); closeMenu(); List.now?.close(); closeSheet(); menuBack = document.activeElement;
  const link = e.target.closest('a[href]'), picked = String(getSelection()).trim(), part = partOf(e.target), items = [];
  if (picked) items.push(['copytext', 'copy', t.cCopyText], '-');
  if (link) items.push(['open', 'arrow_ne', t.cOpen], ['link', 'link', t.cCopyLink], '-');
  items.push(['dl', 'down', main === 'setup' ? t.dlWin : t.dlLinux]); if (!link) items.push(['part', 'link', t.cPart]);
  items.push('-', ['find', 'search', t.cFind], ['theme', dark() ? 'light' : 'dark', dark() ? t.toLight : t.toDark], ['options', 'tune', t.options], '-', ['top', 'up', t.top]);
  menu = el(`<div class="h-menu h-ctx" role="menu" aria-label="${U.esc(t.menu)}">${U.context(items)}</div>`); menuAt = scrollY; body.append(menu);
  let x = e.clientX, y = e.clientY; if (!x && !y) { const r = e.target.getBoundingClientRect(); x = r.left + 16; y = r.bottom; }
  const w = menu.offsetWidth, h = menu.offsetHeight, l = Math.max(8, Math.min(x, innerWidth - w - 8)), tp = Math.max(8, Math.min(y, innerHeight - h - 8)); menu.style.left = l + 'px'; menu.style.top = tp + 'px'; menu.style.transformOrigin = `${x - l}px ${y - tp}px`;
  const its = $$('.h-mi', menu); its[0].focus({ preventScroll: true });
  menu.addEventListener('keydown', (k) => { const i = its.indexOf(document.activeElement), g = { ArrowDown: 1, ArrowUp: -1 }[k.key]; if (g) { k.preventDefault(); its[(i + g + its.length) % its.length].focus(); } else if (k.key === 'Home' || k.key === 'End') { k.preventDefault(); its.at(k.key === 'Home' ? 0 : -1).focus(); } else if (k.key === 'Escape' || k.key === 'Tab') { k.preventDefault(); closeMenu(true); } });
  menu.addEventListener('click', (k) => {
    const b = k.target.closest('[data-do]'); if (!b) return; const d = b.dataset.do; closeMenu();
    if (d === 'copytext') copy(picked); else if (d === 'open') window.open(link.href, '_blank', 'noopener'); else if (d === 'link') copy(link.href); else if (d === 'part') copy(location.origin + location.pathname + part); else if (d === 'dl') $('#primary').click(); else if (d === 'find') { location.hash = '#designs'; search.focus(); } else if (d === 'theme') setTheme(dark() ? 'light' : 'dark', { getBoundingClientRect: () => ({ left: x, top: y, width: 0, height: 0 }) }); else if (d === 'options') { scrollTo({ top: scrollY }); openSheet(); } else if (d === 'top') scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
  });
});
addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target) && !(menu.dataset.of && menuBack.contains(e.target))) closeMenu(); });
let menuAt = 0; addEventListener('scroll', () => { if (menu && Math.abs(scrollY - menuAt) > 24) closeMenu(); }, { passive: true });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { if (menu) closeMenu(true); else if (sh) closeSheet(true); } });

/* Taking a design with you: the browser puts one file together, the way the build does for the zip */
const kept = {}, b64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(b); });
const grab = (p) => (kept[p] ??= fetch(D.base + p).then((r) => { if (!r.ok) throw new Error(p); return /woff2$/.test(p) ? r.blob().then(b64) : r.text(); }).catch((e) => { delete kept[p]; throw e; }));
async function take(c, kind, from) {
  const file = `${c.file}.${kind}`; snack(U.say('down', fill(t.takeWait, { n: c.t }))); let url;
  try {
    const p = await parts(await grab(`designs/${c.id}.html`), grab), text = kind === 'svg' ? svg(p, !dark()) : alone(p), blob = new Blob([text], { type: kind === 'svg' ? 'image/svg+xml' : 'text/html' });
    url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = file; a.hidden = true; (view?.open ? view : body).append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    const done = () => snack(U.snack(t, file, U.mb(blob.size))); view?.open ? done() : leap(from, done);
  } catch { snack(U.say('retry', t.takeFail)); }
}
function takeMenu(btn, c) {
  if (menu?.dataset.of === c.id) return closeMenu(true);
  closeMenu(); List.now?.close(); menuBack = btn; const home = btn.closest('dialog') || body;
  menu = el(`<div class="h-menu h-down" role="menu" aria-label="${U.esc(fill(t.takeOne, { n: c.t }))}">${U.context([['html', 'globe', t.takeHtml], ['svg', 'pic', t.takeSvg]])}</div>`); menu.dataset.of = c.id; menuAt = scrollY; home.append(menu);
  const r = btn.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight, up = r.bottom + h + 16 > innerHeight; menu.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px'; menu.style.top = (up ? r.top - h - 8 : r.bottom + 8) + 'px'; menu.style.transformOrigin = up ? '100% 100%' : '100% 0';
  const its = $$('.h-mi', menu); its[0].focus({ preventScroll: true });
  menu.addEventListener('keydown', (k) => { const i = its.indexOf(document.activeElement); if (k.key === 'ArrowDown' || k.key === 'ArrowUp') { k.preventDefault(); its[(i + 1) % 2].focus(); } else if (k.key === 'Escape' || k.key === 'Tab') { k.preventDefault(); k.stopPropagation(); closeMenu(true); } });
  menu.addEventListener('click', (k) => { const b = k.target.closest('[data-do]'); if (!b) return; k.stopPropagation(); closeMenu(true); take(c, b.dataset.do, btn); });
}
$('#gal').addEventListener('click', (e) => { const b = e.target.closest('.h-take1'); if (b) takeMenu(b, cards.find((c) => c.li.contains(b))); });
$('#take-all').addEventListener('click', (e) => { const a = e.currentTarget; leap(a, () => snack(U.snack(t, 'material-hugging-face-designs.zip', U.mb(D.zip)))); });

/* Copy and send */
async function copy(text, btn) {
  let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch { const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;top:0;opacity:0'; body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch { /* not allowed */ } a.remove(); }
  if (!ok) return; const s = btn && $('span', btn); if (s) { const was = t.copy; s.textContent = t.copied; setTimeout(() => (s.textContent = was), 1800); } else snack(`${U.badge('cookie', 'var(--sun)', 'var(--onsun)', 'check')}<div><b>${U.esc(t.copied)}</b><small>${U.esc(text.slice(0, 90))}</small></div>`);
}
$$('[data-copy]').forEach((b) => b.addEventListener('click', () => copy($('code', b.parentElement).textContent, b)));
$('[data-act=share]').addEventListener('click', async () => { const url = location.origin + location.pathname; if (navigator.share) { try { await navigator.share({ title: document.title, url }); } catch { /* closed */ } } else copy(url); });
/* The small Codex reset meter: read only while it is on screen, and shared with the workshop */
const meter = $('#meter'), clock = new Intl.DateTimeFormat(D.lang === 'yue' ? 'zh-Hant-HK' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); let meterOn = false, meterWas = '';
function drawMeter() {
  const s = Reset.seen(), c = Reset.chances(s), read = Math.max(s.read ?? 0, s.listRead ?? 0), last = Reset.lastReset(s), o = { lang: D.lang, now: Date.now(), last, p24: c.p24, p48: c.p48, off: !Reset.own().read, away: s.bad > 0, href: t.shop + '#/reset', read: read ? fill(D.lang === 'yue' ? '{t} 讀取。' : 'Read {t}.', { t: clock.format(read) }) : '' };
  const is = JSON.stringify({ ...o, now: 0 }), ago = $('[data-cm=ago]', meter);
  if (is === meterWas && ago) { const x = Reset.span(o.now - last, D.lang); if (ago.textContent !== x) ago.textContent = x; } else if (is !== meterWas) { meterWas = is; const had = meter.contains(document.activeElement) && document.activeElement.className; meter.innerHTML = small(o); if (had) $('.' + had.split(' ')[0], meter)?.focus({ preventScroll: true }); }
}
const askMeter = () => { if (meterOn && !document.hidden) Reset.read().then(drawMeter); };
new IntersectionObserver((l) => { meterOn = l.at(-1).isIntersecting; askMeter(); }, { rootMargin: '200px' }).observe(meter);
Reset.watch(drawMeter); drawMeter(); setInterval(() => { if (meterOn && !document.hidden) drawMeter(); }, 1000); setInterval(askMeter, 15000); document.addEventListener('visibilitychange', askMeter);
root.dataset.ready = '1';
