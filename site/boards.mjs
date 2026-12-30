// Draws the design boards of this page. Usage: node site/boards.mjs <folder for the canvas files> [labels.json]
// Without labels the boards go to site/design with plain names. Each board is one page of the design canvas.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import * as P from './src/page.mjs';
import { T, LANGS } from './src/strings.mjs';
import { list, faq } from './src/data.mjs';
import { tokenCss, light, dark } from './src/tokens.mjs';
import { sheet, listbox, viewer, context, snack, shape, icon, badge, esc, match, mb } from './src/ui.js';
import { shopBoards } from './shop-boards.mjs';
import { resetBoards } from './reset-boards.mjs';
const here = new URL('./', import.meta.url), read = (p) => readFileSync(new URL(p, here), 'utf8');
const releases = JSON.parse(read('releases.json'));
const css = tokenCss + read('src/site.css') + read('src/meter.css'), plain = read('src/plain.css');

// A design of the app, drawn inside a board: its own markup, at its own size, scaled down.
const cache = {};
function design(id) {
  if (cache[id]) return cache[id];
  const s = read(`../design/preview/${id}.svg`), a = s.indexOf('<style>') + 7, b = s.indexOf('</style>');
  const css = s.slice(a, b).replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/^body\{margin:0\}\s*/, '');
  const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(s);
  return (cache[id] = { css, w: +w, h: +h, html: s.slice(b + 8, s.lastIndexOf('</div></foreignObject>')) });
}
function rules(css) { const out = []; let depth = 0, from = 0; for (let i = 0; i < css.length; i++) { if (css[i] === '{') depth++; else if (css[i] === '}' && --depth === 0) { out.push(css.slice(from, i + 1).trim()); from = i + 1; } } return out; }
class Used { constructor() { this.seen = new Map(); } add(id) { const d = design(id); for (const r of rules(d.css)) if (!this.seen.has(r)) this.seen.set(r, 1); return d; } css() { return [...this.seen.keys()].join('\n'); } }
const live = (u, id, box, o = {}) => { const d = u.add(id), w = o.w || d.w, k = box / w; return `<div class="h-live" style="width:${w}px;height:${Math.max(d.h, Math.round(2000 / k))}px;transform:scale(${k.toFixed(4)})">${d.html.replace(/class="(app[^"]*)"/, (m, c) => `class="still ${c.replace(/ light\b/, '')}${o.dark ? '' : ' light'}"`)}</div>`; };

function base(lang, x = {}) {
  const t = T[lang], tag = LANGS.find((l) => l.id === lang).tag;
  const o = { tag: lang === 'en' ? 'en' : tag, releases, designs: '#', faq: faq(lang), openQ: 1, reset: { now: 187.8e6, last: 1, p24: 26, p48: 44 }, ...list(lang, boards.map((b) => ({ id: b.id, name: b.name, w: b.w, h: b.h }))), ...x };
  o.versionBox = P.versionBox(t, o); o.groupBox = P.groupBox(t, o);
  return [t, o];
}
const wrap = (cls, inner) => `<div class="h ${cls}" style="position:relative;min-height:100%"><div class="h-body">${inner}</div></div>`;
const first = ['app/Main', 'app/Home', 'app/ModelPage', 'app/ChatCompare', 'app/DataStudio', 'app/Merge', 'app/JobPage', 'app/Minecraft', 'app/PlainChat'];
function whole(lang, th, phone) {
  const u = new Used(), dk = th === 'dark';
  const [t, o] = base(lang, { phone, show: 9, inside: (id) => live(u, id, phone ? 350 : 892, { dark: dk, w: phone ? 440 : 1240 }), zip: 28e6, thumb: (d) => live(u, d.file.replace('.dc.html', ''), phone ? 350 : 410, { dark: dk, w: phone ? 440 : 1440 }) });
  o.cards = first.slice(0, phone ? 2 : 9).map((id) => o.list.find((d) => d.id === id));
  return { html: wrap(th, P.body(t, o)), css: css + u.css() };
}
const panel = (title, inner, w = '') => `<section style="${w}"><h2 class="h-h3" style="margin:0 0 20px">${esc(title)}</h2>${inner}</section>`;

const boards = [
  { id: 'Page', w: 1440, h: 10920, name: { en: 'The page, light', yue: '成版，淺色' }, draw: () => whole('en', 'light') },
  { id: 'PageDark', w: 1440, h: 10920, name: { en: 'The page, dark', yue: '成版，深色' }, draw: () => whole('en', 'dark') },
  { id: 'Phone', w: 390, h: 16999, name: { en: 'The page on a phone', yue: '手機版' }, draw: () => whole('en', 'light', true) },
  { id: 'Cantonese', w: 1440, h: 10659, name: { en: 'The page in Cantonese', yue: '廣東話版' }, draw: () => whole('yue', 'light') },
  { id: 'Plain', w: 1440, h: 9582, name: { en: 'The plain look', yue: '樸素外觀' }, draw: () => { const [t, o] = base('en', { show: 200, noMore: true, zip: 28e6 }); return { html: wrap('light plain', P.body(t, o)), css: plain }; } },
  { id: 'Lists', w: 1440, h: 1320, name: { en: 'List boxes with search', yue: '有搜尋嘅清單' }, draw: lists },
  { id: 'Menus', w: 1440, h: 860, name: { en: 'Page options and right-click menu', yue: '版面選項同右鍵選單' }, draw: menus },
  { id: 'Viewer', w: 1440, h: 900, name: { en: 'A design, opened', yue: '打開咗嘅設計圖' }, draw: () => { const [t] = base('en'), u = new Used(); const d = live(u, 'Main', 1408); return { html: `<div class="h light" style="position:relative;height:900px"><div class="h-body" style="height:100%"><div class="h-view on" style="position:absolute">${viewer(t, { t: 'Chat window', g: 'Chat', w: 'wide', inside: d })}</div></div></div>`, css: css + u.css() }; } },
  { id: 'Moments', w: 1440, h: 1070, name: { en: 'Moments of movement', yue: '動起上嚟嘅一刻' }, draw: moments },
  { id: 'Parts', w: 1440, h: 1100, name: { en: 'Colours, type and shapes', yue: '顏色、字體同形狀' }, draw: parts },
  ...shopBoards,
  ...resetBoards,
];
function lists() {
  const [t, o] = base('en'), V = P.versions(t, o), G = P.groups(t, o);
  const pickq = (all, q, rx) => { const m = match(q, rx); return { q, rx, bad: m.bad, options: all.filter((x) => m.ok(x.t) || m.ok(x.t + ' ' + x.s)) }; };
  const box = (x) => `<div style="height:500px">${listbox(t, { open: true, at: 0, ...x })}</div>`;
  const g = { label: t.desGroup, find: t.findGroup, value: '', all: G };
  return { css, html: wrap('light', `<div class="h-wrap" style="padding-top:56px;padding-bottom:40px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:48px 40px">
${panel('Just opened', box({ id: 'a', label: t.version, find: t.findVersion, value: V[0].v, all: V, options: V }))}
${panel('Searching for a word', box({ id: 'b', ...g, value: 'Chat', ...pickq(G, 'tools') }))}
${panel('Searching with a pattern', box({ id: 'c', ...g, value: 'Hub', ...pickq(G, '^(chat|hub)|tion$', true) }))}
${panel('A pattern that is not finished', box({ id: 'd', ...g, at: -1, ...pickq(G, '(chat', true) }))}
${panel('Nothing found', box({ id: 'e', ...g, at: -1, ...pickq(G, 'zebra') }))}
${panel('Closed', `<div style="display:flex;flex-direction:column;gap:24px;align-items:flex-start">${listbox(t, { id: 'f', ...g, options: G })}${listbox(t, { id: 'g', label: t.language, value: 'en', all: [{ v: 'en', t: 'English' }], options: [] })}</div>`)}</div>`) };
}
const lang = (t, x = {}) => { const L = LANGS.map((l) => ({ v: l.id, t: l.name, s: l.also === l.name ? '' : l.also })); return listbox(t, { id: 'lang', label: t.language, find: t.findLang, value: 'en', all: L, options: L, ...x }); };
function menus() {
  const [t] = base('en');
  const at = (th, inner, w) => `<div class="h ${th}" style="flex:1 1 ${w}px;position:relative;border-radius:40px;background:var(--c1);padding:36px;min-height:700px;box-sizing:border-box"><div class="h-body" style="overflow:visible">${inner}</div></div>`;
  const s = (th) => sheet(t, { theme: th, plain: false, lang: lang(t) }).replace('h-sheet"', 'h-sheet" style="position:relative;inset:auto;width:100%"');
  const c = (dk) => `<div class="h-menu" style="padding:8px;margin-top:0;max-width:300px">${context([['dl', 'down', t.dlWin], ['part', 'link', t.cPart], '-', ['find', 'search', t.cFind], ['theme', dk ? 'light' : 'dark', dk ? t.toLight : t.toDark], ['options', 'tune', t.options], '-', ['top', 'up', t.top]])}</div>`;
  const l = `<div class="h-menu" style="padding:8px;max-width:300px;margin-top:20px">${context([['open', 'arrow_ne', t.cOpen], ['link', 'link', t.cCopyLink]])}</div>`;
  return { css, html: wrap('light', `<div style="display:flex;gap:24px;padding:80px 48px;align-items:stretch">${at('light', s('light'), 430)}${at('light', c() + l, 340)}${at('dark', s('dark'), 430)}</div>`) };
}
function moments() {
  const [t] = base('en'), s = releases[0].files.setup;
  const cell = (n, w, inner) => `<div><div style="position:relative;height:340px;border-radius:36px;background:var(--c1);overflow:hidden;display:grid;place-items:center">${inner}</div><p style="margin:14px 8px 0;font-size:16px;color:var(--on2)"><b style="color:var(--on);font-weight:620">${esc(n)}</b> ${esc(w)}</p></div>`;
  const big = (sh, k, rot = 0, ic = '') => `<div style="position:relative;width:${k}px;height:${k}px;display:grid;place-items:center;color:var(--onsun)"><div style="position:absolute;inset:0;transform:rotate(${rot}deg)">${shape(sh, 'var(--sun)')}</div>${ic}</div>`;
  const arrow = `<span style="position:relative;transform:scale(3.4)">${icon('down')}</span>`;
  const btn = `<a class="h-btn h-sun h-big" href="#get" style="border-radius:12px;min-height:56px;padding:0 20px;font-size:17px">${icon('down')}<span>${esc(t.dlWin)}</span></a>`;
  return { css, html: wrap('light', `<div class="h-wrap" style="padding-top:56px;padding-bottom:48px"><h2 class="h-h3" style="margin:0 0 20px">A download starts</h2><div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px">
${cell('Press.', 'The corners tighten under the finger.', btn)}${cell('Leap.', 'A cookie jumps out of the button.', big('cookie', 150, 20))}${cell('Land.', 'It turns into a burst and the arrow drops in.', big('burst', 230, 0, arrow))}${cell('Settle.', 'It shrinks into a line at the foot. Nothing is blocked meanwhile.', `<div class="h-snack" style="position:relative;left:auto;bottom:auto;transform:none;width:auto;margin:0 12px;animation:none">${snack(t, s.name, mb(s.size))}</div>`)}</div>
<h2 class="h-h3" style="margin:52px 0 20px">A question is asked in the example chat</h2><div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px">
${cell('Rest.', 'The cookie sits still behind the window.', big('cookie', 250))}${cell('Think.', 'It turns into a flower while the dots hop.', big('flower', 262, 40, '<span class="h-msg h-ai" style="align-self:center;position:relative"><span class="h-wait"><i></i><i></i><i></i></span></span>'))}${cell('Answer.', 'Words come in one by one and it opens like a sun.', big('sunny', 268, 75))}${cell('Rest.', 'It springs back. With less motion set, it never moves.', big('cookie', 250, 90))}</div></div>`) };
}
function parts() {
  const sw = (c, n, h, ink) => `<div style="background:${c};color:${ink};border-radius:20px;padding:14px 16px;min-height:76px;box-sizing:border-box;font-size:14px;line-height:1.35"><b style="font-weight:620;display:block">${n}</b>${esc(h)}</div>`;
  const set = (p) => [['p', 'Main blue', 'onp'], ['pc', 'Soft blue', 'onpc'], ['sun', 'Sunny', 'onsun'], ['gr', 'Green', 'ongr'], ['pk', 'Pink', 'onpk'], ['bg', 'Ground', 'on'], ['c1', 'Raised', 'on'], ['inv', 'Reverse', 'oninv']].map(([a, n, b]) => sw(p[a], n, p[a], p[b])).join('');
  const type = [['Hugging Face', 'h-h1', 'Headline, wide and round'], ['What you can do in it', 'h-h2', 'Section'], ['Run models on your computer', 'h-h3', 'Part']].map(([x, c, n]) => `<div><div class="${c}">${x}</div><small style="color:var(--on2);font-size:14px">${n}</small></div>`).join('');
  const T2 = T.en;
  return { css, html: wrap('light', `<div class="h-wrap" style="padding-top:56px;padding-bottom:56px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:52px 56px">
${panel('Light', `<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">${set(light)}</div>`)}
${panel('Dark', `<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">${set(dark)}</div>`)}
${panel('Type: Google Sans Flex', `<div style="display:flex;flex-direction:column;gap:24px">${type}<p style="margin:0;max-width:52ch">Text is 17 pixels, with room between the lines. Commands use <code style="font:450 15px 'Google Sans Code',monospace">Google Sans Code</code>.</p></div>`)}
${panel('Shapes', `<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px 16px">${['cookie', 'flower', 'sunny', 'clover', 'gem', 'puffy', 'burst', 'circle'].map((s) => `<div style="aspect-ratio:1;display:grid">${shape(s, 'var(--sun)')}</div>`).join('')}</div>`)}
${panel('Buttons', `<div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center"><button type="button" class="h-btn h-sun h-big">${icon('down')}<span>${T2.dlWin}</span></button><button type="button" class="h-btn h-ton h-big">${T2.allDl}</button><button type="button" class="h-btn h-pri">${T2.openDesign}</button><button type="button" class="h-btn h-gho">${icon('link')}${T2.share}</button><button type="button" class="h-ib" style="background:var(--c2)" aria-label="${T2.options}">${icon('tune')}</button></div>`)}
${panel('Files', `<div style="display:flex;gap:20px;flex-wrap:wrap">${P.FILES.map(([id, , s, b, i]) => badge(s, b, i, T2.files[id].icon)).join('')}</div>`)}</div>`) };
}

const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wdth,wght,ROND@6..144,25..151,1..1000,0..100&amp;family=Google+Sans+Code:wght@400..700&amp;family=Noto+Sans+HK:wght@400..700&amp;display=swap">';
export function draw(b, title) {
  const { html, css } = b.draw();
  if (/\{\{/.test(html + css)) throw new Error(b.id + ' holds a double brace');
  return `<!doctype html>\n<html lang="${b.id === 'Cantonese' ? 'yue-Hant-HK' : 'en'}">\n<head>\n<meta charset="utf-8">\n<title>${esc(title)}</title>\n<script src="./support.js"></script>\n</head>\n<body>\n<x-dc>\n<helmet>\n${/Plain$/.test(b.id) ? '' : FONTS + '\n'}<style>\nbody{margin:0}\n${css}\n</style>\n</helmet>\n${html}\n</x-dc>\n<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${b.w},"height":${b.h}}}'>\nclass Component extends DCLogic {\nrenderVals() { return {}; }\n}\n</script>\n</body>\n</html>\n`;
}
export { boards };
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const out = process.argv[2] || new URL('design/', here).pathname, L = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], 'utf8')) : null;
  const file = (i) => (i ? boards[i].id : 'Main') + '.dc.html';
  mkdirSync(out, { recursive: true });
  const c = { v: 3, createdOnFiles: { v: 1, at: '2026-12-28T07:30:00Z' }, title: L?.title || 'Landing page of Material Hugging Face', launch: { view: 'canvas', page: boards[0].id }, pages: [], boards: {}, order: [], notes: {}, designSystems: [] };
  boards.forEach((b, i) => {
    const n = L?.boards[b.id] || { name: b.name.en };
    writeFileSync(`${out}/${file(i)}`, draw(b, n.name));
    c.pages.push({ id: b.id, name: n.name });
    c.boards[file(i)] = { x: 0, y: 0, w: b.w, h: b.h, title: n.name, page: b.id, ...(i < 5 ? { expand: 'fill' } : {}) };
    c.order.push(file(i));
    if (n.note) c.notes['n' + b.id] = { x: b.w + 60, y: 0, w: 320, text: n.note, page: b.id, fill: 'blue', size: 'l' };
  });
  writeFileSync(`${out}/canvas.json`, JSON.stringify(c, null, 1) + '\n');
  console.log(`${boards.length} boards in ${out}`);
}
