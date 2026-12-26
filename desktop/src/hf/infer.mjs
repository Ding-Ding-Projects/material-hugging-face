// Every kind of model that is not chat: pictures, sound, video, text tools and vision. The request
// is made by Hugging Face's own library, so each provider gets it in the shape it expects.
import { failure, explain } from './client.mjs';
import { HOSTS } from './config.mjs';

/** needs: what a person gives. gives: what comes back, so the page knows how to show it. */
export const TASKS = [
  ['text-to-image', 'image', ['prompt', 'negative_prompt', 'width', 'height', 'num_inference_steps', 'guidance_scale', 'seed']],
  ['image-to-image', 'image', ['image', 'prompt', 'negative_prompt', 'num_inference_steps', 'guidance_scale']],
  ['text-to-video', 'video', ['prompt', 'num_frames', 'num_inference_steps', 'guidance_scale', 'seed']],
  ['image-to-video', 'video', ['image', 'prompt', 'num_frames', 'num_inference_steps', 'guidance_scale', 'seed']],
  ['text-to-speech', 'audio', ['text']],
  ['automatic-speech-recognition', 'text', ['audio']],
  ['audio-classification', 'labels', ['audio']],
  ['audio-to-audio', 'json', ['audio']],
  ['image-classification', 'labels', ['image']],
  ['zero-shot-image-classification', 'labels', ['image', 'labels']],
  ['object-detection', 'boxes', ['image']],
  ['image-segmentation', 'masks', ['image']],
  ['image-to-text', 'text', ['image']],
  ['visual-question-answering', 'labels', ['image', 'question']],
  ['document-question-answering', 'json', ['image', 'question']],
  ['text-classification', 'labels', ['text']],
  ['zero-shot-classification', 'labels', ['text', 'labels', 'multi_label']],
  ['token-classification', 'entities', ['text']],
  ['question-answering', 'json', ['question', 'context']],
  ['table-question-answering', 'json', ['question', 'table']],
  ['summarization', 'text', ['text']],
  ['translation', 'text', ['text', 'src_lang', 'tgt_lang']],
  ['fill-mask', 'labels', ['text']],
  ['text-generation', 'text', ['prompt', 'max_new_tokens', 'temperature', 'top_p']],
  ['feature-extraction', 'vector', ['text']],
  ['sentence-similarity', 'labels', ['text', 'sentences']],
].map(([id, gives, needs]) => ({ id, gives, needs }));

const NUMBERS = new Set(['width', 'height', 'num_inference_steps', 'guidance_scale', 'seed', 'num_frames', 'max_new_tokens', 'temperature', 'top_p']);
const lines = (s) => String(s ?? '').split('\n').map((x) => x.trim()).filter(Boolean);

/** Turns the form into the arguments and the name of the library's own function. */
export function toCall({ task, model, provider = 'auto', values = {} }) {
  const t = TASKS.find((x) => x.id === task);
  if (!t) throw new Error('That kind of model is not known.');
  if (!model) throw new Error('Choose a model first.');
  const v = {};
  for (const k of t.needs) {
    const x = values[k];
    if (x === undefined || x === null || x === '') continue;
    v[k] = NUMBERS.has(k) ? Number(x) : x;
    if (NUMBERS.has(k) && !Number.isFinite(v[k])) throw new Error(`${k} must be a number.`);
  }
  const need = (k, what) => { if (v[k] === undefined) throw new Error(`Give it ${what} first.`); return v[k]; };
  const file = (k) => { const f = need(k, k === 'audio' ? 'a sound file' : 'a picture'); return new Blob([f.data], { type: f.type }); };
  const { prompt, text, image: _i, audio: _a, labels: _l, question: _q, context: _c, table: _t, sentences: _s, ...parameters } = v;
  const args = { model, provider };
  const p = Object.keys(parameters).length ? { parameters } : {};
  const fn = task.replace(/-(\w)/g, (_m, c) => c.toUpperCase());
  switch (task) {
    case 'text-to-image': case 'text-to-video': return [fn, { ...args, inputs: need('prompt', 'a description'), ...p }];
    case 'text-generation': return [fn, { ...args, inputs: need('prompt', 'some text'), ...p }];
    case 'image-to-image': case 'image-to-video': return [fn, { ...args, inputs: file('image'), parameters: { ...parameters, ...(prompt ? { prompt } : {}) } }];
    case 'automatic-speech-recognition': case 'audio-classification': case 'audio-to-audio': return [fn, { ...args, inputs: file('audio') }];
    case 'image-classification': case 'object-detection': case 'image-segmentation': case 'image-to-text': return [fn, { ...args, inputs: file('image') }];
    case 'zero-shot-image-classification': return [fn, { ...args, inputs: { image: file('image') }, parameters: { candidate_labels: lines(need('labels', 'some labels')) } }];
    case 'zero-shot-classification': return [fn, { ...args, inputs: need('text', 'some text'), parameters: { ...parameters, candidate_labels: lines(need('labels', 'some labels')) } }];
    case 'visual-question-answering': case 'document-question-answering': return [fn, { ...args, inputs: { image: file('image'), question: need('question', 'a question') } }];
    case 'question-answering': return [fn, { ...args, inputs: { question: need('question', 'a question'), context: need('context', 'the text to look in') } }];
    case 'table-question-answering': return [fn, { ...args, inputs: { query: need('question', 'a question'), table: typeof v.table === 'string' ? JSON.parse(v.table) : need('table', 'a table') } }];
    case 'sentence-similarity': return [fn, { ...args, inputs: { source_sentence: need('text', 'a sentence'), sentences: lines(need('sentences', 'sentences to compare')) } }];
    default: return [fn, { ...args, inputs: text ?? need('text', 'some text'), ...p }];
  }
}

async function plain(value) {
  if (value instanceof Blob) return { file: Buffer.from(await value.arrayBuffer()), type: value.type || 'application/octet-stream' };
  if (Array.isArray(value)) return Promise.all(value.map(plain));
  if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, x]) => [k, await plain(x)])));
  return value;
}

export function createInfer({ token, config, fetch: send, load = () => import('../vendor/inference.mjs') }) {
  const running = new Map();
  // The library knows only the usual addresses. Where the person named another one, requests go there.
  const there = (url, init) => { const h = config.hosts?.() ?? HOSTS, u = String(url), k = ['router', 'hub'].find((x) => h[x] !== HOSTS[x] && (u === HOSTS[x] || u.startsWith(`${HOSTS[x]}/`))); return send(k ? h[k] + u.slice(HOSTS[k].length) : url, init); };
  return {
    tasks: TASKS,
    async run(request) {
      const started = Date.now();
      let call;
      try { call = toCall(request); } catch (e) { return { ok: false, error: e.message }; }
      const t = token();
      if (!t) return { ok: false, needs: 'token', error: 'This needs an account. Add your token on the Account page.' };
      if (config.offline()) return { ok: false, error: 'Offline mode is on. Turn it off in Configuration.', needs: 'offline' };
      const stop = new AbortController();
      if (request.key) running.set(request.key, stop);
      try {
        const { InferenceClient } = await load();
        const client = new InferenceClient(t, { fetch: there, ...(config.billTo() ? { billTo: config.billTo() } : {}), ...(request.server ? { endpointUrl: request.server } : {}) });
        const out = await client[call[0]](call[1], { signal: stop.signal, ...(call[0] === 'textToImage' ? { outputType: 'blob' } : {}) });
        return { ok: true, value: await plain(out), ms: Date.now() - started };
      } catch (e) {
        if (stop.signal.aborted) return { ok: false, error: 'Stopped.', stopped: true };
        const status = e?.httpResponse?.status ?? e?.response?.status;
        const said = e?.httpResponse?.body?.error ?? e?.message;
        return { ok: false, status, ms: Date.now() - started, ...(status ? explain(status, undefined, typeof said === 'string' ? said : said?.message ?? JSON.stringify(said)) : failure(e)) };
      } finally { running.delete(request.key); }
    },
    stop: (key) => { running.get(key)?.abort(); return { ok: true }; },
  };
}
