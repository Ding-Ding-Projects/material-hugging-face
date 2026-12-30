// What the page needs from the rest of the repository: releases, the designs, and the questions.
import { readFileSync } from 'node:fs';
import { GROUPS_YUE } from './strings.mjs';
const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const ICON = { Hub: 'hub', Chat: 'chat', Look: 'palette', Repositories: 'folder', Spaces: 'space', Inference: 'infer', 'Jobs and storage': 'compute', 'This PC': 'local', Training: 'train', Evaluation: 'evalu', Agents: 'agent', Account: 'account', 'App features': 'spark', 'Built-in tools': 'tools', 'Plain mode': 'speed', 'Small windows': 'term', 'This page': 'globe' };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function faq(lang) {
  const md = read(lang === 'yue' ? 'docs/faq.yue.md' : 'docs/faq.md');
  return [...md.matchAll(/^## (.+?) \{#([\w-]+)\}\n([\s\S]*?)(?=\n## |\n*$(?![\s\S]))/gm)].map((m) => ({ q: m[1], id: m[2], a: m[3].split('\n').filter((l) => l && !/^\[.*\]\(#/.test(l)).join(' ') }));
}
export function list(lang, page = []) {
  const c = JSON.parse(read('design/canvas.json')), out = [];
  for (const p of c.pages) {
    const file = Object.keys(c.boards).find((k) => c.boards[k].page === p.id), b = c.boards[file];
    const cut = p.name.indexOf(': '), g = p.name.slice(0, cut), n = p.name.slice(cut + 2);
    out.push({ id: 'app/' + file.replace('.dc.html', ''), file, gid: g, file2: slug(p.name), g: lang === 'yue' ? GROUPS_YUE[g] || g : g, t: n[0].toUpperCase() + n.slice(1), w: b.w, h: b.h });
  }
  for (const b of page) out.push({ id: 'page/' + b.id, gid: 'This page', file2: slug('Landing page: ' + b.name.en), g: lang === 'yue' ? GROUPS_YUE['This page'] : 'This page', t: b.name[lang], w: b.w, h: b.h });
  for (const d of out) if (!(d.icon = ICON[d.gid])) throw new Error(`The group "${d.gid}" of the designs has no icon here.`);
  for (const d of out) d.search = `${d.t} ${d.g} ${d.gid} ${d.id.split('/')[1]}`;
  const groups = [];
  for (const d of out) { const g = groups.find((x) => x.id === d.gid); if (g) g.n++; else groups.push({ id: d.gid, t: d.g, n: 1 }); }
  return { list: out, groups };
}
export { pick } from './releases.js';
