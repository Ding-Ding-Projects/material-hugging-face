// The one place that talks to Hugging Face. It adds the token of the account in use, only for
// Hugging Face's own addresses, and turns every failure into words a person can act on.
import { build, nextPage, Refused } from './request.mjs';

const LIMIT = 64 * 1024 * 1024;

export const isLocal = (url) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname); } catch { return false; } };
/** A token may travel over https, or stay on this computer. */
export const tokenAllowed = (url) => { try { return new URL(url).protocol === 'https:' || isLocal(url); } catch { return false; } };

const WORDS = {
  GatedRepo: ['Its owner asks for permission first. Open its page on huggingface.co, accept the terms there, then try again.', 'terms'],
  RepoNotFound: ['No repository has that name, or it is private and the account in use may not see it.', 'access'],
  RevisionNotFound: ['That branch, tag or commit does not exist in this repository.'],
  EntryNotFound: ['That file does not exist in this repository.'],
  DisabledRepo: ['Hugging Face has switched this repository off.'],
};

export function explain(status, code, said, after = 0) {
  const own = typeof said === 'string' && said.trim() ? said.trim().slice(0, 2000) : '';
  if (WORDS[code]) return { error: `${WORDS[code][0]}${own ? ` (${own})` : ''}`, needs: WORDS[code][1] };
  if (status === 401) return { error: own || 'This needs an account. Add your Hugging Face token on the Account page.', needs: 'token' };
  if (status === 402) return { error: own || 'The credits of this account are used up.', needs: 'access' };
  if (status === 403) return { error: own || 'The token of the account in use does not allow this. Give it that permission on huggingface.co, or use another token.', needs: 'access' };
  if (status === 404) return { error: own || 'Nothing was found at that address.' };
  if (status === 429) return { error: `Hugging Face asked to slow down. ${after ? `Try again in ${after < 100 ? `${after} seconds` : `${Math.ceil(after / 60)} minutes`}.` : 'Wait a little, then try again.'} Signing in raises the limit.` };
  if (status >= 500) return { error: `Hugging Face had a problem of its own (${status}).${own ? ` It said: ${own}` : ''}` };
  return { error: own || `Hugging Face answered with status ${status}.` };
}

export function errorText(data) {
  const e = data?.error ?? data?.message ?? data?.detail;
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object') return typeof e.message === 'string' ? e.message : JSON.stringify(e);
  return '';
}

async function readLimited(res, limit = LIMIT) {
  const parts = [];
  let size = 0;
  if (res.body) for await (const chunk of res.body) {
    size += chunk.length;
    if (size > limit) throw new Refused(`The answer is larger than ${Math.round(limit / 1048576)} MB.`);
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

/** What the RateLimit headers say: which kind of request, how many are left, and when it starts again. */
export function readLimit(now, policy) {
  const kind = /"([^"]+)"/.exec(now ?? '')?.[1], n = (text, k) => { const m = new RegExp(`(?:^|;)\\s*${k}=(\\d+)`).exec(text ?? ''); return m ? Number(m[1]) : undefined; };
  const left = n(now, 'r'), reset = n(now, 't');
  return kind && left !== undefined && reset !== undefined ? { kind, left, reset, total: n(policy, 'q'), window: n(policy, 'w') } : undefined;
}

const wait = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true }); });

export function createClient({ hosts, token = () => null, fetch: send = fetch, agent = 'material-hugging-face', timeout = () => 60_000, offline = () => false }) {
  const limits = new Map();
  /** Adds the token when the address may have it. Used for every request, downloads included. */
  function headers(url, extra = {}, { auth = true } = {}) {
    const h = { 'user-agent': agent, ...extra };
    const t = auth && tokenAllowed(url) ? token() : null;
    if (t && Object.values(hosts()).some((b) => { try { return new URL(b).origin === new URL(url).origin; } catch { return false; } })) h.authorization = `Bearer ${t}`;
    return h;
  }

  async function raw(url, { method = 'GET', body, headers: extra, signal, auth, ms, duplex } = {}) {
    if (offline()) throw new Refused('Offline mode is on, so nothing is asked over the network. Turn it off in Configuration.', 'offline');
    const stop = new AbortController();
    const timer = ms === 0 ? undefined : setTimeout(() => stop.abort(new Error('timeout')), ms ?? timeout());
    signal?.addEventListener('abort', () => stop.abort(signal.reason), { once: true });
    try { return await send(url, { method, body, headers: headers(url, extra, { auth }), signal: stop.signal, redirect: 'follow', ...(duplex ? { duplex } : {}) }).then((res) => { const l = readLimit(res.headers.get('ratelimit'), res.headers.get('ratelimit-policy')); if (l) limits.set(l.kind, { ...l, until: Date.now() + l.reset * 1000 }); return res; }); }
    finally { clearTimeout(timer); }
  }

  /** Sends one built request and answers with data or with a plain reason, never by throwing. */
  async function request(r, { signal, limit } = {}) {
    const started = Date.now();
    try {
      const go = () => raw(r.url, { method: r.method, signal, body: r.body === undefined ? undefined : typeof r.body === 'string' ? r.body : JSON.stringify(r.body), headers: { accept: r.as === 'text' ? 'text/plain, */*' : 'application/json', ...(r.body === undefined ? {} : { 'content-type': r.type ?? 'application/json' }), ...r.headers } });
      let res = await go();
      const after = Number(res.headers.get('retry-after')) || 0;
      // Asking again is only safe for requests that change nothing, and only when the wait is short.
      if (r.method === 'GET' && [429, 502, 503, 504].includes(res.status) && after <= 5) { await wait((after || 1) * 1000, signal); res = await go(); }
      const buffer = await readLimited(res, limit);
      const text = buffer.toString('utf8');
      let data = text;
      if (r.as !== 'text' || !res.ok) { try { data = text ? JSON.parse(text) : null; } catch { data = text; } }
      const base = { status: res.status, ms: Date.now() - started, requestId: res.headers.get('x-request-id') ?? undefined, url: r.url };
      if (!res.ok) {
        const code = res.headers.get('x-error-code') ?? undefined;
        const slow = Number(res.headers.get('retry-after')) || (res.status === 429 ? readLimit(res.headers.get('ratelimit'))?.reset : 0) || 0;
        const said = res.headers.get('x-error-message') || errorText(data) || (typeof data === 'string' && !/^\s*</.test(data) ? data : '');
        return { ok: false, ...base, code, retryAfter: slow || undefined, ...explain(res.status, code, said, slow) };
      }
      const total = Number(res.headers.get('x-total-count'));
      return { ok: true, ...base, data, next: nextPage(res.headers.get('link'), r.url), total: Number.isFinite(total) && total > 0 ? total : undefined };
    } catch (e) {
      return { ok: false, status: 0, ms: Date.now() - started, url: r.url, ...failure(e) };
    }
  }

  return {
    raw, request, headers,
    /** The limits as last heard. One whose time has passed is full again. */
    limits: () => [...limits.values()].map((l) => (l.until < Date.now() ? { ...l, left: l.total ?? l.left, until: 0 } : l)),
    forgetLimits: () => limits.clear(),
    call: async (op, values, o) => {
      try { return await request(build(op, values, hosts()), o); }
      catch (e) { if (e instanceof Refused) return { ok: false, status: 0, error: e.message, ms: 0 }; throw e; }
    },
    /** A further page. Only addresses on the Hugging Face hosts in use are followed. */
    page: (url, as) => {
      const origins = Object.values(hosts()).map((b) => new URL(b).origin);
      let ok = false;
      try { ok = origins.includes(new URL(url).origin); } catch { /* not an address */ }
      return ok ? request({ url, method: 'GET', as: as === 'text' ? 'text' : 'json' }) : Promise.resolve({ ok: false, status: 0, ms: 0, error: 'That address is not one of Hugging Face.' });
    },
  };
}

export function failure(e) {
  if (e instanceof Refused) return { error: e.message, ...(e.needs ? { needs: e.needs } : {}) };
  const text = `${e?.message ?? e} ${e?.cause?.code ?? ''} ${e?.cause?.message ?? ''}`;
  if (/timeout/i.test(text)) return { error: 'Hugging Face did not answer in time.', needs: 'network' };
  if (e?.name === 'AbortError' || /aborted/i.test(text)) return { error: 'Stopped.', stopped: true };
  if (/ENOTFOUND|EAI_AGAIN|NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|ECONNREFUSED|CONNECTION_REFUSED|ENETUNREACH|fetch failed|ERR_/i.test(text)) return { error: `Hugging Face could not be reached. Check the internet connection. (${(e?.cause?.code ?? e?.message ?? '').toString().slice(0, 120)})`, needs: 'network' };
  return { error: String(e?.message ?? e).slice(0, 500) };
}
