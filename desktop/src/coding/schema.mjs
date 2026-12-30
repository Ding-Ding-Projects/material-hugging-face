// The settings of Codex and OpenCode as their makers describe them, made short enough to draw forms
// from. A kind of node: b yes or no, s text, n number, i whole number, c choice, l list, m own names,
// g a group of settings, o one of several, a anything, r one that is described elsewhere by its name.
const words = (d) => (d ? String(d).replace(/\r/g, '').trim() : undefined);
const first = (d) => { const t = words(d); return t && t.length > 700 ? `${t.slice(0, 700).replace(/\s+\S*$/, '')} …` : t; };

/** all: the whole document; from: the node that holds the settings, such as "#" or "#/components/schemas/Config". */
export function shorten(all, from = '#') {
  const at = (ref) => ref.replace(/^#\/?/, '').split('/').filter(Boolean).reduce((o, k) => o?.[k.replaceAll('~1', '/').replaceAll('~0', '~')], all), name = (ref) => ref.split('/').pop(), defs = {};
  const small = (n) => 'bsnica'.includes(n.t);
  function turn(s) {
    if (s === true || s === undefined || (typeof s === 'object' && !Object.keys(s).length)) return { t: 'a' }; if (s === false) return { t: 'a' };
    const more = (n) => { const o = { ...n }; if (first(s.description)) o.d = first(s.description); if (s.default !== undefined && s.default !== null && typeof s.default !== 'object') o.v = s.default; if (s.deprecated) o.old = 1; return o; };
    if (s.$ref) { const k = name(s.$ref); if (!(k in defs)) { defs[k] = null; defs[k] = turn(at(s.$ref)); } const d = defs[k]; return more(d && small(d) ? { ...d } : { t: 'r', n: k }); }
    if (s.allOf?.length === 1) { const n = turn(s.allOf[0]); return more(n); }
    const alts = (s.oneOf ?? s.anyOf)?.filter((x) => x.type !== 'null');
    if (alts) {
      if (alts.length === 1) return more(turn(alts[0]));
      if (alts.every((x) => x.enum && typeof x.enum[0] === 'string' || x.const !== undefined)) return more({ t: 'c', c: alts.flatMap((x) => (x.enum ?? [x.const]).map((v) => (words(x.description) ? [v, first(x.description)] : [v]))) });
      const l = alts.map((x) => { const n = turn(x); return n.t === 'c' && n.d ? { t: 'c', c: n.c.map(([v]) => [v, n.d]) } : n; }), choices = l.filter((x) => x.t === 'c'), rest = l.filter((x) => x.t !== 'c'); if (choices.length > 1) return more({ t: 'o', o: [{ t: 'c', c: choices.flatMap((x) => x.c) }, ...rest] });
      return more({ t: 'o', o: l });
    }
    const type = Array.isArray(s.type) ? s.type.find((x) => x !== 'null') : s.type;
    if (s.enum && s.enum.every((v) => typeof v === 'string')) return more({ t: 'c', c: s.enum.map((v) => [v]) });
    if (type === 'boolean') return more({ t: 'b' });
    if (type === 'integer' || type === 'number') return more({ t: type === 'integer' ? 'i' : 'n', ...(s.minimum !== undefined ? { lo: s.minimum } : s.exclusiveMinimum !== undefined ? { lo: s.exclusiveMinimum + (type === 'integer' ? 1 : 0) } : {}), ...(s.maximum !== undefined ? { hi: s.maximum } : {}) });
    if (type === 'string') return more({ t: 's', ...(s.pattern ? { p: s.pattern } : {}) });
    if (type === 'array') return more({ t: 'l', i: s.prefixItems ? { t: 'a' } : turn(s.items) });
    if (s.properties || type === 'object') {
      const f = Object.fromEntries(Object.entries(s.properties ?? {}).filter(([k]) => k !== '$schema').map(([k, v]) => [k, turn(v)])), x = s.additionalProperties; for (const k of s.required ?? []) if (f[k]) f[k].must = 1;
      if (!s.properties) return more(x === false ? { t: 'g', f: {} } : { t: 'm', x: turn(x === undefined ? true : x) }); return more({ t: 'g', f, ...(x && typeof x === 'object' && Object.keys(x).length ? { x: turn(x) } : {}) });
    }
    return more({ t: 'a' });
  }
  const root = turn(from === '#' ? { ...all, $ref: undefined } : at(from));
  for (const k of Object.keys(defs)) if (small(defs[k])) delete defs[k]; // written out where they are used
  const used = new Set(), walk = (n) => { if (!n || typeof n !== 'object') return; if (n.t === 'r' && !used.has(n.n)) { used.add(n.n); walk(defs[n.n]); } for (const v of [n.i, n.x, ...(n.o ?? []), ...Object.values(n.f ?? {})]) walk(v); }; walk(root);
  return { root, defs: Object.fromEntries(Object.entries(defs).filter(([k]) => used.has(k))) };
}

/** The description behind a path of names, or undefined when the maker does not describe it. */
export function nodeAt({ root, defs }, path) {
  const open = (n) => (n?.t === 'r' ? open(defs[n.n]) : n); let n = open(root);
  for (const k of path) { if (n?.t === 'o') n = open(n.o.map(open).find((x) => x?.t === 'g' || x?.t === 'm' || x?.t === 'l')); if (n?.t === 'l') n = open(n.i); else n = open(n?.f && Object.hasOwn(n.f, k) ? n.f[k] : n?.x); if (!n) return undefined; }
  return n;
}

const SECRET = /(api_?key|token|secret|password|passphrase|authorization|credential)s?$/i, NOT = /(tokens?_limit|_tokens|max_tokens|env_var|_env)$/i, HOLDS = /^(http_headers|headers)$/;
export const HIDDEN = '\u2022\u2022\u2022\u2022 kept secret';
/** Keys and passwords do not go to the page: it only learns that there is one. */
export function hide(v, key = '', inside = false) {
  if (typeof v === 'string') return v && !/^\{(env|file):/.test(v) && (inside || (SECRET.test(key) && !NOT.test(key))) ? HIDDEN : v;
  if (Array.isArray(v)) return v.map((x) => hide(x, key, inside)); if (v && typeof v === 'object' && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, hide(x, k, inside || HOLDS.test(k))])); return v;
}
/** Puts what was hidden back into a value that came from the page. */
export function unhide(v, was) {
  if (v === HIDDEN) { if (typeof was !== 'string') throw new Error('Type the secret again.'); return was; }
  if (Array.isArray(v)) return v.map((x, i) => unhide(x, Array.isArray(was) ? was[i] : undefined)); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unhide(x, was?.[k])])); return v;
}
