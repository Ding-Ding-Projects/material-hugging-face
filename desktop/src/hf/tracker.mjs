// Reads the curves of a training run from Trackio, Hugging Face's own tracker: a Space of its own
// or one running on this computer. It only reads, and only through the names below.
import { failure } from './client.mjs';

const NAMES = new Set(['get_all_projects', 'get_runs_for_project', 'get_run_configs', 'get_logs_batch', 'get_system_logs_batch', 'get_alerts']);
export const spaceHost = (id) => `https://${id.toLowerCase().replace(/[/._]/g, '-').replace(/-+/g, '-')}.hf.space`;
/** The address a tracker lives at, from "owner/space" or an address on this computer. */
export function trackerAt(at) {
  const s = String(at ?? '').trim();
  if (/^[\w.-]+\/[\w.-]+$/.test(s)) return { base: spaceHost(s), away: true, owner: s.split('/')[0] };
  let u; try { u = new URL(s); } catch { throw new Error('Write owner/space, or an address on this computer.'); }
  if (u.protocol === 'https:' && u.hostname.endsWith('.hf.space')) return { base: u.origin, away: true };
  if (/^https?:$/.test(u.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return { base: u.origin, away: false };
  throw new Error('Write owner/space, or an address on this computer.');
}

export function createTracker({ fetch: send = fetch, token, mine = () => false }) {
  return async ({ at, name, body }) => {
    try {
      if (!NAMES.has(name)) throw new Error('That is not something to read.');
      // The people behind a Space can read what is sent to it, so the token goes only to your own.
      const { base, away, owner } = trackerAt(at), t = owner && mine(owner) ? token() : undefined, headers = { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) };
      const res = await send(`${base}/api/${name}`, { method: 'POST', headers, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(90_000), redirect: 'error' });
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { /* not a tracker */ }
      if (res.ok && data && 'data' in data) return { ok: true, data: data.data };
      if (away && [404, 503].includes(res.status) && !data) return { ok: false, status: res.status, error: 'The Space is asleep, still starting, or not there. Open it once and try again.' };
      return { ok: false, status: res.status, error: data?.error ? String(data.error).slice(0, 400) : 'This is not a Trackio dashboard, or one too old to be read here.' };
    } catch (e) { return { ok: false, status: 0, ...(e.message?.startsWith('Write ') || e.message?.startsWith('That ') ? { error: e.message } : failure(e)) }; }
  };
}
