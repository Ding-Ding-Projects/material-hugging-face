// Which models this computer can run, from their number of parameters and what the computer has. An
// estimate, with its reason: what the model needs, and where it would run.
import { BITS } from './variants.mjs';

export const sizeAt = (total, quant) => (total * (BITS[quant.split('_')[0]] ?? 4.8)) / 8;
/** A file needs a little more than its own size, and room for the text it keeps in mind. */
export const need = (size) => size * 1.16 + 3e8;
/** Of a model made of experts only a part works at a time: 35B-A3B reads three thousand million for each word. */
export const active = (name, total) => { const m = /-A(\d+(?:\.\d+)?)B(?=$|[-_.])/i.exec(name); return m ? Math.min(total, Number(m[1]) * 1e9) : total; };

/** { group: 'well' | 'push' | 'no', quant, size, need, where, why } */
export function judge(model, pc) {
  const { total, id } = model, own = (pc.cards ?? []).filter((c) => !c.shared), card = own.reduce((m, c) => Math.max(m, c.memory), 0), shared = (pc.cards ?? []).some((c) => c.shared);
  const all = pc.memory + card, most = all * 0.8, works = active(id, total), disk = pc.disk === undefined ? Infinity : pc.disk;
  const at = (quant) => { const size = sizeAt(total, quant); return { quant, size, need: need(size) }; };
  const first = at(sizeAt(total, 'Q8_0') < 2.2e9 ? 'Q8_0' : 'Q4_K_M');
  if (first.size > disk) { const s = at('Q2_K'); return { group: 'no', ...(s.size > disk ? first : s), where: 'none', why: 'disk' }; }
  if (card && first.need <= card * 0.95) return { group: 'well', ...first, where: 'card', why: 'card' };
  if (shared && first.need <= pc.memory * 0.6) return { group: 'well', ...first, where: 'card', why: 'shared' };
  if (first.need <= pc.memory * 0.5 && sizeAt(works, 'Q4_K_M') <= 3e9) return { group: 'well', ...first, where: 'processor', why: works < total ? 'experts' : 'small' };
  if (first.need <= most) return { group: 'push', ...first, where: card ? 'both' : 'processor', why: card ? 'spills' : 'slow' };
  for (const q of ['Q3_K_M', 'Q2_K']) { const s = at(q); if (s.need <= most) return { group: 'push', ...s, where: card ? 'both' : 'processor', why: 'squeezed' }; }
  return { group: 'no', ...first, where: 'none', why: 'memory' };
}

/** One name for the same model packed by different people. */
export const familyOf = (id) => id.split('/').pop().toLowerCase().replace(/[-_.](i1[-_.])?gguf.*$/, '').replace(/^(qwen|google|meta-llama|mistralai|microsoft|nvidia|deepseek-ai|openai|ibm-granite|zai-org|moonshotai|liquidai|huggingfacetb|allenai|nousresearch|coherelabs|tencent|baidu)_/, '').replace(/^meta-(?=llama)/, '').replace(/([-_.](ud|qat|q4_0|imatrix|q[2-8](_k)?(_[ms])?))+$/g, '');
/** From what Hugging Face lists to what a person chooses from: chat models, each once, the most used packing of it. */
export function gather(list) {
  const seen = new Map();
  for (const m of list) {
    const total = Number(m.gguf?.total); if (!(total > 5e7) || m.gated || !(m.gguf.chat_template || m.pipeline_tag === 'text-generation')) continue;
    if (/embed|rerank|bge-|clip|whisper|diffusion|flux|wan2|mmproj|draft|mtp|tts/i.test(m.id) || /clip|t5|bert|whisper|flux|sd/i.test(m.gguf.architecture ?? '')) continue;
    const key = familyOf(m.id), was = seen.get(key);
    if (!was || (m.downloads ?? 0) > was.downloads) seen.set(key, { id: m.id, name: m.id.split('/').pop().replace(/[-_.](i1[-_.])?gguf$/i, ''), total, downloads: m.downloads ?? 0, likes: m.likes ?? 0, context: m.gguf.context_length, sees: m.pipeline_tag === 'image-text-to-text' || (m.tags ?? []).includes('image-text-to-text'), code: /cod(e|er|ing)|devstral/i.test(m.id), thinks: /think|reason|<think>/i.test(`${m.id} ${m.gguf.chat_template ?? ''}`), at: m.lastModified });
  }
  return [...seen.values()];
}
export function sorted(models, pc) {
  const l = models.map((m) => ({ ...m, ...judge(m, pc) })).sort((a, b) => b.downloads - a.downloads);
  return { well: l.filter((m) => m.group === 'well'), push: l.filter((m) => m.group === 'push'), no: l.filter((m) => m.group === 'no') };
}
