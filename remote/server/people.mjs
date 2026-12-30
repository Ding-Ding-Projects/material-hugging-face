// The owner and the devices that are signed in. There is one account. It is made once, by the first
// person on the page or by the app that hosts it, and never by anybody after that.
import { refuse, plain } from '../shared/rules.mjs';
import { isScrambled, matches, scramble } from '../shared/words.mjs';
import { mark, secret } from './store.mjs';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE, STAY = 30 * DAY, SHORT = 12 * 60 * MINUTE;
export class No extends Error { constructor(code, status = 400, more = {}) { super(code); this.code = code; this.status = status; this.more = more; } }

export function createPeople({ store, now = Date.now, changed = () => {} }) {
  const d = store.data, strangers = { wrong: 0, last: 0, until: 0 }, friends = new Map();
  // Working out a scrambled password takes 64 MB, so they are done one after the other, and a crowd is sent away.
  let line = Promise.resolve(), waiting = 0;
  const slowly = (work) => { if (waiting >= 8) throw new No('busy', 429, { wait: 5 }); waiting++; const p = line.then(work, work).finally(() => { waiting--; }); line = p.catch(() => {}); return p; };
  let making = false; // from the first look at "is there an owner" until it is written down

  /** Wrong tries cost time: a little from the third, a lot from the sixth. Devices that were in before have a count of their own, so a stranger cannot lock the owner out. */
  const counter = (known) => { const k = known && d.known.find((x) => x.mark === mark(known)); if (!k) return strangers; if (!friends.has(k.mark)) friends.set(k.mark, { wrong: 0, last: 0, until: 0 }); return friends.get(k.mark); };
  const gate = (c) => { if (now() - c.last > 60 * MINUTE) c.wrong = 0; if (c.until > now()) throw new No('wait', 429, { wait: Math.ceil((c.until - now()) / 1000) }); };
  const missed = (c, from) => {
    c.wrong++; c.last = now(); c.until = now() + (c.wrong < 3 ? 0 : c.wrong < 6 ? 2 ** (c.wrong - 2) * 1000 : Math.min(15, 2 ** (c.wrong - 6)) * MINUTE);
    d.tries = [...d.tries, { at: now(), from: String(from).slice(0, 80) }].slice(-50); store.soon();
    return { left: Math.max(0, 6 - c.wrong), wait: Math.max(0, Math.ceil((c.until - now()) / 1000)) };
  };
  const NOBODY = scramble(secret());

  function letIn({ agent = '', from = '', stay = false, known }) {
    const cookie = secret(), token = secret(), at = now(), id = secret().slice(0, 12); let pass = known;
    d.devices = d.devices.filter((x) => x.until > at).slice(-49);
    d.devices.push({ id, cookie: mark(cookie), token: mark(token), agent: String(agent).slice(0, 300), from: String(from).slice(0, 80), made: at, seen: at, stay: !!stay, until: at + (stay ? STAY : SHORT) });
    if (!pass || !d.known.some((x) => x.mark === mark(pass))) { pass = secret(); d.known = [...d.known, { mark: mark(pass), at }].slice(-30); }
    return { id, cookie, token, known: pass, stay: !!stay, age: (stay ? STAY : SHORT) / 1000 };
  }
  async function check(username, password, o) {
    const c = counter(o.known); gate(c);
    if (!d.owner) throw new No('nobody', 409);
    if (typeof password !== 'string' || password.length > 400) throw new No('wrong', 401, missed(c, o.from));
    const right = await slowly(async () => { const mine = d.owner && plain(username) === plain(d.owner.name); return (await matches(password, mine ? d.owner.word : await NOBODY)) && !!mine; });
    if (!right) throw new No('wrong', 401, missed(c, o.from));
    c.wrong = 0; c.until = 0;
  }
  const people = {
    owner: () => d.owner && { name: d.owner.name, made: d.owner.made, by: d.owner.by },
    async register({ username, password, ...o }) {
      if (d.owner || making) throw new No('closed', 409);
      const bad = refuse(username, password); if (bad) throw new No(bad);
      making = true;
      try { const word = await slowly(() => scramble(password)); if (d.owner) throw new No('closed', 409); d.owner = { name: String(username).normalize('NFKC').trim(), word, made: now(), by: 'page' }; const s = letIn(o); await store.save(); changed('owner'); return s; }
      catch (e) { if (!(e instanceof No)) d.owner = null; throw e; } finally { making = false; }
    },
    /** From the app that hosts this: only the scrambled form comes here. One that exists stays. */
    async plant({ username, word, again = false }) {
      if (making || (d.owner && !again)) throw new No('closed', 409);
      if (refuse(username, 'an unguessable one 7!') || !isScrambled(word)) throw new No('username');
      d.owner = { name: String(username).normalize('NFKC').trim(), word, made: now(), by: 'app' }; d.devices = []; d.known = []; await store.save(); changed('devices'); changed('owner');
    },
    /** Nobody owns it any more, and everybody is out. The computers stay. */
    async reset() { d.owner = null; d.devices = []; d.known = []; Object.assign(strangers, { wrong: 0, until: 0 }); await store.save(); changed('devices'); changed('owner'); },
    async signIn({ username, password, ...o }) { await check(username, password, o); const s = letIn(o); await store.save(); changed('devices'); return s; },
    check,
    /** The device a request comes from: its cookie and the token only its page knows have to belong together. */
    device(cookie, token) { if (!cookie || !token) return undefined; const a = mark(cookie), x = d.devices.find((v) => v.cookie === a); if (!x || x.token !== mark(token) || x.until <= now()) return undefined; if (now() - x.seen > MINUTE) { x.seen = now(); if (x.stay) x.until = now() + STAY; store.soon(); } return x; },
    /** A key that only reads alerts, for a phone app. It ends with the device it was made for. */
    async alertKey(device) { const key = secret(); device.alerts = mark(key); await store.save(); return key; },
    alertDevice(key) { const m = key && mark(key); return m && d.devices.find((x) => x.alerts === m && x.until > now()); },
    devices: (mine) => d.devices.filter((x) => x.until > now()).map((x) => ({ id: x.id, agent: x.agent, from: x.from, made: x.made, seen: x.seen, stay: x.stay, me: x.id === mine })).sort((a, b) => Number(b.me) - Number(a.me) || b.seen - a.seen),
    async out(which) { d.devices = d.devices.filter((x) => !which(x)); await store.save(); changed('devices'); },
    async change(device, { password, next }, o) {
      await check(d.owner?.name, password, o); const bad = refuse(d.owner.name, next); if (bad) throw new No(bad);
      d.owner.word = await slowly(() => scramble(next)); d.owner.changed = now(); d.devices = d.devices.filter((x) => x.id === device.id); d.known = d.known.filter((x) => o.known && x.mark === mark(o.known)); await store.save(); changed('devices');
    },
    tries: () => d.tries.filter((x) => x.at > now() - 7 * DAY).reverse(),
    alive: (id) => d.devices.some((x) => x.id === id && x.until > now()),
  };
  return people;
}
