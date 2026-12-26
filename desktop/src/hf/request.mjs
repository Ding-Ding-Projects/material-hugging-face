// Turns an action from ops.mjs and the values a person typed into one web request, and refuses
// anything the action does not list. No network here, so it can be tested on its own.
import { byId } from './ops.mjs';

export class Refused extends Error { constructor(message, needs) { super(message); this.name = 'Refused'; if (needs) this.needs = needs; } }
const refuse = (m) => { throw new Refused(m); };

const REPO = /^[A-Za-z0-9][\w.-]{0,95}(\/[A-Za-z0-9][\w.-]{0,95})?$/;
const splitList = (v) => (Array.isArray(v) ? v : String(v).split(/[\n,]/)).map((x) => String(x).trim()).filter(Boolean);

/** Checks one value against its description and gives it the type the Hub expects. */
export function convert(p, raw) {
  const empty = raw === undefined || raw === null || raw === '' || (Array.isArray(raw) && !raw.length);
  if (empty) {
    if (p.value !== undefined && p.value !== '') return convert({ ...p, value: undefined }, p.value);
    if (p.required) refuse(`${p.name} is needed.`);
    return undefined;
  }
  switch (p.type) {
    case 'int': case 'number': {
      const n = Number(raw);
      if (!Number.isFinite(n) || (p.type === 'int' && !Number.isInteger(n))) refuse(`${p.name} must be a ${p.type === 'int' ? 'whole ' : ''}number.`);
      return n;
    }
    case 'bool': return raw === true || raw === 'true' ? true : raw === false || raw === 'false' ? false : refuse(`${p.name} must be yes or no.`);
    case 'choice': {
      const v = String(raw);
      if (!p.options.includes(v)) refuse(`${p.name} must be one of ${p.options.join(', ')}.`);
      return v === 'false' ? false : v;
    }
    case 'list': return splitList(raw);
    case 'json': {
      if (typeof raw !== 'string') return raw;
      try { return JSON.parse(raw); } catch (e) { return refuse(`${p.name} is not valid JSON: ${e.message}`); }
    }
    case 'map': {
      if (typeof raw === 'object') return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v)]));
      const out = {};
      for (const line of String(raw).split('\n').map((l) => l.trim()).filter(Boolean)) {
        const at = line.indexOf('=');
        if (at < 1) refuse(`${p.name} takes one NAME=value on each line.`);
        out[line.slice(0, at).trim()] = line.slice(at + 1);
      }
      return out;
    }
    case 'repo': {
      const v = String(raw).trim();
      if (!REPO.test(v) || v.includes('--') || v.includes('..')) refuse(`${p.name} must look like owner/name.`);
      return v;
    }
    default: {
      const v = String(raw);
      if (v.length > 2_000_000) refuse(`${p.name} is too long.`);
      return v;
    }
  }
}

function put(target, name, value) {
  const keys = name.split('.');
  const last = keys.pop();
  let at = target;
  for (const k of keys) at = at[k] ??= {};
  at[last] = value;
}

/** Slashes stay for repository ids and folders and are escaped everywhere else. */
function pathPart(p, value) {
  if (value === undefined) return '';
  if (p.name === 'repo_prefix') return ['', 'datasets/', 'spaces/'].includes(value) ? value : refuse('repo_prefix is not allowed.');
  const s = String(value);
  if (p.type === 'repo') return s;
  if (p.name === 'path' || p.name === 'slug') {
    if (s.split('/').some((x) => x === '..' || x === '.')) refuse(`${p.name} may not contain dots as a folder.`);
    return s.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  }
  if (s === '.' || s === '..') refuse(`${p.name} is not allowed.`);
  return encodeURIComponent(s);
}

export function build(op, values = {}, hosts) {
  if (typeof op === 'string') op = byId(op) ?? refuse('That action is not known.');
  const base = hosts[op.host] ?? refuse('That address is not known.');
  const known = new Set(op.params.map((p) => p.name));
  for (const k of Object.keys(values)) if (!known.has(k)) refuse(`${k} is not part of this action.`);
  let path = op.path;
  const query = new URLSearchParams();
  const body = { ...op.fixed };
  let hasBody = !!op.fixed;
  for (const p of op.params) {
    const v = convert(p, values[p.name]);
    if (p.in === 'path') { path = path.replace(`{${p.name}}`, () => pathPart(p, v)); continue; }
    if (v === undefined) continue;
    if (p.in === 'query') { if (Array.isArray(v)) v.forEach((x) => query.append(p.name === 'expand' ? 'expand[]' : p.name, String(x))); else query.append(p.name, String(v)); }
    else if (op.whole === p.name) { if (!v || typeof v !== 'object' || Array.isArray(v)) refuse(`${p.name} must be written as {…}.`); Object.assign(body, v); hasBody = true; }
    else { put(body, p.name, v); hasBody = true; }
  }
  path = path.replace(/\/+$/, '').replace(/([^:])\/{2,}/g, '$1/');
  const q = query.toString();
  return { url: base.replace(/\/+$/, '') + path + (q ? `?${q}` : ''), method: op.method, body: hasBody || (op.method !== 'GET' && op.method !== 'DELETE') ? body : undefined, host: op.host, as: op.as, auth: op.auth };
}

/** The same request as a command for a terminal. The token is a placeholder, never the real one. */
export function asCurl(r) {
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  return ['curl', ...(r.method === 'GET' ? [] : ['-X', r.method]), q(r.url), '-H', '"Authorization: Bearer $HF_TOKEN"', ...(r.body ? ['-H', q('Content-Type: application/json'), '-d', q(JSON.stringify(r.body))] : [])].join(' ');
}

/** The address of the next page from a Link header, only when it stays on the same host. */
export function nextPage(link, url) {
  const m = /<([^>]+)>;\s*rel="next"/.exec(link ?? '');
  if (!m) return undefined;
  try { const next = new URL(m[1], url); return next.origin === new URL(url).origin ? next.toString() : undefined; } catch { return undefined; }
}
