// The guide: every article and question in one PDF with pages the size of a phone, a list of contents to tap
// and links between the articles. Text only; the pictures are on the site.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const need = createRequire(new URL('../ui/package.json', import.meta.url)), W = 360, H = 640, M = 26;
const root = new URL('../', import.meta.url), read = (p) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
export function articles() {
  const out = [];
  for (const dir of ['docs/articles', 'docs/features', 'site/web/docs/computer', 'site/web/docs', 'docs']) for (const f of readdirSync(new URL(dir + '/', root)).filter((x) => x.endsWith('.md') && !/^(FEATURES|faq\.yue)/.test(x)).sort()) {
    let md = read(`${dir}/${f}`), title; const m = /^---\n([\s\S]*?)\n---\n/.exec(md); if (m) { title = /^title: (.+)$/m.exec(m[1])[1]; md = md.slice(m[0].length); } else { title = /^# (.+)$/m.exec(md)[1]; md = md.replace(/^# .+\n/m, ''); }
    out.push({ id: `${dir.replace(/^.*docs\/?/, '').replace(/\//g, '.')}.${f.slice(0, -3)}`.replace(/^\./, '').toLowerCase(), file: f, title: title.replace(/\s*\{#.*\}/, ''), md });
  }
  return out;
}
export async function guide(version, date) {
  const { PDFDocument, StandardFonts, rgb, PDFName, PDFString } = need('pdf-lib'), doc = await PDFDocument.create();
  const F = { r: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold), c: await doc.embedFont(StandardFonts.Courier) }, ink = rgb(.1, .11, .13), blue = rgb(.04, .34, .82), soft = rgb(.38, .4, .45);
  const plain = (s) => [...s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2192/g, 'to').replace(/\u2026/g, '...')].filter((c) => { try { F.r.encodeText(c); return true; } catch { return false; } }).join('');
  const list = articles(), where = new Map(), links = []; let page, y;
  const next = () => { page = doc.addPage([W, H]); y = H - M; return page; }, room = (n) => { if (y - n < M + 14) next(); };
  const tap = (pg, rect, to) => links.push({ pg, rect, to });
  // A line is a row of words, each with its own font and perhaps a link.
  const spans = (s) => { const o = []; for (const m of s.matchAll(/\*\*(.+?)\*\*|`([^`]+)`|!\[[^\]]*\]\([^)]*\)|\[([^\]]+)\]\(([^)]+)\)|([^*`[!]+|[*`[!])/g)) { if (m[0].startsWith('![')) continue; const f = m[1] ? 'b' : m[2] ? 'c' : 'r', text = plain(m[1] ?? m[2] ?? m[3] ?? m[5] ?? ''); text.split(/(\s+)/).filter(Boolean).forEach((w) => o.push({ w, f, to: m[4] })); } return o; };
  const text = (s, { size = 11, gap = 5, x = M, first, color = ink, f } = {}) => {
    const right = W - M; let line = [], at = x; const h = size * 1.42;
    const flush = () => { if (!line.length) return; room(h); y -= h; for (const p of line) { page.drawText(p.w, { x: p.x, y: y + size * .3, size: p.f === 'c' ? size * .92 : size, font: F[p.f], color: p.to ? blue : color }); if (p.to) tap(page, [p.x, y, p.x + p.n, y + h], p.to); } if (first) { page.drawText(first, { x: x - 13, y: y + size * .3, size, font: F.b, color: blue }); first = ''; } line = []; at = x; };
    for (let p of spans(s)) { if (f) p = { ...p, f }; const z = p.f === 'c' ? size * .92 : size; if (/^\s+$/.test(p.w)) { if (line.length) at += F.r.widthOfTextAtSize(' ', size); continue; }
      let w = p.w; while (w) { let n = F[p.f].widthOfTextAtSize(w, z); if (at + n > right && line.length) { flush(); } let cut = w; while (x + F[p.f].widthOfTextAtSize(cut, z) > right) cut = cut.slice(0, -1); n = F[p.f].widthOfTextAtSize(cut, z); line.push({ ...p, w: cut, x: at, n }); at += n; w = w.slice(cut.length); } }
    flush(); y -= gap;
  };
  next(); page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(.85, .89, 1) }); page.drawCircle({ x: W - 50, y: H - 70, size: 110, color: rgb(1, .8, .36) }); y = H - 250;
  text('Material Hugging Face', { size: 30, f: 'b', gap: 10 }); text('The guide', { size: 20, gap: 14 }); text(`Version ${version}, ${date}`, { size: 11, color: soft }); text('Pictures and tools: ding-ding-projects.github.io/material-hugging-face', { size: 10, color: soft });
  const per = 22, contents = Array.from({ length: Math.ceil(list.length / per) }, () => doc.addPage([W, H]));
  for (const a of list) {
    next(); where.set(a.id, page); text(a.title, { size: 21, f: 'b', gap: 10 }); let code = null;
    for (const raw of a.md.split('\n')) {
      if (/^```/.test(raw)) { code = code === null ? '' : null; if (code === null) y -= 5; continue; } if (code !== null) { text('`' + (raw.replace(/`/g, "'") || ' ') + '`', { size: 9, gap: 0 }); continue; }
      const l = raw.trim(); let m; if (!l || /^!\[/.test(l) || /^\[.*\]\(#/.test(l) || /^\|[\s:|-]+\|$/.test(l) || /^<\/?[a-z]/.test(l)) continue;
      if ((m = /^(#{1,4}) (.+?)(\s*\{#.*\})?$/.exec(l))) { y -= 6; room(50); text(m[2], { size: m[1].length < 3 ? 15 : 12.5, f: 'b', gap: 4 }); }
      else if ((m = /^[-*] (.+)$/.exec(l))) text(m[1], { x: M + 14, first: '\u2022' }); else if ((m = /^(\d+)\. (.+)$/.exec(l))) text(m[2], { x: M + 16, first: m[1] });
      else text(l.startsWith('|') ? l.split('|').map((x) => x.trim()).filter(Boolean).join(': ') : l.replace(/^> /, ''), {});
    }
  }
  const pages = doc.getPages();
  contents.forEach((pg, i) => { page = pg; y = H - M; text('Contents', { size: 21, f: 'b', gap: 10 }); for (const a of list.slice(i * per, (i + 1) * per)) { const n = pages.indexOf(where.get(a.id)) + 1; y -= 24; pg.drawText(plain(a.title), { x: M, y: y + 7, size: 11, font: F.r, color: blue }); const num = String(n); pg.drawText(num, { x: W - M - F.r.widthOfTextAtSize(num, 11), y: y + 7, size: 11, font: F.r, color: soft }); tap(pg, [M - 4, y, W - M + 4, y + 24], '#' + a.id); } });
  pages.forEach((pg, i) => { if (i) pg.drawText(String(i + 1), { x: W / 2 - 6, y: 14, size: 9, font: F.r, color: soft }); });
  let inside = 0; const site = 'https://ding-ding-projects.github.io/material-hugging-face/';
  for (const { pg, rect, to } of links) {
    const id = to.startsWith('#') && !to.startsWith('#/') ? to.slice(1) : list.find((a) => to.replace(/#.*/, '').endsWith('/' + a.file) || to === a.file || to === `#/help/${a.id}`)?.id, goal = where.get(id);
    const act = goal ? { Dest: [goal.ref, 'XYZ', null, H, null] } : { A: { Type: 'Action', S: 'URI', URI: PDFString.of(/^https?:/.test(to) ? to : to.startsWith('#/') ? `${site}workshop/${to}` : `https://github.com/Ding-Ding-Projects/material-hugging-face/tree/main/docs/${to.replace(/^(\.\.?\/)+/, '')}`) } }; if (goal) inside++;
    pg.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0], ...act })));
  }
  doc.setTitle('Material Hugging Face: the guide'); doc.setLanguage('en'); doc.setSubject(`Version ${version}`); doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseNone'));
  return { bytes: await doc.save(), pages: pages.length, articles: list.length, inside };
}
