// Writes src/icons.js: only the icons and shapes the page uses, taken from design/icons.json.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const src = new URL('src/', import.meta.url), d = JSON.parse(readFileSync(new URL('../design/icons.json', import.meta.url), 'utf8'));
const text = ['ui.js', 'page.mjs', 'strings.mjs', 'site.js', 'live.js', 'try.js', 'data.mjs'].map((f) => { try { return readFileSync(new URL(f, src), 'utf8'); } catch { return ''; } }).join('\n') + readFileSync(new URL('boards.mjs', import.meta.url), 'utf8') + readFileSync(new URL('shop-boards.mjs', import.meta.url), 'utf8');
const used = Object.keys(d.icons).filter((k) => new RegExp(`['"]${k}['"]`).test(text));
const pts = (s) => s.match(/-?\d+(?:\.\d+)?/g).map(Number);
const shapes = Object.fromEntries(['cookie', 'clover', 'sunny', 'flower', 'gem', 'puffy', 'circle', 'burst'].map((k) => [k, pts(d.shapes[k])]));
for (const [k, v] of Object.entries(shapes)) if (v.length !== 240) throw new Error(`${k} has ${v.length / 2} points`);
writeFileSync(new URL('icons.js', src), `// Made by site/icons.mjs from design/icons.json. Material Symbols Rounded, Apache License 2.0.\nexport const ICONS = ${JSON.stringify(Object.fromEntries(used.map((k) => [k, d.icons[k][0]])))};\nexport const SHAPES = ${JSON.stringify(shapes)};\n`);
console.log(used.length + ' icons');
