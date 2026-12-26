// The request of a chat as code that runs elsewhere. The token is read from the environment and never written.
const BASE = 'https://router.huggingface.co/v1';
export type As = 'json' | 'python' | 'js' | 'curl';
const python = (x: unknown, pad = ''): string => {
  if (x === null || x === undefined) return 'None';
  if (x === true) return 'True'; if (x === false) return 'False';
  if (Array.isArray(x)) return x.length ? `[\n${x.map((y) => `${pad}    ${python(y, `${pad}    `)},`).join('\n')}\n${pad}]` : '[]';
  if (typeof x === 'object') { const e = Object.entries(x); return e.length ? `{\n${e.map(([k, v]) => `${pad}    ${JSON.stringify(k)}: ${python(v, `${pad}    `)},`).join('\n')}\n${pad}}` : '{}'; }
  return JSON.stringify(x);
};
export function requestCode(r: { server?: string; model: string; messages: unknown[]; params: Record<string, unknown> }, as: As): string {
  const base = r.server ? `${r.server.replace(/\/+$/, '')}${/\/v1$/.test(r.server.replace(/\/+$/, '')) ? '' : '/v1'}` : BASE, body = { model: r.model, messages: r.messages, ...r.params }, own = !!r.server;
  if (as === 'python') {
    const known = new Set(['model', 'messages', 'temperature', 'top_p', 'max_tokens', 'frequency_penalty', 'presence_penalty', 'seed', 'stop', 'reasoning_effort', 'response_format', 'tools', 'tool_choice', 'logprobs', 'top_logprobs']);
    const args = Object.entries(body).filter(([k]) => known.has(k)), extra = Object.fromEntries(Object.entries(body).filter(([k]) => !known.has(k)));
    return `import os\nfrom openai import OpenAI\n\nclient = OpenAI(base_url=${JSON.stringify(base)}, api_key=${own ? '"none"' : 'os.environ["HF_TOKEN"]'})\nstream = client.chat.completions.create(\n${args.map(([k, v]) => `    ${k}=${python(v, '    ')},`).join('\n')}\n${Object.keys(extra).length ? `    extra_body=${python(extra, '    ')},\n` : ''}    stream=True,\n)\nfor part in stream:\n    if part.choices:\n        print(part.choices[0].delta.content or "", end="")`;
  }
  if (as === 'js') return `import OpenAI from 'openai';\n\nconst client = new OpenAI({ baseURL: ${JSON.stringify(base)}, apiKey: ${own ? "'none'" : 'process.env.HF_TOKEN'} });\nconst stream = await client.chat.completions.create(${JSON.stringify({ ...body, stream: true }, null, 2)});\nfor await (const part of stream) process.stdout.write(part.choices[0]?.delta?.content ?? '');`;
  if (as === 'curl') return `curl ${base}/chat/completions \\\n${own ? '' : '  -H "Authorization: Bearer $HF_TOKEN" \\\n'}  -H 'Content-Type: application/json' \\\n  -d '${JSON.stringify(body, null, 2).replace(/'/g, `'\\''`)}'`;
  return JSON.stringify(body, null, 2);
}
