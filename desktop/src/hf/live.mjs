// The Hub publishes a description of every request it takes. Reading it at run time means actions
// Hugging Face adds later appear in the app without an update.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const TYPE = { integer: 'int', number: 'number', boolean: 'bool', array: 'list', object: 'json' };

function param(name, schema = {}, where, required) {
  const s = schema.anyOf?.find((x) => x.enum || x.type) ?? schema.oneOf?.[0] ?? schema;
  const p = { name, in: where, required: !!required, type: s.enum && s.type !== 'array' ? 'choice' : TYPE[s.type] ?? 'text', help: schema.description };
  if (p.type === 'choice') p.options = s.enum.map(String);
  if (p.type === 'list' && s.items && s.items.type === 'object') p.type = 'json';
  if (schema.const !== undefined) { p.type = 'choice'; p.options = [String(schema.const)]; }
  return p;
}

/** Turns an OpenAPI description into the same shape as the built-in actions. */
export function fromOpenApi(spec) {
  const out = [];
  for (const [path, methods] of Object.entries(spec?.paths ?? {})) {
    if (!path.startsWith('/')) continue;
    for (const [m, d] of Object.entries(methods)) {
      const method = m.toUpperCase();
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method) || !d || typeof d !== 'object') continue;
      const names = [...path.matchAll(/\{([^}]+)\}/g)].map((x) => x[1]);
      const params = [];
      for (const p of [...(methods.parameters ?? []), ...(d.parameters ?? [])]) if (p?.name && ['path', 'query'].includes(p.in)) params.push(param(p.name, p.schema, p.in, p.required || p.in === 'path'));
      for (const n of names) if (!params.some((p) => p.name === n && p.in === 'path')) params.unshift({ name: n, in: 'path', required: true, type: 'text' });
      const content = d.requestBody?.content ?? {};
      const body = content['application/json']?.schema;
      const shape = body?.properties ? body : body?.allOf?.find((x) => x.properties) ?? null;
      if (shape) for (const [n, s] of Object.entries(shape.properties)) { if (!params.some((p) => p.name === n)) params.push(param(n, s, 'body', shape.required?.includes(n))); }
      const upload = Object.keys(content).length > 0 && !body;
      if (upload) continue; // files are sent from a repository's own page
      out.push({ id: `live:${method} ${path}`, group: 'live', method, path, title: d.summary || `${method} ${path}`, titleYue: d.summary || `${method} ${path}`, note: d.description?.slice(0, 600), params, risk: method === 'GET' ? 'read' : method === 'DELETE' ? 'delete' : 'change', auth: method !== 'GET', host: 'hub', as: 'json', paged: false, tag: d.tags?.[0] });
    }
  }
  return out;
}

export function createLive({ client, config, file }) {
  let ops = null, at = 0;
  const keep = async (spec) => { ops = fromOpenApi(spec); };
  return {
    async list(again = false) {
      if (!again && !ops) { try { const s = JSON.parse(await readFile(file, 'utf8')); if (s.hub === config.hosts().hub) { await keep(s.spec); at = s.at; } } catch { /* not read yet */ } }
      if (again || !ops) {
        const r = await client.request({ url: `${config.hosts().hub.replace(/\/+$/, '')}/.well-known/openapi.json`, method: 'GET', as: 'json' });
        if (!r.ok) return ops ? { ok: true, ops, at, stale: r.error } : r;
        await keep(r.data);
        at = Date.now();
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, JSON.stringify({ hub: config.hosts().hub, at, spec: r.data }));
      }
      return { ok: true, ops, at };
    },
    /** Only an action from the list the Hub itself published can be sent. */
    call: async (id, values) => {
      const op = ops?.find((o) => o.id === id);
      return op ? client.call(op, values ?? {}) : { ok: false, status: 0, ms: 0, error: 'Load the list from Hugging Face first.' };
    },
    find: (id) => ops?.find((o) => o.id === id),
  };
}
