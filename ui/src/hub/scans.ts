// What Hugging Face's scanners said about a file. Pickle files can run programs when they are
// opened, so what they bring in is listed one by one.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { icon } from '../c';
import { card } from '../views/parts';

type Level = 'good' | 'careful' | 'bad' | 'unknown';
const level = (x: unknown): Level => (['safe', 'innocuous', 'clean', 'ok'].includes(String(x)) ? 'good' : ['suspicious', 'caution', 'warning'].includes(String(x)) ? 'careful' : ['unsafe', 'dangerous', 'infected', 'malicious'].includes(String(x)) ? 'bad' : 'unknown');
const NAMES: Record<string, string> = { avScan: 'ClamAV', virusTotalScan: 'VirusTotal', protectAiScan: 'Protect AI', jFrogScan: 'JFrog', pickleImportScan: 'Pickle' };
const words = (l: Level): string => ({ good: say('Nothing found'), careful: say('Be careful'), bad: say('Not safe'), unknown: say('Not looked at yet') })[l];
const ICON: Record<Level, string> = { good: 'verified_user', careful: 'warning', bad: 'gpp_bad', unknown: 'hourglass_empty' };

export interface Scan { name: string; level: Level; about: string; link?: string; brings: { name: string; level: Level }[] }
export function readScans(s: any): Scan[] {
  if (!s) return [];
  return Object.entries(s).filter(([k, v]) => k.endsWith('Scan') && v && typeof v === 'object').map(([k, v]: [string, any]) => {
    const brings = (v.pickleImports ?? v.imports ?? []).map((i: any) => ({ name: [i.module, i.name].filter(Boolean).join('.'), level: level(i.safety) }));
    const l = v.virusFound === true ? 'bad' : v.virusFound === false ? 'good' : level(v.highestSafetyLevel ?? v.status ?? v.level);
    return { name: NAMES[k] ?? k.replace(/Scan$/, ''), level: l, about: [...(v.virusNames ?? []), v.message ?? v.reportLabel].filter(Boolean).join(', '), link: /^https:\/\//.test(v.reportLink ?? '') ? v.reportLink : undefined, brings } as Scan;
  });
}
export function scanBadge(s: any): TemplateResult | typeof nothing {
  const l = level(s?.status);
  return !s?.status || l === 'unknown' ? nothing : html`<span class="h-scan ${l}" role="img" aria-label=${words(l)} title=${words(l)}>${icon(ICON[l])}</span>`;
}
export function scanCard(s: any): TemplateResult | typeof nothing {
  if (!s?.status) return nothing;
  const l = level(s.status), list = readScans(s);
  return card(html`<div class="row"><span class="h-scan ${l}">${icon(ICON[l])}</span><h2 class="f1">${words(l)}</h2></div>${list.length ? html`<ul class="h-rows small">${list.map((x) => html`<li><span class="h-scan ${x.level}">${icon(ICON[x.level])}</span><span class="f1"><strong>${x.name}</strong><small class="muted">${words(x.level)}${x.about ? html`, ${x.about}` : nothing}</small>
      ${x.brings.length ? html`<details class="h-more"><summary>${say`Brings in ${x.brings.length} parts of Python`}</summary><ul class="h-rows small">${x.brings.map((b) => html`<li><span class="h-scan ${b.level}">${icon(ICON[b.level])}</span><code>${b.name}</code></li>`)}</ul></details>` : nothing}</span>${x.link ? html`<a class="h-out" href=${x.link} target="_blank" rel="noreferrer">${say('Report')}</a>` : nothing}</li>`)}</ul>` : nothing}
    ${l === 'bad' || l === 'careful' ? html`<p>${say('Opening this file can run programs hidden in it. Use a safetensors or GGUF file instead when there is one.')}</p>` : nothing}`);
}
export const unsafeFiles = (l: any[]): number => l.filter((f) => ['bad', 'careful'].includes(level(f.securityFileStatus?.status))).length;
