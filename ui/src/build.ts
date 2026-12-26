// Which build is running, from the facts written when it was made. Nothing here is guessed: a build
// without those facts says so.
import { nothing, TemplateResult } from 'lit';
import { html, say } from './words';
import { redraw } from './load';
import { formatTime } from './ui';

export interface Build { version: string; commit?: string; changed?: string; name?: { en: string; zh: string; photo: string } }
let build: Build | null | undefined;
export function readBuild(x: any): Build | null {
  if (typeof x?.version !== 'string' || !/^\d+\.\d+\.\d+/.test(x.version)) return null;
  const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined), n = x.name;
  return { version: x.version, commit: /^[0-9a-f]{40}$/.test(x.commit) ? x.commit : undefined, changed: Number.isNaN(Date.parse(text(x.changed) ?? '')) ? undefined : x.changed, name: text(n?.en) && text(n?.zh) && /^https:\/\/github\.com\/Ding-Ding-Projects\/dim-sum-photos\/releases\/download\//.test(n?.photo ?? '') ? { en: n.en, zh: n.zh, photo: n.photo } : undefined };
}
export function theBuild(): Build | null | undefined {
  if (build === undefined) { build = null; void fetch('./build.json').then((r) => (r.ok ? r.json() : null)).then((x) => { build = readBuild(x); if (build) redraw(); }, () => {}); }
  return build;
}
/** One line with the version, when it was last changed, and its dish. */
export function buildLine(): TemplateResult {
  const b = theBuild();
  return html`<p class="build-line" data-build>${b ? html`<span>${say`Version ${b.version}`}</span> <span>${b.changed ? say`updated ${formatTime(Date.parse(b.changed), { seconds: true })}` : say('when it was updated is not known')}</span>${b.name ? html` <a href=${b.name.photo} target="_blank" rel="noreferrer" title=${say`Picture of ${b.name.en}`}>${b.name.en} · ${b.name.zh}</a>` : nothing}` : html`<span>${say('Which build this is, is not known.')}</span>`}</p>`;
}
