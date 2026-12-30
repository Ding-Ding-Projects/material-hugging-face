// Makes the site in site/dist. Usage: node site/build.mjs [file with the newest answer of GitHub about releases]
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { guide } from './guide.mjs';
import { pictures } from './pictures.mjs';
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import * as P from './src/page.mjs';
import { T, LANGS } from './src/strings.mjs';
import { list, faq, pick } from './src/data.mjs';
import { tokenCss, light, dark } from './src/tokens.mjs';
import { esc } from './src/ui.js';
import { boards, draw } from './boards.mjs';
import { parts, html as alone, svg } from './src/export.js';
import { zip, xhtml } from './zip.mjs';
const here = new URL('./', import.meta.url), dist = new URL('dist/', here), read = (p) => readFileSync(new URL(p, here), 'utf8');
const out = (p, s) => { mkdirSync(new URL('./', new URL(p, dist)), { recursive: true }); writeFileSync(new URL(p, dist), s); };
rmSync(dist, { recursive: true, force: true });
let releases = JSON.parse(read('releases.json'));
if (process.argv[2]) { const now = pick(JSON.parse(readFileSync(process.argv[2], 'utf8'))); if (now.length) releases = now.slice(0, 40); }

const fonts = (up) => `@font-face{font-family:'Google Sans Flex';src:url(${up}fonts/google-sans-flex.woff2) format('woff2');font-weight:400 700;font-stretch:100% 125%;font-display:swap}\n@font-face{font-family:'Google Sans Code';src:url(${up}fonts/google-sans-code.woff2) format('woff2');font-weight:300 800;font-display:swap}\n`;
out('assets/site.css', fonts('../') + tokenCss + read('src/site.css') + read('src/meter.css'));
out('assets/plain.css', read('src/plain.css'));
for (const f of ['site.js', 'ui.js', 'icons.js', 'releases.js', 'early.js', 'design.js', 'live.js', 'try.js', 'export.js', 'reset.js', 'meter.js']) out('assets/' + f, read('src/' + f));
mkdirSync(new URL('fonts/', dist));
for (const f of ['google-sans-flex.woff2', 'google-sans-code.woff2', 'LICENSE-google-sans-flex.txt', 'LICENSE-google-sans-code.txt']) copyFileSync(new URL('fonts/' + f, here), new URL('fonts/' + f, dist));
copyFileSync(new URL('../ui/public/icon.svg', here), new URL('icon.svg', dist));
out('.nojekyll', '');

const page = boards.map((b) => ({ id: b.id, name: b.name, w: b.w, h: b.h }));
// The designs of the app: the drawings of design/preview as pages, with the rules they share in one file.
const app = list('en').list.map((d) => {
  const s = read(`../design/preview/${d.file.replace('.dc.html', '.svg')}`), a = s.indexOf('<style>') + 7, b = s.indexOf('</style>');
  return { ...d, size: /viewBox="0 0 (\d+) (\d+)"/.exec(s).slice(1), rules: cut(s.slice(a, b).replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&')), html: s.slice(b + 8, s.lastIndexOf('</div></foreignObject>')) };
});
function cut(css) { const o = []; let n = 0, f = 0; for (let i = 0; i < css.length; i++) { if (css[i] === '{') n++; else if (css[i] === '}' && --n === 0) { o.push(css.slice(f, i + 1).trim()); f = i + 1; } } return o; }
const every = app[0].rules.filter((r) => app.every((d) => d.rules.includes(r))), both = new Set(every);
const firstOwn = Math.min(...app.map((d) => d.rules.findIndex((r) => !both.has(r))).filter((i) => i >= 0));
const a1 = every.slice(0, firstOwn), a2 = every.slice(firstOwn);
out('designs/app-1.css', fonts('../') + 'html.is-still,html.is-still *{scrollbar-width:none!important}\n' + a1.join('\n')); out('designs/app-2.css', a2.join('\n'));
for (const d of app) {
  const own = d.rules.map((r, i) => [r, i]).filter(([r]) => !both.has(r)), mid = own.filter(([, i]) => i === firstOwn), late = own.filter(([, i]) => i !== firstOwn);
  out(`designs/${d.id}.html`, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${esc(d.t)}</title><link rel="stylesheet" href="../app-1.css"><style>${mid.map(([r]) => r).join('\n')}</style><link rel="stylesheet" href="../app-2.css"><style>${late.map(([r]) => r).join('\n')}</style><script src="../../assets/design.js"></script></head><body data-w="${d.size[0]}" data-h="${d.size[1]}">${d.html}</body></html>\n`);
}
for (const b of boards) {
  const s = draw(b, b.name.en), css = s.slice(s.indexOf('<style>') + 7, s.indexOf('</style>')), html = s.slice(s.indexOf('</helmet>') + 9, s.indexOf('</x-dc>'));
  out(`designs/page/${b.id}.html`, `<!doctype html>\n<html lang="${b.id === 'Cantonese' ? 'yue-Hant-HK' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${esc(b.name.en)}</title><style>${fonts('../../')}${css}</style><script src="../../assets/design.js"></script></head><body data-w="${b.w}" data-h="${b.h}">${xhtml(html)}</body></html>\n`);
}

// Every design as files that open by themselves, all in one zip. One design at a time is made in the browser by the same code.
const all = list('en', page).list, seen = {}, get = async (p) => (/\.woff2$/.test(p) ? readFileSync(new URL(p, dist)).toString('base64') : readFileSync(new URL(p, dist), 'utf8')), pack = [];
for (const d of all) {
  const p = await parts(readFileSync(new URL(`designs/${d.id}.html`, dist), 'utf8'), async (x) => (seen[x] ??= await get(x)));
  pack.push([`html/${d.file2}.html`, alone(p)], [`svg/${d.file2}.svg`, svg(p, true)]);
}
if (new Set(pack.map(([n]) => n)).size !== all.length * 2) throw new Error('Two designs share a file name');
const readme = `The designs of Material Hugging Face\n\nhtml/  ${all.length} designs as pages. Open one in a browser; it needs no internet and follows light or dark.\nsvg/   The same designs as pictures in light colours. They hold web page parts, so open them in a browser.\n\nNames, prices and numbers in the designs are examples.\nThe designs are part of the project and under its licence, which is in LICENSE.txt.\nThe fonts inside are Google Sans Flex and Google Sans Code, under the SIL Open Font License in the folder fonts.\n`;
const bundle = zip([['README.txt', readme], ['LICENSE.txt', readFileSync(new URL('../LICENSE', here), 'utf8')], ...['google-sans-flex', 'google-sans-code'].map((f) => [`fonts/LICENSE-${f}.txt`, readFileSync(new URL(`fonts/LICENSE-${f}.txt`, here), 'utf8')]), ...pack]);
writeFileSync(new URL('designs/all-designs.zip', dist), bundle);

const site = 'https://ding-ding-projects.github.io/material-hugging-face/';
// The picture that shows when the address is shared. Its address changes when the picture does.
const social = readFileSync(new URL('../social-preview.png', here)), mark = createHash('sha256').update(social).digest('hex').slice(0, 10), card = `<meta property="og:site_name" content="Material Hugging Face"><meta property="og:image" content="${site}social-preview.png?v=${mark}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1280"><meta property="og:image:height" content="640"><meta property="og:image:alt" content="The home page of the app beside its name"><meta name="twitter:card" content="summary_large_image">`;
writeFileSync(new URL('social-preview.png', dist), social); copyFileSync(new URL('icons/icon-180.png', here), new URL('icon-180.png', dist));

// The workshop, made from the parts of the app. It needs the packages of the repository: npm ci.
if (!process.env.NO_WORKSHOP) {
  const root = fileURLToPath(new URL('../', here)), vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', here)), git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  for (const c of ['site/web/vite.config.ts', 'site/web/vite.editor.config.ts']) execFileSync(process.execPath, [vite, 'build', '-c', c, '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
  mkdirSync(new URL('pictures/', dist), { recursive: true }); // the articles show them
  for (const f of readdirSync(new URL('../docs/pictures/', here)).filter((x) => x.endsWith('.webp'))) copyFileSync(new URL('../docs/pictures/' + f, here), new URL('pictures/' + f, dist));
  const yue = new Map(list('yue', page).list.map((d) => [d.id, d]));
  out('workshop/site.json', JSON.stringify({ built: new Date().toISOString(), zip: bundle.length, releases, designs: list('en', page).list.map((d) => ({ id: d.id, t: d.t, tYue: yue.get(d.id).t, g: d.g, gYue: yue.get(d.id).g, w: d.w, h: d.h, file: d.file2 })) }));
  out('workshop/build.json', JSON.stringify({ version: releases[0].v, commit: git('rev-parse', 'HEAD'), changed: git('log', '-1', '--format=%cI') }));
  out('workshop/pictures.json', JSON.stringify(pictures()));
  const g = await guide(releases[0].v, releases[0].date.slice(0, 10)); writeFileSync(new URL('material-hugging-face-guide.pdf', dist), g.bytes); console.log(`Guide: ${g.articles} articles on ${g.pages} pages, ${g.inside} links between them, ${Math.round(g.bytes.length / 1e3)} KB`);
  // The workshop opens without a connection once it was open with one, and can be put on a home screen.
  for (const n of [192, 512]) copyFileSync(new URL(`icons/icon-${n}.png`, here), new URL(`workshop/icon-${n}.png`, dist));
  out('workshop/manifest.webmanifest', JSON.stringify({ name: 'Material Hugging Face workshop', short_name: 'Workshop', description: 'Tools, guides, designs and downloads', start_url: './', scope: './', display: 'standalone', background_color: '#f3f5fb', theme_color: '#f3f5fb', icons: [192, 512].map((n) => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })) }));
  const files = readdirSync(new URL('workshop/', dist), { recursive: true }).filter((f) => /\.(js|css|html|json|svg|woff2)$/.test(f)), main = files.filter((f) => /^(index\.html|plain\.css|icon\.svg|site\.json|build\.json|pictures\.json|assets\/(index-.*\.(js|css)|(google-sans-\w+-latin-(wght|full)-normal|material-symbols-rounded)-.*\.woff2))$/.test(f));
  out('workshop/offline.js', read('web/offline.js').replace('__NAME__', createHash('sha256').update(files.sort().join()).update(git('rev-parse', 'HEAD')).digest('hex').slice(0, 12)).replace('__FIRST__', JSON.stringify(['./', ...main])));
  const shop = new URL('workshop/index.html', dist); writeFileSync(shop, readFileSync(shop, 'utf8').replace('</title>', `</title>${card}<link rel="apple-touch-icon" href="../icon-180.png"><link rel="manifest" href="./manifest.webmanifest">`));
}

const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self' https://api.github.com https://codex-reset.com; frame-src 'self'; base-uri 'none'; form-action 'none'";
for (const l of LANGS) {
  const base = l.path ? '../' : './', t = { ...T[l.id], shop: base + 'workshop/' }, L = list(l.id, page);
  const o = { tag: l.id === 'en' ? 'en' : l.tag, releases, designs: base + 'designs/', faq: faq(l.id), show: 12, zip: bundle.length, ...L };
  o.versionBox = P.versionBox(t, o); o.groupBox = P.groupBox(t, o);
  const data = { lang: l.id, base, t, zip: bundle.length, releases, groups: L.groups, langs: LANGS };
  out(l.path + 'index.html', `<!doctype html>
<html lang="${l.tag}" class="h"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${esc(t.title)}</title><meta name="description" content="${esc(t.description)}">
<meta name="theme-color" content="${light.bg}" media="(prefers-color-scheme: light)"><meta name="theme-color" content="${dark.bg}" media="(prefers-color-scheme: dark)">
<link rel="canonical" href="${site}${l.path}">${LANGS.map((x) => `<link rel="alternate" hreflang="${x.tag}" href="${site}${x.path}">`).join('')}
<meta property="og:title" content="${esc(t.title)}"><meta property="og:description" content="${esc(t.description)}"><meta property="og:type" content="website">${card}<link rel="apple-touch-icon" href="${base}icon-180.png"><meta property="og:url" content="${site}${l.path}">
<link rel="icon" href="${base}icon.svg" type="image/svg+xml">
<link rel="stylesheet" id="css-modern" href="${base}assets/site.css"><link rel="stylesheet" id="css-plain" href="${base}assets/plain.css" media="not all">
<script src="${base}assets/early.js"></script><script type="module" src="${base}assets/site.js"></script></head>
<body class="h-body">${P.body(t, o)}<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script></body></html>
`);
}
out('404.html', `<!doctype html><html lang="en" class="h"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Not found</title><link rel="stylesheet" href="/material-hugging-face/assets/site.css"></head><body class="h-body"><main class="h-wrap" style="padding-top:96px"><h1 class="h-h1">This page is not here</h1><p class="h-lead">It may have moved. The start page has everything.</p><div class="h-acts"><a class="h-btn h-sun h-big" href="/material-hugging-face/">Go to the start page</a></div></main></body></html>\n`);
console.log(`Built: ${app.length} app designs, ${boards.length} page designs, ${releases.length} versions, newest ${releases[0].v}, all designs in ${(bundle.length / 1e6).toFixed(1)} MB`);
