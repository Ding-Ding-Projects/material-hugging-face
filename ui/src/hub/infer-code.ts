// The same request as code, for Python and JavaScript, with what the form holds right now.
export interface Asked { task: string; model: string; provider: string; values: Record<string, unknown>; file?: string }
const NUMBERS = new Set(['width', 'height', 'num_inference_steps', 'guidance_scale', 'seed', 'num_frames', 'max_new_tokens', 'temperature', 'top_p']);
const list = (x: unknown): string[] => String(x ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
const given = (v: Record<string, unknown>, ...skip: string[]): [string, unknown][] => Object.entries(v).filter(([k, x]) => !skip.includes(k) && x !== undefined && x !== '' && x !== null).map(([k, x]) => [k, NUMBERS.has(k) ? Number(x) : x]);
const py = (x: unknown): string => (x === true ? 'True' : x === false ? 'False' : Array.isArray(x) ? `[${x.map(py).join(', ')}]` : JSON.stringify(x));
const table = (x: unknown): unknown => { try { return JSON.parse(String(x)); } catch { return { City: ['Paris'], People: ['2 million'] }; } };

export function python({ task, model, provider, values: v, file }: Asked): string {
  const f = JSON.stringify(file || (task.includes('audio') || task.includes('speech-rec') ? 'sound.wav' : 'picture.png'));
  const more = (...skip: string[]) => given(v, ...skip).map(([k, x]) => `${k}=${py(x)}`), text = py(v.text || v.prompt || 'Hello');
  const args: string[] = task === 'text-to-image' || task === 'text-to-video' || task === 'text-generation' ? [text, ...more('prompt')]
    : task === 'image-to-image' || task === 'image-to-video' ? [f, ...more('image')]
      : /^zero-shot-image/.test(task) ? [f, `candidate_labels=${py(list(v.labels))}`]
        : /question-answering$/.test(task) && /visual|document/.test(task) ? [f, `question=${py(v.question ?? '')}`]
          : task === 'question-answering' ? [`question=${py(v.question ?? '')}`, `context=${py(v.context ?? '')}`]
            : task === 'table-question-answering' ? [py(table(v.table)), `query=${py(v.question ?? '')}`]
              : task === 'zero-shot-classification' ? [text, `candidate_labels=${py(list(v.labels))}`, ...(v.multi_label ? ['multi_label=True'] : [])]
                : task === 'sentence-similarity' ? [text, `other_sentences=${py(list(v.sentences))}`]
                  : /^(audio|automatic|image|object)/.test(task) ? [f] : [text, ...more('text')];
  const call = `client.${task.replace(/-/g, '_')}(\n${[...args, `model=${py(model)}`].map((a) => `    ${a},`).join('\n')}\n)`;
  const end = task.endsWith('to-image') ? 'out.save("made.png")' : /to-video|to-speech/.test(task) ? `open("made.${task.endsWith('video') ? 'mp4' : 'wav'}", "wb").write(out)` : 'print(out)';
  return `import os\nfrom huggingface_hub import InferenceClient\n\nclient = InferenceClient(provider=${py(provider)}, api_key=os.environ["HF_TOKEN"])\nout = ${call}\n${end}`;
}
export function javascript({ task, model, provider, values: v, file }: Asked): string {
  const f = `await openAsBlob(${JSON.stringify(file || (task.includes('audio') || task.includes('speech-rec') ? 'sound.wav' : 'picture.png'))})`, j = (x: unknown) => JSON.stringify(x);
  const fn = task.replace(/-(\w)/g, (_m, c) => c.toUpperCase()), par = (...skip: string[]) => { const l = given(v, ...skip); return l.length ? `{ ${l.map(([k, x]) => `${k}: ${j(x)}`).join(', ')} }` : ''; };
  let inputs = j(v.text || v.prompt || 'Hello'), parameters = par('text', 'prompt', 'labels', 'question', 'context', 'table', 'sentences');
  if (/^(audio|automatic|image|object)/.test(task)) { inputs = f; if (/^image-to-(image|video)$/.test(task)) parameters = par('image'); }
  else if (task === 'zero-shot-image-classification') { inputs = `{ image: ${f} }`; parameters = `{ candidate_labels: ${j(list(v.labels))} }`; }
  else if (/^(visual|document)/.test(task)) inputs = `{ image: ${f}, question: ${j(v.question ?? '')} }`;
  else if (task === 'question-answering') inputs = `{ question: ${j(v.question ?? '')}, context: ${j(v.context ?? '')} }`;
  else if (task === 'table-question-answering') inputs = `{ query: ${j(v.question ?? '')}, table: ${j(table(v.table))} }`;
  else if (task === 'zero-shot-classification') parameters = `{ candidate_labels: ${j(list(v.labels))}${v.multi_label ? ', multi_label: true' : ''} }`;
  else if (task === 'sentence-similarity') inputs = `{ source_sentence: ${j(v.text || 'Hello')}, sentences: ${j(list(v.sentences))} }`;
  return `import { InferenceClient } from '@huggingface/inference';\n${inputs.includes('openAsBlob') ? "import { openAsBlob } from 'node:fs';\n" : ''}\nconst client = new InferenceClient(process.env.HF_TOKEN);\nconst out = await client.${fn}({\n  provider: ${j(provider)},\n  model: ${j(model)},\n  inputs: ${inputs},\n${parameters ? `  parameters: ${parameters},\n` : ''}});\nconsole.log(out);`;
}
