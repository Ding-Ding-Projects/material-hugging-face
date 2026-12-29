// Writes the articles as pages of the project's wiki. Usage: node site/wiki.mjs <folder of a copy of the wiki>
import { writeFileSync } from 'node:fs';
import { articles } from './guide.mjs';
const out = process.argv[2], site = 'https://ding-ding-projects.github.io/material-hugging-face/', list = articles(), page = (a) => a.id.split('.').pop();
if (!out) throw new Error('Name the folder of the wiki');
if (new Set(list.map(page)).size !== list.length) throw new Error('Two articles share a name');
const by = new Map(list.map((a) => [a.file, page(a)]));
for (const a of list) writeFileSync(`${out}/${page(a)}.md`, `# ${a.title}\n\n${a.md.trim().replace(/\]\((?:\.\.?\/)*pictures\//g, `](${site}pictures/`).replace(/\]\(#\//g, `](${site}workshop/#/`).replace(/\]\((?!https?:|#)(?:[\w./-]*\/)?([\w-]+\.md)(#[^)]*)?\)/g, (m, f, h = '') => (by.has(f) ? `](${by.get(f)}${h})` : m)).replace(/ \{#([\w-]+)\}$/gm, '')}\n`);
const part = (t, f) => `**${t}**\n\n${list.filter(f).map((a) => `- [${a.title}](${page(a)})`).join('\n')}\n`, parts = [part('Using the app', (a) => a.id.startsWith('articles.')), part('In every part', (a) => a.id.startsWith('features.')), part('Tools that need a computer', (a) => a.id.startsWith('computer.')), part('More', (a) => !a.id.includes('.'))];
writeFileSync(`${out}/_Sidebar.md`, `[Home](Home)\n\n${parts.join('\n')}`);
writeFileSync(`${out}/Home.md`, `# Material Hugging Face\n\nA free desktop app for Hugging Face: models, datasets, Spaces and chat in one window, for Windows and Linux. It is an independent project and not made by Hugging Face.\n\n- [Download it](${site})\n- [Use its tools in your browser](${site}workshop/)\n- [Read all of this as a PDF for a phone](${site}material-hugging-face-guide.pdf)\n\n${parts.join('\n')}\nThese pages are written from the articles in the repository by \`site/wiki.mjs\`, so change them there.\n`);
console.log(`${list.length} pages`);
