// Searching models the way people write: a pasted address, a name with spaces, a family and a size, a
// misspelt name, or a few plain words. Hugging Face matches the letters of names only, so the words are
// understood here first and its answers are put in order. Nothing in this file touches the page.
export interface Wish { words: string; exact?: string; author?: string; task?: string; gguf?: boolean; max?: number; min?: number; library?: string; read: string[] }
type Get = <T = any>(op: string, values?: Record<string, unknown>) => Promise<T>;

/** The repository an address, a command or a plain owner/name means. */
export function repoIn(text: string): string | undefined {
  const t = text.trim().replace(/^(ollama (run|pull)|hf download|huggingface-cli download|git clone)\s+/i, '');
  const web = /^(?:https?:\/\/)?(?:www\.)?(?:huggingface\.co|hf\.co)\/(?:models\/)?([\w.-]+\/[\w.-]+?)(?:[/:?#].*|\.git)?$/i.exec(t);
  if (web && !/^(datasets|spaces|papers|docs|collections|blog|settings|organizations)\//i.test(web[1])) return web[1];
  return /^[\w.-]+\/[\w.-]+$/.test(t) && !/^(www\.)?(huggingface\.co|hf\.co)\//i.test(t) ? t : undefined;
}
/** The one name in an address such as huggingface.co/gpt2: a person, or one of the oldest models, which have no owner. */
export const nameIn = (text: string): string | undefined => { const n = /^\s*(?:https?:\/\/)?(?:www\.)?(?:huggingface\.co|hf\.co)\/([\w.-]+)\/?(?:[?#].*)?$/i.exec(text)?.[1]; return n && !/^(models|datasets|spaces|papers|docs|collections|blog|settings|organizations|pricing|join|login|chat|tasks|learn|posts)$/i.test(n) ? n : undefined; };
const FAMILIES = ['qwen', 'llama', 'mistral', 'mixtral', 'gemma', 'deepseek', 'phi', 'whisper', 'falcon', 'granite', 'smollm', 'stable-diffusion', 'flux', 'bert', 'roberta', 'command', 'nemotron', 'hermes', 'internlm', 'internvl', 'olmo', 'bloom', 'starcoder', 'codellama', 'tinyllama', 'vicuna', 'yi', 'glm', 'kimi', 'minimax', 'gpt-oss', 'llava', 'clip', 'kokoro', 'bge', 'dolphin', 'ministral', 'devstral', 'codestral'];
/** How many letters differ, with two letters changed over counted once. */
export function apart(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); }
  return d[a.length][b.length];
}
/** The family a misspelt word most likely means. */
export function spelt(word: string): string | undefined {
  const m = /^([a-z-]{4,})([\d.]*)$/i.exec(word); if (!m) return undefined;
  const w = m[1].toLowerCase(); if (FAMILIES.some((f) => f === w || (w.length > 4 && f.startsWith(w)))) return undefined;
  const near = FAMILIES.filter((f) => f.length > 3).map((f) => [apart(w, f), f] as const).filter(([d, f]) => d <= (f.length > 6 ? 2 : 1)).sort((a, b) => a[0] - b[0]);
  return near.length && near[0][0] !== near[1]?.[0] ? near[0][1] + m[2] : undefined;
}
// Words that say what a model is for. Each stands for a filter Hugging Face knows.
const TASKS: [RegExp, string][] = [[/^(chat|chatbot|assistant|talk|conversation|llm|text-generation)$/, 'text-generation'], [/^(vision|multimodal|vlm|image-text-to-text)$/, 'image-text-to-text'], [/^(draw|drawing|art|text-to-image|image-generation)$/, 'text-to-image'], [/^(transcribe|transcription|dictation|asr|speech-to-text)$/, 'automatic-speech-recognition'], [/^(tts|text-to-speech|voice|voices)$/, 'text-to-speech'], [/^(translate|translation|translator)$/, 'translation'], [/^(summarize|summary|summarization|summaries)$/, 'summarization'], [/^(embedding|embeddings)$/, 'feature-extraction'], [/^(video|text-to-video)$/, 'text-to-video']];
const NOISE = /^(a|an|the|for|to|of|in|on|that|which|with|and|my|me|i|want|need|find|show|get|best|good|great|top|new|newest|latest|popular|model|models|ai|open|source|free|please|can|run|runs|local|locally|computer|pc|laptop|download)$/;
/** What the words ask for. `plain` leaves them as written, as the first try does. */
export function understand(text: string, plain = false): Wish {
  const exact = repoIn(text), read: string[] = [];
  if (exact) return { words: exact, exact, read }; const lone = nameIn(text); if (lone) return { words: lone, read };
  const w: Wish = { words: '', read }, keep: string[] = [], owner = /^([\w.-]+)\/$/.exec(text.trim()); if (owner) return { words: '', author: owner[1], read };
  for (const raw of (plain ? text : text.replace(/\b(text|speech|image|video)[ -](to|2)[ -](speech|text|image|video)\b/gi, '$1-to-$3').replace(/\b(image|picture) (generation|generator|maker)\b/gi, 'image-generation').replace(/\bspeech recognition\b/gi, 'asr')).trim().replace(/[,;"“”]+/g, ' ').split(/\s+/)) {
    const x = raw.toLowerCase(); if (!x) continue; if (plain) { keep.push(raw); continue; }
    const size = /^(under|below|max|<|<=)?(\d+(?:\.\d+)?)b$/.exec(x), task = TASKS.find(([re]) => re.test(x));
    if (x === 'gguf') { w.gguf = true; continue; } if (/^(small|tiny|little|mini|light|lightweight|fast|quick)$/.test(x)) { w.max = 4e9; read.push('small'); continue; }
    if (/^(big|large|huge)$/.test(x)) { w.min = 3e10; read.push('large'); continue; } if (size?.[1]) { w.max = Number(size[2]) * 1e9; continue; }
    if (task) { w.task = task[1]; continue; } if (NOISE.test(x)) continue;
    // A misspelt family with its version behind it, as in Qwne3.5-9B.
    const cut = /^([a-z]+[\d.]*)(-.+)$/.exec(x), head = cut && spelt(cut[1]), better = head ? head + cut![2] : spelt(x); if (better) read.push(better); keep.push(better ?? raw);
  }
  return { ...w, words: keep.join(' ') };
}
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const parts = (s: string) => s.toLowerCase().split(/[^a-z0-9.]+|(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z]{2,})/).filter(Boolean);
/** How well a name answers the words: the name itself first, then its versions, then the rest by how many use it. */
export function score(id: string, words: string, downloads = 0, trending = 0): number {
  const name = id.split('/').pop()!, q = flat(words.split('/').pop()!), n = flat(name), want = parts(words), have = new Set(parts(id));
  const hit = want.length ? want.filter((x) => have.has(x)).length / want.length : 1, extra = Math.max(0, n.length - q.length);
  return (flat(id) === flat(words) || n === q ? 60 : n.startsWith(q) ? 14 : n.includes(q) ? 8 : 0) + hit * 24 - Math.min(12, extra * 0.35) + Math.log10(1 + downloads) * 3.2 + Math.min(6, trending / 40) - (/uncensored|abliterated|heretic|roleplay|nsfw/i.test(id) && !/uncensored|abliterated|heretic|roleplay|nsfw/i.test(words) ? 14 : 0) - (downloads < 50 ? 8 : 0);
}
export const FIELDS = ['downloads', 'likes', 'trendingScore', 'pipeline_tag', 'lastModified', 'gated', 'private', 'tags', 'library_name', 'safetensors', 'gguf', 'author', 'createdAt'];
export interface FindOptions { gguf?: boolean; limit?: number; values?: Record<string, unknown> }
export interface FoundModels { items: any[]; read: string[]; understood?: Wish }
/** The best matches first. Asked by popularity and by what is talked about, since neither alone finds both. */
export async function findModels(text: string, o: FindOptions, get: Get): Promise<FoundModels> {
  const limit = o.limit ?? 36, base = (w: Wish) => { const own = (o.values?.filter as string[] | undefined) ?? [], f = [...own, ...(o.gguf || w.gguf ? ['gguf'] : [])]; const range = [w.min && `min:${w.min / 1e9}B`, w.max && `max:${w.max / 1e9}B`].filter(Boolean).join(','); return { ...o.values, search: w.words || undefined, author: w.author ?? o.values?.author, pipeline_tag: o.values?.pipeline_tag || w.task, num_parameters: o.values?.num_parameters ?? (range || undefined), filter: f.length ? [...new Set(f)] : undefined, expand: FIELDS, limit: Math.max(limit, 40) }; };
  const both = async (w: Wish) => { const l = await Promise.all(['downloads', 'trendingScore'].map((sort) => get<any[]>('models.list', { ...base(w), sort }))); const all = new Map<string, any>(); for (const x of l.flat()) all.set(x.id, x); return [...all.values()]; };
  const order = (l: any[], words: string) => l.map((x) => [score(x.id, words, x.downloads, x.trendingScore), x] as const).sort((a, b) => b[0] - a[0]).map(([, x]) => x).slice(0, limit);
  const as = understand(text, true), mine = understand(text), first = await both(as);
  // Good when several models that people use carry these very words. Otherwise the words are read again, and the names found so far follow.
  const want = parts(as.words), good = first.filter((x) => { const have = new Set(parts(x.id)); return (x.downloads ?? 0) >= 100 && want.every((w) => have.has(w)); }).length;
  // Words that only say what a model is for are not a name, however many are called that.
  const purpose = !!mine.task && !mine.words;
  if (as.exact || as.author || (good >= 3 && !purpose)) return { items: order(first, as.words), read: [] };
  const other = mine.words !== as.words || mine.task || mine.gguf || mine.max || mine.min ? await both(mine) : [];
  if (!other.length) return { items: order(first, as.words), read: [] };
  const seen = new Set(other.map((x) => x.id));
  return { items: [...order(other, mine.words), ...order(first.filter((x) => !seen.has(x.id)), as.words)].slice(0, limit), read: mine.read, understood: mine };
}
