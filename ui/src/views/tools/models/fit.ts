// Whether a model is likely to run here, from its size and this computer's memory. An estimate, and it
// says what it rests on. A model whose size is not known gets no guess.
import { TemplateResult } from 'lit';
import { html } from '../../../words';
import { tp } from '../../../i18n';
import { bytes } from '../../../hub/format';

export interface Computer { memory: number; free: number; threads: number; disk?: number; cards?: { name: string; memory: number; free?: number; driver?: string; shared?: boolean }[] }
export type Verdict = 'well' | 'limits' | 'unlikely' | 'unknown';
/** What a model needs beside its own size: room to work in, and the text it keeps in mind (more for a large one). */
export const needs = (size: number, context = 4096): number => size * 1.1 + 3e8 + (context / 4096) * size * 0.06;

export function verdict(size: number, c: Computer | undefined, o: { here?: boolean; context?: number } = {}): { is: Verdict; why: string } {
  if (!size) return { is: 'unknown', why: tp('Its size is not published.', '佢冇公開大細。') };
  if (!c?.memory) return { is: 'unknown', why: tp('This computer’s memory is not known yet.', '未知呢部電腦有幾多記憶體。') };
  const need = needs(size, o.context), n = bytes(need), shared = !!c.cards?.some((x) => x.shared), card = Math.max(0, ...(c.cards ?? []).map((x) => x.memory));
  if (!o.here && c.disk !== undefined && size > c.disk) return { is: 'unlikely', why: tp(`It is ${bytes(size)} and the disk has ${bytes(c.disk)} free.`, `佢有 ${bytes(size)}，磁碟淨係得返 ${bytes(c.disk)}。`) };
  if (card && need <= card) return { is: 'well', why: tp(`It needs about ${n} and the graphics card has ${bytes(card)}.`, `佢大約要 ${n}，顯示卡有 ${bytes(card)}。`) };
  const all = shared ? c.memory : c.memory + card, room = all * 0.8;
  if (need > room) return { is: 'unlikely', why: tp(`It needs about ${n}, more than this computer can spare (${bytes(room)} of ${bytes(all)}).`, `佢大約要 ${n}，多過呢部電腦騰得出嘅（${bytes(all)} 入面嘅 ${bytes(room)}）。`) };
  if (size <= 3e9 && need <= c.memory / 2) return { is: 'well', why: tp(`It is small: about ${n} of ${bytes(c.memory)} memory, on the processor.`, `佢好細：用處理器行，大約用 ${bytes(c.memory)} 記憶體入面嘅 ${n}。`) };
  return { is: 'limits', why: card ? tp(`It needs about ${n}, more than the graphics card’s ${bytes(card)}, so part of it runs slowly on the processor.`, `佢大約要 ${n}，多過顯示卡嘅 ${bytes(card)}，所以有部分會喺處理器慢慢行。`) : tp(`It fits in memory (about ${n}), but runs on the processor, which is slow at this size.`, `記憶體夠放（大約 ${n}），但係用處理器行，咁大會慢。`) };
}
const LOOKS: Record<Verdict, [string, string, string]> = { well: ['ok', 'Runs well', '行得順'], limits: ['warn', 'Runs with limits', '行得，但有限制'], unlikely: ['bad', 'Unlikely to run', '多數行唔到'], unknown: ['', 'Unknown', '未知'] };
export function fitPill(size: number, c: Computer | undefined, o: { here?: boolean } = {}): TemplateResult {
  const v = verdict(size, c, o), [cls, en, yue] = LOOKS[v.is];
  return html`<span class="status-pill ${cls}" title=${v.why} data-why=${v.why}>${tp(en, yue)}</span>`;
}
/** What the estimates rest on, in one line. */
export function computerLine(c: Computer | undefined): string {
  if (!c?.memory) return '';
  const cards = (c.cards ?? []).map((x) => (x.shared ? '' : `${x.name} ${bytes(x.memory)}`)).filter(Boolean).join(', '), mac = c.cards?.some((x) => x.shared);
  return tp(`Judged by ${bytes(c.memory)} of memory${mac ? ', shared with graphics' : cards ? ` and ${cards}` : ', no graphics card found'}${c.disk ? `, ${bytes(c.disk)} free on the disk` : ''}. An estimate, not a promise.`, `按 ${bytes(c.memory)} 記憶體${mac ? '（同顯示共用）' : cards ? `同 ${cards}` : '（搵唔到顯示卡）'}${c.disk ? `、磁碟淨返 ${bytes(c.disk)}` : ''} 估計，唔係保證。`);
}
