// A pretend subscription for the models of this computer. It counts how long they make the processor and the
// graphics card work, holds new work back once a limit of the person's own is reached, and reckons what the
// same tokens would have cost at a paid service. No money is involved, and nothing here is sent anywhere.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { familyOf } from '../hf/fits.mjs';
import { createLoad } from './load.mjs';
import { dataDir } from './where.mjs';

const HOUR = 3_600_000, DAY = 24 * HOUR, FIVE = 5 * HOUR, WEEK = 7 * DAY, CHIPS = ['cpu', 'gpu'], KEEP = 3000;
/** Minutes of full work for each part, in five hours and in a week. */
export const PLANS = {
  breeze: { five: { cpu: 45, gpu: 45 }, week: { cpu: 600, gpu: 600 } },
  steady: { five: { cpu: 90, gpu: 90 }, week: { cpu: 1200, gpu: 1200 } },
  marathon: { five: { cpu: 180, gpu: 180 }, week: { cpu: 2700, gpu: 2700 } },
};
const empty = () => ({ v: 1, plan: '', own: structuredClone(PLANS.steady), weekDay: 'use', atLimit: 'finish', free: true, five: null, week: null, pass: 0, credits: { on: false, balance: 0, over: false, tops: [] }, compare: {}, offer: 'cheapest', list: [], older: { in: 0, out: 0, usd: 0, bare: 0, count: 0 } });
const minutes = (x, most) => { const n = Number(x); return Number.isFinite(n) ? Math.min(most, Math.max(1, Math.round(n))) : undefined; };
const limitsIn = (o, was) => { const out = structuredClone(was); for (const [span, most] of [['five', 300], ['week', 10_080]]) for (const c of CHIPS) out[span][c] = minutes(o?.[span]?.[c], most) ?? out[span][c]; return out; };

/** The start of the week a moment is in, when the week begins on a day of its own. */
export function weekFrom(now, day) { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() - day + 7) % 7)); return d.getTime(); }

/** A name without its owner, packing and signs, so that two ways to write one model meet. */
export const plainName = (name) => String(name).toLowerCase().split('/').pop().replace(/\.gguf$/, '').replace(/[-_:.](i?q\d\w*|ud-\w+|bf16|f16|gguf|instruct|it|chat|latest)(?=$|[-_:.])/g, '').replace(/[-_:.](i?q\d\w*|gguf|instruct|it|chat|latest)(?=$|[-_:.])/g, '').replace(/[^a-z0-9]/g, '');

/** Prices of a list as Hugging Face publishes it: dollars for a million tokens, by model and provider. */
export function readPrices(list) {
  const out = {};
  for (const m of Array.isArray(list) ? list : []) {
    const l = (m.providers ?? []).filter((p) => p.pricing && Number(p.pricing.input) >= 0 && Number(p.pricing.output) >= 0 && Number(p.pricing.input) + Number(p.pricing.output) > 0).map((p) => ({ provider: String(p.provider), in: Number(p.pricing.input), out: Number(p.pricing.output) }));
    if (typeof m.id === 'string' && l.length) out[m.id] = l;
  }
  return out;
}

export function createPlan({ file = join(dataDir(), 'ai-plan.json'), now = Date.now, load = createLoad(), prices: fetchPrices, card = async () => false, uses = card, rest = async () => {}, busy = async () => false, tick = 2000, slow = 10_000 } = {}) {
  let d = empty(), ready, writing = Promise.resolve(), dirty = 0, timer, last = 0, told = '', asking, seenAt = 0; const work = new Map(), listeners = new Set();
  let prices = { at: 0, source: '', models: {} };
  const priceFile = file.replace(/\.json$/, '-prices.json');
  const read = () => (ready ??= (async () => {
    const x = await readFile(file, 'utf8').then(JSON.parse, () => null); if (x?.v === 1) d = { ...empty(), ...x, credits: { ...empty().credits, ...x.credits }, older: { ...empty().older, ...x.older } };
    const p = await readFile(priceFile, 'utf8').then(JSON.parse, () => null); if (p?.models) prices = p;
  })());
  const put = (to, value) => (writing = writing.then(async () => { await mkdir(dirname(to), { recursive: true }); const t = `${to}.${randomBytes(4).toString('hex')}`; await writeFile(t, JSON.stringify(value)); await rename(t, to); }).catch(() => {}));
  const save = () => { dirty = 0; return put(file, d); };
  const say = (e) => { for (const f of listeners) f(e); };

  /** Opens and closes the two windows of time. One without a start begins with the next work. */
  function turn(at = now(), begin = false) {
    if (d.five && (at >= d.five.at + FIVE || at < d.five.at - DAY)) d.five = null;
    const fixed = d.weekDay === 'use' ? undefined : weekFrom(at, Number(d.weekDay));
    if (d.week && (fixed === undefined ? at >= d.week.at + WEEK || at < d.week.at - DAY : d.week.at !== fixed)) d.week = null;
    if (fixed !== undefined) d.week ??= { at: fixed, cpu: 0, gpu: 0 };
    if (begin) { d.five ??= { at, cpu: 0, gpu: 0 }; d.week ??= { at, cpu: 0, gpu: 0 }; }
  }
  const weekEnd = () => { if (!d.week) return undefined; if (d.weekDay === 'use') return d.week.at + WEEK; const e = new Date(d.week.at); e.setDate(e.getDate() + 7); return e.getTime(); };
  const limits = () => (d.plan === 'own' ? d.own : PLANS[d.plan]);
  /** The meters that are full, the one that is empty again last first: that is the one to wait for. */
  function full() {
    const l = limits(); if (!l) return []; const out = [];
    for (const [span, ends] of [['five', d.five && d.five.at + FIVE], ['week', weekEnd()]]) for (const chip of CHIPS) if (d[span] && d[span][chip] >= l[span][chip] * 60) out.push({ span, chip, resets: ends });
    return out.sort((a, b) => b.resets - a.resets);
  }
  /** Why new work has to wait, or nothing. */
  function held() {
    turn(); const at = now(); if (d.pass > at) return undefined;
    if (d.credits.on && d.credits.balance <= 0) return { why: 'credits' };
    const f = full()[0]; if (!f || (d.credits.on && d.credits.over)) return undefined;
    return { why: 'limit', ...f };
  }
  const words = (h) => (h.why === 'credits' ? 'Your play credits are used up. Top them up on the page of your AI plan; they cost nothing.' : `The ${h.span === 'five' ? '5-hour' : 'weekly'} limit of your own AI plan is reached. It resets on ${new Date(h.resets).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.`);

  async function count() {
    const at = now(), gone = Math.min(at - last, tick * 5); last = at; if (gone <= 0 || !work.size) return;
    turn(at, true); const l = load.read(), jobs = [...work.values()];
    // Where the card does not tell how busy it is, a model that is on it counts as keeping it busy.
    const gpu = l.card ?? (jobs.some((w) => w.card) ? 1 : 0), cpu = l.cpu;
    for (const [chip, share] of [['cpu', cpu], ['gpu', gpu]]) { const s = (gone / 1000) * share; d.five[chip] += s; d.week[chip] += s; for (const w of jobs) w[chip] += s / jobs.length; }
    if (at - dirty > slow) { dirty = at; void put(file, d); }
    const h = held(), key = h ? `${h.why} ${h.span} ${h.resets}` : '';
    if (h && key !== told) { told = key; say({ type: 'limit', ...h, working: jobs.map((w) => ({ kind: w.kind, name: w.name })) }); if (d.atLimit === 'cut') for (const w of jobs) if (w.kind !== 'job') w.stop?.(); } else if (!h) told = '';
  }
  function run() { if (timer) return; last = now(); dirty = last; load.begin(); timer = setInterval(() => void count(), tick); timer.unref?.(); }
  async function halt() { if (work.size || !timer) return; clearInterval(timer); timer = undefined; load.end(); await save(); if (d.free && held()?.why) await rest(); }

  /** The price of a model at Hugging Face's providers: its own, or the one the person compares it with. */
  function priced(name) {
    if (!name) return undefined; const family = familyOf(name), said = d.compare[family], ids = Object.keys(prices.models);
    let id = said && prices.models[said] ? said : prices.models[name] ? name : ids.find((x) => familyOf(x) === family) ?? ids.find((x) => family.startsWith(`${familyOf(x)}-`) && /^(q\d|iq\d|f16|bf16|ud)/.test(family.slice(familyOf(x).length + 1)));
    // Ollama writes the same model as llama3.1:8b.
    const short = plainName(name); if (!id && short.length > 3) id = ids.find((x) => plainName(x) === short);
    if (!id) return undefined; const l = [...prices.models[id]].sort((a, b) => a.in + a.out - b.in - b.out), p = d.offer === 'dearest' ? l.at(-1) : l[0];
    return { model: id, ...p, at: prices.at, compared: id === said && familyOf(id) !== family };
  }
  const cost = (p, n) => (p ? (n.in * p.in + n.out * p.out) / 1e6 : undefined);
  async function renew(force = false) {
    if (!fetchPrices || asking || (!force && now() - prices.at < DAY)) return asking;
    asking = (async () => { try { const r = await fetchPrices(), models = readPrices(r.list); if (Object.keys(models).length) { prices = { at: now(), source: r.source, models }; await put(priceFile, prices); } } catch { /* the last ones stay, with their date */ } finally { asking = undefined; } })();
    return asking;
  }

  const api = {
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    async held() { await read(); const h = held(); return h && { held: h, error: words(h) }; },
    /** Asks for room before work begins. Answers with a ticket to close, or with why it has to wait. `begun` counts work that cannot be asked any more. */
    async enter({ kind = 'chat', name = '', model = '', stop, begun = false } = {}) {
      await read(); const h = held(); if (h && !begun) return { ok: false, needs: 'plan', held: h, error: words(h) };
      void renew(); const id = randomBytes(6).toString('hex'), w = { kind, name, model: model || name, stop, cpu: 0, gpu: 0, at: now(), card: await uses().catch(() => false) }; work.set(id, w); turn(now(), true); run(); let open = true;
      return { ok: true, id, async drop() { if (!open) return; open = false; work.delete(id); if (!work.size && timer) { clearInterval(timer); timer = undefined; load.end(); await save(); } }, async done({ in: read_ = 0, out = 0 } = {}) {
        if (!open) return; open = false; await count(); work.delete(id);
        const n = { in: Math.max(0, Math.round(read_) || 0), out: Math.max(0, Math.round(out) || 0) }, p = priced(w.model), usd = n.in + n.out ? cost(p, n) : 0;
        d.list.push({ at: now(), ms: now() - w.at, kind, name: String(w.name).slice(0, 200), model: String(w.model).slice(0, 200), ...n, cpu: Math.round(w.cpu), gpu: Math.round(w.gpu), ...(usd === undefined ? {} : { usd }), ...(p && n.in + n.out ? { price: p } : {}) });
        while (d.list.length > KEEP) { const x = d.list.shift(), u = x.usd ?? cost(priced(x.model), x); d.older.in += x.in; d.older.out += x.out; d.older.count++; if (u === undefined) d.older.bare += x.in + x.out; else d.older.usd += u; }
        if (d.credits.on && usd) d.credits.balance = Math.max(0, d.credits.balance - usd);
        if (work.size) await save(); else await halt();
      } };
    },
    async now() {
      await read(); turn(); void renew(); const l = limits(), h = held(), at = now();
      const sum = (from) => { const s = { in: 0, out: 0, usd: 0, bare: 0, count: 0 }; for (const x of d.list) { if (x.at < from) continue; const u = x.usd ?? cost(priced(x.model), x); s.in += x.in; s.out += x.out; s.count++; if (u === undefined) s.bare += x.in + x.out; else s.usd += u; } return s; };
      const all = sum(0); for (const k of Object.keys(all)) all[k] += d.older[k];
      const bare = new Map(); for (const x of d.list) if (x.in + x.out && x.usd === undefined && !priced(x.model)) bare.set(familyOf(x.model), x.model);
      return { plan: d.plan, plans: PLANS, own: d.own, limits: l, weekDay: d.weekDay, atLimit: d.atLimit, free: d.free, card: await card().catch(() => false), pass: d.pass > at ? d.pass : 0, held: h, working: [...work.values()].map((w) => ({ kind: w.kind, name: w.name, at: w.at })),
        five: { ...(d.five ?? { cpu: 0, gpu: 0 }), ends: d.five ? d.five.at + FIVE : undefined, ...{ spent: sum(d.five ? d.five.at : Infinity) } }, week: { ...(d.week ?? { cpu: 0, gpu: 0 }), ends: weekEnd(), spent: sum(d.week ? d.week.at : Infinity) }, all,
        credits: d.credits, offer: d.offer, compare: d.compare, unpriced: [...bare].map(([family, name]) => ({ family, name })), prices: { at: prices.at, source: prices.source, count: Object.keys(prices.models).length }, list: d.list.slice(-300).reverse() };
    },
    async priceList() { await read(); await renew(!prices.at); return { at: prices.at, source: prices.source, list: Object.entries(prices.models).map(([id, l]) => { const s = [...l].sort((a, b) => a.in + a.out - b.in - b.out); return { id, ...(d.offer === 'dearest' ? s.at(-1) : s[0]) }; }) }; },
    async set(o = {}) {
      await read();
      if (o.plan !== undefined && (o.plan === '' || o.plan === 'own' || Object.hasOwn(PLANS, o.plan))) d.plan = o.plan;
      if (o.own) d.own = limitsIn(o.own, d.own);
      if (o.weekDay === 'use' || (Number.isInteger(o.weekDay) && o.weekDay >= 0 && o.weekDay < 7)) { if (o.weekDay !== d.weekDay) { const used = d.week; d.weekDay = o.weekDay; d.week = null; turn(); if (used && d.week) Object.assign(d.week, { cpu: used.cpu, gpu: used.gpu }); else if (used) d.week = { ...used }; } }
      if (['finish', 'cut'].includes(o.atLimit)) d.atLimit = o.atLimit; if (typeof o.free === 'boolean') d.free = o.free; if (['cheapest', 'dearest'].includes(o.offer)) d.offer = o.offer;
      if (o.compare && typeof o.compare.family === 'string') { if (o.compare.id && prices.models[o.compare.id]) d.compare[o.compare.family] = o.compare.id; else delete d.compare[o.compare.family]; }
      if (o.credits) { if (typeof o.credits.on === 'boolean') d.credits.on = o.credits.on; if (typeof o.credits.over === 'boolean') d.credits.over = o.credits.over; }
      await save(); return api.now();
    },
    /** Puts play money in, or sets how much there is. */
    async top({ usd, to } = {}) { await read(); const n = Number(to ?? usd); if (!Number.isFinite(n) || n < 0 || n > 1e6) throw new Error('Give an amount from 0 to 1,000,000.'); d.credits.on = true; d.credits.balance = to === undefined ? d.credits.balance + n : n; d.credits.tops = [...d.credits.tops, { at: now(), usd: n, ...(to === undefined ? {} : { set: true }) }].slice(-500); await save(); return api.now(); },
    /** A few minutes more, once, because it is the person's own limit. */
    async pass(mins = 15) { await read(); d.pass = now() + Math.min(120, Math.max(1, Number(mins) || 15)) * 60_000; told = ''; await save(); return api.now(); },
    async clear() { await read(); Object.assign(d, { five: null, week: null, pass: 0, list: [], older: empty().older }); await save(); return api.now(); },
    /** Looks whether servers of this app work for programs that did not ask here, and counts that too. */
    async look() { await read(); if (now() - seenAt < tick) return; seenAt = now(); const b = await busy().catch(() => false), mine = [...work.entries()].find(([, w]) => w.kind === 'server'); if (b && !work.size) { const t = await api.enter({ kind: 'server', name: b.name, model: b.name, begun: true }); outside = t; } else if (!b && mine && outside) { const t = outside; outside = undefined; await t.done(); } else if (b && mine && held()) await rest(); },
    async stop() { clearInterval(timer); timer = undefined; load.stop(); if (work.size) await count(); await save(); },
  };
  let outside;
  return api;
}
