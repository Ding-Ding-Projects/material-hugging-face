// The computers that joined. Each one calls here and keeps the call open; what the page wants goes
// down that call, answers and news come up in requests of their own. Nothing here can call a
// computer that did not call first.
import { createPublicKey, randomBytes, verify } from 'node:crypto';
import { No } from './people.mjs';
import { mark, secret } from './store.mjs';

const clean = (t, n) => String(t ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, n);
export const challenge = (server, once, print) => Buffer.from(`material-hugging-face remote 1\n${server}\n${once}\n${print}`);
const readKey = (text) => { try { const k = createPublicKey({ key: Buffer.from(String(text), 'base64url'), format: 'der', type: 'spki' }); if (k.asymmetricKeyType === 'ed25519') return k; } catch { /* told below */ } throw new No('key'); };

export function createComputers({ store, now = Date.now, changed = () => {}, news = () => {}, alert = () => {}, asking = () => {}, quiet = 50_000, patience = 60_000 }) {
  const d = store.data, calls = new Map(), asked = new Map(); // calls: id -> the open call; asked: once -> { id, until }
  const known = (id) => d.computers.find((c) => c.id === id);
  const send = (call, value) => { call.res.write(`${JSON.stringify(value)}\n`); };
  function drop(id, why) {
    const call = calls.get(id); if (!call) return; calls.delete(id);
    if (why) try { send(call, { t: 'end', why }); } catch { /* it is gone already */ }
    call.res.end(); for (const p of call.waiting.values()) p({ ok: false, code: 'away' });
    const c = known(id); if (c) { c.seen = now(); store.soon(); } changed('computers');
  }
  const look = setInterval(() => { for (const [id, c] of calls) { if (now() - c.heard > quiet) drop(id); else send(c, { t: 'ping' }); } for (const [k, a] of asked) if (a.until < now()) asked.delete(k); }, 15_000); look.unref?.();

  const computers = {
    list: () => d.computers.map((c) => { const on = calls.get(c.id); return { id: c.id, name: c.name, system: c.system, host: !!c.host, joined: c.joined, seen: on ? now() : c.seen, online: !!on, level: on?.about.level ?? 'off', version: on?.about.version ?? c.version, brief: on?.topics.get('brief') }; }),
    async add({ name, key, system, host = false }) {
      readKey(key); const old = d.computers.find((c) => c.key === key);
      if (old) { old.name = clean(name, 60) || old.name; old.system = clean(system, 120); if (host) { for (const c of d.computers) c.host = c === old; } await store.save(); changed('computers'); return old.id; }
      if (d.computers.length >= 50) throw new No('many');
      let given = clean(name, 60) || 'Computer'; for (let i = 2; d.computers.some((c) => c.name === given); i++) given = `${clean(name, 55) || 'Computer'} ${i}`;
      if (host) for (const c of d.computers) c.host = false;
      const c = { id: randomBytes(9).toString('base64url'), name: given, key, system: clean(system, 120), joined: now(), seen: 0, ...(host ? { host } : {}) }; d.computers.push(c); await store.save(); changed('computers'); return c.id;
    },
    async rename(id, name) { const c = known(id), n = clean(name, 60); if (!c) throw new No('gone', 404); if (!n || d.computers.some((x) => x !== c && x.name === n)) throw new No('name'); c.name = n; await store.save(); changed('computers'); },
    async remove(id) { if (!known(id)) return; d.computers = d.computers.filter((c) => c.id !== id); await store.save(); drop(id, 'removed'); changed('computers'); },
    /** First half of a call: something to sign that was never signed before. */
    hello(id) { if (!known(id)) throw new No('removed', 403); if (asked.size > 500) throw new No('busy', 429, { wait: 5 }); const once = secret(); asked.set(once, { id, until: now() + 30_000 }); return once; },
    /** Second half: the signature fits the key that joined, so the call stays open. */
    open({ id, once, sign, about }, print, begin) {
      const a = asked.get(once); asked.delete(once); const c = known(id);
      if (!c) throw new No('removed', 403);
      if (!a || a.id !== id || a.until < now() || typeof sign !== 'string' || !verify(null, challenge(d.id, once, print), readKey(c.key), Buffer.from(sign, 'base64url'))) throw new No('refused', 403);
      drop(id, 'again'); const res = begin(), token = secret(), call = { res, token: mark(token), heard: now(), waiting: new Map(), next: 1, topics: new Map(), watch: '', about: { level: ['off', 'look', 'control'].includes(about?.level) ? about.level : 'off', version: clean(about?.version, 40) } };
      c.version = call.about.version; c.system = clean(about?.system, 120) || c.system; c.seen = now(); store.soon(); calls.set(id, call);
      res.on('close', () => { if (calls.get(id) === call) drop(id); }); res.on('error', () => {});
      send(call, { t: 'open', token, name: c.name }); changed('computers'); computers.watch();
    },
    /** What a computer has to say: that it is alive, answers, and news of the topics somebody looks at. */
    said(id, token, list) {
      const call = calls.get(id); if (!call || call.token !== mark(token)) throw new No('refused', 403);
      call.heard = now();
      for (const x of Array.isArray(list) ? list.slice(0, 500) : []) {
        if (x?.t === 'answer') { const p = call.waiting.get(x.id); call.waiting.delete(x.id); p?.(x.value && typeof x.value === 'object' ? x.value : { ok: false, code: 'odd' }); }
        else if (x?.t === 'news' && /^[a-z]{2,20}$/.test(x.topic)) { if (x.keep) call.topics.set(x.topic, x.value); news(id, x.topic, x.value); if (x.topic === 'brief') { asking(id, known(id)?.name, x.value?.asking); changed('computers'); } }
        else if (x?.t === 'alert' && x.value) alert(known(id)?.name, x.value);
        else if (x?.t === 'about' && ['off', 'look', 'control'].includes(x.level)) { call.about.level = x.level; changed('computers'); }
      }
    },
    /** Asks a computer to do one thing. Whether it may is decided there, not here. */
    ask(id, op, args, who) {
      const call = calls.get(id); if (!known(id)) throw new No('gone', 404); if (!call) return Promise.resolve({ ok: false, code: 'away' });
      if (call.waiting.size >= 200) throw new No('busy', 429, { wait: 2 });
      const n = call.next++;
      return new Promise((ok) => { const t = setTimeout(() => { call.waiting.delete(n); ok({ ok: false, code: 'slow' }); }, patience); call.waiting.set(n, (v) => { clearTimeout(t); ok(v); }); send(call, { t: 'ask', id: n, op, args, who }); });
    },
    latest: (id) => Object.fromEntries(calls.get(id)?.topics ?? []),
    /** Computers are told what is being looked at, so that they send nothing that nobody sees. */
    watch(of = computers.watched) { computers.watched = of; for (const [id, call] of calls) { const now_ = [...of(id)].sort(), key = now_.join(); if (key !== call.watch) { call.watch = key; send(call, { t: 'watch', topics: now_ }); } } },
    watched: () => new Set(),
    online: (id) => calls.has(id),
    close() { clearInterval(look); for (const id of [...calls.keys()]) drop(id, 'closing'); },
  };
  return computers;
}
