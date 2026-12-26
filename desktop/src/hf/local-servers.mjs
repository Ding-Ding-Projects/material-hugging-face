// Chat servers on this computer that speak the common chat protocol: Ollama, llama.cpp, LM Studio,
// vLLM, TGI and others. They are found by asking the ports those programs use by default.
const KNOWN = [
  { name: 'Ollama', url: 'http://127.0.0.1:11434' }, { name: 'llama.cpp', url: 'http://127.0.0.1:8080' }, { name: 'LM Studio', url: 'http://127.0.0.1:1234' },
  { name: 'vLLM', url: 'http://127.0.0.1:8000' }, { name: 'TGI', url: 'http://127.0.0.1:3000' }, { name: 'Jan', url: 'http://127.0.0.1:1337' },
];
export async function models(url, { fetch: send = fetch, token } = {}) {
  const stop = AbortSignal.timeout(2500);
  const res = await send(`${url.replace(/\/+$/, '').replace(/\/v1$/, '')}/v1/models`, { signal: stop, headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`It answered with status ${res.status}.`);
  const data = await res.json();
  if (!Array.isArray(data?.data)) throw new Error('It is not a chat server.');
  return data.data.map((m) => String(m.id)).slice(0, 500);
}
export async function findServers(o = {}) {
  const found = await Promise.all((o.known ?? KNOWN).map(async (k) => { try { return { ...k, models: await models(k.url, o) }; } catch { return null; } }));
  return found.filter(Boolean);
}
