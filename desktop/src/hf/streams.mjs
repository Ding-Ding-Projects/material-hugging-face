// Answers that arrive piece by piece: chat replies, and the logs and numbers of jobs and Spaces.
// Each has an id, so the page can stop one and leave the others alone.
import { Refused } from './request.mjs';
import { explain, errorText, failure, isLocal } from './client.mjs';

/** Splits a stream of server-sent events into { event, data }. */
export async function* events(body) {
  const decoder = new TextDecoder();
  let rest = '';
  let event = '', data = [];
  for await (const chunk of body) {
    rest += decoder.decode(chunk, { stream: true });
    const lines = rest.split(/\r\n|\n|\r(?!$)/);
    rest = lines.pop();
    for (const line of lines) {
      if (line === '') { if (data.length) yield { event: event || 'message', data: data.join('\n') }; event = ''; data = []; continue; }
      if (line.startsWith(':')) continue;
      const at = line.indexOf(':');
      const field = at < 0 ? line : line.slice(0, at);
      const value = at < 0 ? '' : line.slice(at + 1).replace(/^ /, '');
      if (field === 'data') data.push(value);
      else if (field === 'event') event = value;
    }
  }
  if (rest.startsWith('data:')) data.push(rest.slice(5).replace(/^ /, ''));
  if (data.length) yield { event: event || 'message', data: data.join('\n') };
}

/** Joins the pieces of a chat reply into one message, tool calls included. */
export function createReply() {
  const m = { content: '', reasoning: '', tools: [], finish: null, usage: null, model: null, provider: null };
  return {
    message: m,
    /** Takes one chunk and answers with what is new in it. */
    add(chunk) {
      if (chunk.usage) m.usage = chunk.usage;
      if (chunk.model) m.model = chunk.model;
      if (chunk.provider) m.provider = chunk.provider;
      const c = chunk.choices?.[0];
      if (!c) return {};
      if (c.finish_reason) m.finish = c.finish_reason;
      const d = c.delta ?? c.message ?? {};
      const text = typeof d.content === 'string' ? d.content : '';
      const thought = d.reasoning_content ?? d.reasoning ?? '';
      m.content += text;
      if (typeof thought === 'string') m.reasoning += thought;
      for (const t of d.tool_calls ?? []) {
        const at = t.index ?? m.tools.length;
        const mine = (m.tools[at] ??= { id: '', name: '', arguments: '' });
        if (t.id) mine.id = t.id;
        if (t.function?.name) mine.name += t.function.name;
        if (t.function?.arguments) mine.arguments += typeof t.function.arguments === 'string' ? t.function.arguments : JSON.stringify(t.function.arguments);
      }
      return { text, thought: typeof thought === 'string' ? thought : '' };
    },
  };
}

const PARAMS = ['temperature', 'top_p', 'max_tokens', 'stop', 'seed', 'frequency_penalty', 'presence_penalty', 'reasoning_effort', 'response_format', 'tools', 'tool_choice', 'logprobs', 'top_logprobs'];

/** Where a chat goes: Inference Providers, or a server the person named (an endpoint or this computer). */
export function chatTarget(request, config) {
  if (request.server) {
    let u;
    try { u = new URL(request.server); } catch { throw new Refused('The address of the server is not complete.'); }
    if (u.username || u.password || (u.protocol !== 'https:' && !isLocal(u.href))) throw new Refused('A server on another computer must use https://.');
    // The token goes only to Hugging Face's own Inference Endpoints.
    return { url: `${u.href.replace(/\/+$/, '').replace(/\/v1$/, '')}/v1/chat/completions`, token: /\.endpoints\.huggingface\.cloud$/.test(u.hostname), headers: {} };
  }
  const bill = config.billTo();
  return { url: `${config.hosts().router.replace(/\/+$/, '')}/v1/chat/completions`, token: true, headers: bill ? { 'x-hf-bill-to': bill } : {} };
}

export function chatBody(request) {
  if (!request.model || typeof request.model !== 'string') throw new Refused('Choose a model first.');
  if (!Array.isArray(request.messages) || !request.messages.length) throw new Refused('There is no message to send.');
  const body = { model: request.model, messages: request.messages, stream: true, stream_options: { include_usage: true } };
  for (const k of PARAMS) { const v = request.params?.[k]; if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) body[k] = v; }
  return body;
}

/** A server on this computer, whose work wears this computer. */
const onThisOne = (server) => { try { return /^(127(\.\d+){3}|localhost|\[::1\])$/.test(new URL(server).hostname); } catch { return false; } };

/** `plan` holds back work of this computer when the person's own limit is reached, and counts it otherwise. */
export function createStreams({ client, config, token, emit, keyFor, plan }) {
  const open = new Map();
  let next = 1;

  function start(work) {
    const id = next++;
    const stop = new AbortController();
    open.set(id, stop);
    const say = (e) => emit({ id, ...e });
    // The caller learns the id before the first event can arrive.
    setTimeout(async () => {
      try { await work(say, stop.signal, () => stop.abort(new Error('the limit of the plan'))); }
      catch (e) { say({ type: 'end', ok: false, ...(stop.signal.aborted ? { error: 'Stopped.', stopped: true, ...(stop.signal.reason?.message === 'the limit of the plan' ? { held: { why: 'limit' } } : {}) } : failure(e)) }); }
      finally { open.delete(id); }
    }, 0);
    return { ok: true, id };
  }

  async function refused(res) {
    const text = await res.text().catch(() => '');
    let data; try { data = JSON.parse(text); } catch { data = null; }
    return { type: 'end', ok: false, status: res.status, ...explain(res.status, res.headers.get('x-error-code'), errorText(data) || (/^\s*</.test(text) ? '' : text)) };
  }

  return {
    chat(request) {
      let target, body;
      try { target = chatTarget(request, config); body = chatBody(request); } catch (e) { return { ok: false, error: e.message }; }
      if (!request.server && !token()) return { ok: false, error: 'Chat through Hugging Face needs an account. Add your token on the Account page.', needs: 'token' };
      return start(async (say, signal, cut) => {
        const sent = Date.now();
        let first = 0;
        const pass = plan && request.server && onThisOne(request.server) ? await plan.enter({ kind: 'chat', name: request.model, model: request.repo ?? request.model, stop: cut }) : undefined;
        if (pass && !pass.ok) { say({ type: 'end', ok: false, error: pass.error, needs: 'plan', held: pass.held }); return; }
        let reply; try {
        const headers = { 'content-type': 'application/json', accept: 'text/event-stream', ...target.headers };
        if (target.token && token()) headers.authorization = `Bearer ${token()}`;
        const key = request.server && keyFor?.(request.server); // a server this app started with a key of its own
        if (key) headers.authorization = `Bearer ${key}`;
        const res = await client.raw(target.url, { method: 'POST', body: JSON.stringify(body), headers, signal, auth: false, ms: 120_000 });
        if (!res.ok) { say(await refused(res)); return; }
        reply = createReply();
        const provider = res.headers.get('x-inference-provider') ?? undefined;
        if (provider) reply.message.provider = provider;
        if (/application\/json/.test(res.headers.get('content-type') ?? '')) {
          // A server that does not stream answers in one piece.
          const piece = reply.add(await res.json());
          say({ type: 'delta', ...piece });
        } else {
          for await (const e of events(res.body)) {
            if (e.data === '[DONE]') break;
            let chunk; try { chunk = JSON.parse(e.data); } catch { continue; }
            if (chunk.error || e.event === 'error') { say({ type: 'end', ok: false, partial: true, message: reply.message, error: errorText(chunk) || 'The model stopped with an error.' }); return; }
            const piece = reply.add(chunk);
            if (piece.text || piece.thought) { first ||= Date.now(); say({ type: 'delta', ...piece }); }
          }
        }
        say({ type: 'end', ok: true, message: reply.message, first: first ? first - sent : undefined, ms: Date.now() - sent });
        } finally { if (pass) { const m = reply?.message, u = m?.usage; void pass.done({ in: u?.prompt_tokens ?? u?.in, out: u?.completion_tokens ?? u?.out ?? Math.ceil(((m?.content ?? '') + (m?.reasoning ?? '')).length / 4) }); } }
      });
    },
    /** kind: job-logs, job-metrics, space-run or space-build. */
    follow({ kind, namespace = 'me', id, repo, tail }) {
      const hub = config.hosts().hub.replace(/\/+$/, '');
      const safe = (s) => /^[\w.-]{1,100}$/.test(String(s ?? ''));
      let url;
      if ((kind === 'job-logs' || kind === 'job-metrics') && safe(namespace) && safe(id)) url = `${hub}/api/jobs/${namespace}/${id}/${kind.slice(4)}${tail ? `?tail=${Number(tail) || 200}` : ''}`;
      else if ((kind === 'space-run' || kind === 'space-build') && /^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) url = `${hub}/api/spaces/${repo}/logs/${kind.slice(6)}`;
      else return { ok: false, error: 'That cannot be followed.' };
      return start(async (say, signal) => {
        const res = await client.raw(url, { headers: { accept: 'text/event-stream' }, signal, ms: 30_000 });
        if (!res.ok) { say(await refused(res)); return; }
        let batch = [], last = 0;
        const flush = () => { if (batch.length) say({ type: 'lines', lines: batch }); batch = []; last = Date.now(); };
        for await (const e of events(res.body)) {
          let d; try { d = JSON.parse(e.data); } catch { d = { data: e.data }; }
          batch.push(d);
          if (batch.length >= 200 || Date.now() - last > 200) flush(); else if (batch.length === 1) setTimeout(flush, 220);
        }
        flush();
        say({ type: 'end', ok: true });
      });
    },
    stop(id) { open.get(id)?.abort(new Error('stopped')); return { ok: true }; },
    stopAll() { for (const s of open.values()) s.abort(new Error('closing')); },
  };
}
