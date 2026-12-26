// Writes docs/postman from the app's own list of actions, so the two never differ.
import { writeFileSync } from 'node:fs';
import { GROUPS, OPS } from '../desktop/src/hf/ops.mjs';
import { HOSTS } from '../desktop/src/hf/config.mjs';

const BASE = { ...HOSTS, hub: '{{base}}' };
const item = (o) => {
  const value = (p) => (p.value !== undefined && p.value !== '' ? p.value : `{{${p.name.replace(/[.[\]]+/g, '_')}}}`);
  const path = o.path.replace(/\{(\w+)\}/g, (_m, n) => { const p = o.params.find((x) => x.name === n); return p ? value(p) : `{{${n}}}`; });
  const query = o.params.filter((p) => p.in === 'query').map((p) => ({ key: p.name, value: p.value ?? '', disabled: !p.required }));
  const body = {};
  for (const p of o.params.filter((x) => x.in === 'body' && x.required)) { let at = body; const keys = p.name.split('.'); for (const k of keys.slice(0, -1)) at = at[k] ??= {}; at[keys.at(-1)] = value(p); }
  const raw = `${BASE[o.host] ?? '{{base}}'}${path}`;
  const used = query.filter((q) => !q.disabled);
  return {
    name: o.title,
    request: {
      method: o.method, header: [...(o.auth ? [{ key: 'Authorization', value: 'Bearer {{token}}' }] : []), ...(o.method === 'GET' || o.method === 'DELETE' ? [] : [{ key: 'Content-Type', value: 'application/json' }])],
      url: { raw: `${raw}${used.length ? `?${used.map((q) => `${q.key}=${q.value}`).join('&')}` : ''}`, host: [BASE[o.host] ?? '{{base}}'], path: path.split('/').filter(Boolean), ...(query.length ? { query } : {}) },
      ...(Object.keys(body).length ? { body: { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } } } : {}), description: [o.note, o.risk === 'cost' ? 'This can cost money.' : o.risk === 'delete' ? 'This deletes something for good.' : ''].filter(Boolean).join(' '),
    },
  };
};
const collection = {
  info: { name: 'Hugging Face', _postman_id: 'material-hugging-face-hub', description: 'Every documented action the app knows. Set the variable token to use the ones that need an account.', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  item: Object.entries(GROUPS).map(([g, [name]]) => ({ name, item: OPS.filter((o) => o.group === g).map(item) })).filter((x) => x.item.length),
  variable: [{ key: 'base', value: 'https://huggingface.co' }, { key: 'token', value: '' }],
};
writeFileSync(new URL('../docs/postman/material-hugging-face.postman_collection.json', import.meta.url), `${JSON.stringify(collection, null, 1)}\n`);
console.log(`${OPS.length} actions written.`);
