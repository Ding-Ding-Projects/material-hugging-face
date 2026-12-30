// The agents' own accounts, tool servers, plug-ins and the sandbox of Windows, asked and changed
// through the maker's own program. A sign-in happens in the browser or in that program: this app hands
// a typed key straight on and keeps none of it.
import { homedir } from 'node:os';
import { openServer as openCodex } from './codex.mjs';
import { openServer as openOther } from './opencode.mjs';

const REST = 120_000, web = (u) => { try { return ['https:', 'http:'].includes(new URL(u).protocol) ? u : undefined; } catch { return undefined; } };

export function createAccounts({ agents, env = process.env, home = homedir(), version = '0', browse = () => {}, askKey, tell = () => {}, rest = REST }) {
  const open = new Map(), jobs = new Map();
  const program = async (id) => { const l = await agents.look(id); if (!l.program) throw Object.assign(new Error(`${l.name} is not on this computer yet.`), { needs: 'agent', tool: id }); return l.program; };
  /** One helper for each agent and folder. It goes when nobody asked it for a while. */
  async function server(id, folder = home) {
    const key = `${id} ${folder}`; let s = open.get(key); if (s && (await s.ready.then((r) => r.over(), () => true))) { open.delete(key); s = undefined; }
    if (!s) { const p = program(id); s = { ready: p.then((program) => (id === 'codex' ? openCodex({ program, cwd: folder, env, version, heard: (m, o) => heard(m, o) }) : openOther({ program, cwd: folder, env }))) }; open.set(key, s); s.ready.catch(() => open.delete(key)); }
    clearTimeout(s.timer); s.timer = setTimeout(() => { if ([...jobs.values()].some((j) => j.state === 'waiting' && j.id === id)) return; open.delete(key); void s.ready.then((r) => r.end(), () => {}); }, rest); s.timer.unref?.(); return s.ready;
  }
  const quit = async (id) => { for (const [k, s] of open) if (!id || k.startsWith(`${id} `)) { open.delete(k); clearTimeout(s.timer); await s.ready.then((r) => r.end(), () => {}); } };
  const job = (id, o) => { const j = { state: 'waiting', id, ...o }; jobs.set(id, j); tell(id); return j; }, over = (id, state, error) => { const j = jobs.get(id); if (j?.state === 'waiting') { Object.assign(j, { state, error }); tell(id); } };
  function heard(m, o) {
    if (m === 'account/login/completed') over('codex', o.success ? 'done' : 'failed', o.error ?? undefined);
    if (m === 'mcpServer/oauthLogin/completed') over('codex', o.success ? 'done' : 'failed', o.error ?? undefined);
    if (m === 'windowsSandbox/setupCompleted') over('codex', o.success ? 'done' : 'failed', o.error ?? undefined);
  }
  const go = (url) => { const u = web(url); if (!u) throw new Error('That sign-in gave no address that can be opened.'); browse(u); return u; };
  const shown = (id) => { const j = jobs.get(id); return j && { state: j.state, what: j.what, name: j.name, code: j.code, needs: j.needs, words: j.words, url: j.url, error: j.error }; };

  async function look({ id }) {
    const s = await server(id);
    if (id === 'codex') {
      const a = await s.call('account/read', { refreshToken: false }), acc = a.account, limits = acc?.type === 'chatgpt' ? await s.call('account/rateLimits/read').catch(() => undefined) : undefined, w = (x) => x && { used: x.usedPercent, minutes: x.windowDurationMins, resets: x.resetsAt && x.resetsAt * 1000 };
      return { job: shown(id), account: acc && { type: acc.type, email: acc.email, plan: acc.planType, place: acc.workspaceName }, needed: a.requiresOpenaiAuth, limits: limits && { first: w(limits.rateLimits.primary), second: w(limits.rateLimits.secondary) }, ways: [{ way: 'chatgpt' }, { way: 'code' }, { way: 'key' }] };
    }
    const [p, ways] = await Promise.all([s.call('GET', '/provider'), s.call('GET', '/provider/auth').catch(() => ({}))]);
    return { job: shown(id), connected: p.connected, providers: p.all.map((x) => ({ id: x.id, name: x.name, models: Object.keys(x.models ?? {}).length, key: x.env?.[0], from: x.source, ways: ways[x.id] ?? [{ type: 'api', label: 'API key' }] })) };
  }
  async function signIn({ id, way, provider, method, inputs, yue }) {
    if (jobs.get(id)?.state === 'waiting') await stop({ id }); const s = await server(id);
    if (id === 'codex') {
      if (way === 'key') { await askKey({ yue, name: 'OpenAI', submit: (key) => s.call('account/login/start', { type: 'apiKey', apiKey: key }) }); await quit(id); return look({ id }); }
      const r = await s.call('account/login/start', way === 'code' ? { type: 'chatgptDeviceCode' } : { type: 'chatgpt' }), j = job(id, { what: 'account', login: r.loginId, code: r.userCode }); j.url = go(r.authUrl ?? r.verificationUrl); return { job: shown(id) };
    }
    const l = (await s.call('GET', '/provider/auth').catch(() => ({})))[provider] ?? [], m = l[method]; if (typeof provider !== 'string' || !/^[\w.@/-]{1,100}$/.test(provider)) throw new Error('That provider is not known.');
    const where = `/provider/${encodeURIComponent(provider)}/oauth`;
    if (!m || m.type === 'api') { await askKey({ yue, name: provider, submit: (key) => s.call('PUT', `/auth/${encodeURIComponent(provider)}`, { type: 'api', key, ...(inputs && Object.keys(inputs).length ? { metadata: inputs } : {}) }) }); await quit(id); return look({ id }); }
    const r = await s.call('POST', `${where}/authorize`, { method, ...(inputs ? { inputs } : {}) }), j = job(id, { what: 'account', name: provider, words: r.instructions, needs: r.method === 'code' ? 'code' : undefined }); j.url = go(r.url);
    j.finish = async (code) => { try { await s.call('POST', `${where}/callback`, { method, ...(code ? { code } : {}) }, { ms: 15 * 60_000 }); over(id, 'done'); await quit(id); } catch (e) { over(id, 'failed', e.message); } };
    if (r.method === 'auto') void j.finish(); return { job: shown(id) };
  }
  /** A one-time code of a sign-in is typed in the window for keys as well. */
  async function code({ id, yue }) { const j = jobs.get(id); if (j?.state !== 'waiting' || j.needs !== 'code') throw new Error('No sign-in waits for a code.'); await askKey({ yue, name: j.name, once: true, submit: (c) => j.finish(c) }); return { job: shown(id) }; }
  async function stop({ id }) { const j = jobs.get(id); if (j?.state === 'waiting') { if (j.login) await (await server(id)).call('account/login/cancel', { loginId: j.login }).catch(() => {}); over(id, 'stopped'); await quit(id); } return {}; }
  async function signOut({ id, provider }) { const s = await server(id); if (id === 'codex') await s.call('account/logout'); else await s.call('DELETE', `/auth/${encodeURIComponent(provider)}`); jobs.delete(id); await quit(id); return {}; }

  /** The tool servers as the agent sees them right now. Asking starts them. */
  async function servers({ id, folder }) {
    const s = await server(id, folder);
    if (id === 'codex') { const l = []; let cursor; do { const r = await s.call('mcpServerStatus/list', { cursor, limit: 50 }); l.push(...r.data); cursor = r.nextCursor; } while (cursor && l.length < 500); return { list: l.map((x) => ({ name: x.name, state: x.runtimeStatus === 'authenticationRequired' || x.authStatus === 'notLoggedIn' ? 'sign-in' : x.toolsError || x.runtimeStatus === 'failed' ? 'failed' : x.runtimeStatus === 'disabled' ? 'off' : 'on', error: x.toolsError ?? undefined, tools: Object.values(x.tools ?? {}).map((t) => ({ name: t.name, about: t.description })), own: x.authStatus === 'oAuth' })) }; }
    const r = await s.call('GET', '/mcp', undefined, { ms: 120_000 }), named = { connected: 'on', disabled: 'off', failed: 'failed', needs_auth: 'sign-in', needs_client_registration: 'failed' }; return { list: Object.entries(r).map(([name, x]) => ({ name, state: named[x.status] ?? 'failed', error: x.error, tools: undefined })) };
  }
  async function serverIn({ id, name, folder }) {
    const s = await server(id, folder); if (typeof name !== 'string') throw new Error('That tool server is not known.');
    if (id === 'codex') { const r = await s.call('mcpServer/oauth/login', { name }), j = job(id, { what: 'server', name }); j.url = go(r.authorizationUrl); return { job: shown(id) }; }
    job(id, { what: 'server', name }); void s.call('POST', `/mcp/${encodeURIComponent(name)}/auth/authenticate`, {}, { ms: 10 * 60_000 }).then((r) => over(id, r.status === 'connected' ? 'done' : 'failed', r.error), (e) => over(id, 'failed', e.message)); return { job: shown(id) };
  }

  async function plugins({ folder }) { const r = await (await server('codex', folder)).call('plugin/list', folder ? { cwds: [folder] } : {}); return { markets: r.marketplaces.map((m) => ({ name: m.name, title: m.interface?.displayName ?? m.name, path: m.path, list: m.plugins.map((p) => ({ id: p.id, name: p.name, title: p.interface?.displayName ?? p.name, about: p.interface?.shortDescription ?? '', by: p.interface?.developerName ?? undefined, site: web(p.interface?.websiteUrl), terms: web(p.interface?.termsOfServiceUrl), privacy: web(p.interface?.privacyPolicyUrl), can: p.interface?.capabilities ?? [], from: p.source.type, on: p.enabled, here: p.installed, version: p.version })) })), errors: r.marketplaceLoadErrors.map((e) => e.message ?? String(e.error ?? '')) }; }
  async function pluginSet({ plugin, market, name, on }) { const s = await server('codex'); if (on === false) await s.call('plugin/uninstall', { pluginId: plugin }); else await s.call('plugin/install', { pluginName: name, ...(market?.path ? { marketplacePath: market.path } : { remoteMarketplaceName: market?.name }) }); return plugins({}); }
  const hooks = async ({ folder }) => ({ list: (await (await server('codex', folder)).call('hooks/list', { cwds: [folder ?? home] })).data.flatMap((e) => (e.hooks ?? []).map((h) => ({ key: h.key, when: h.eventName, line: h.command ?? h.tool ?? h.handlerType, from: h.sourcePath, on: h.enabled, trust: h.trustStatus }))) });

  async function sandbox({ setup }) {
    if (process.platform !== 'win32') return { state: 'ready' }; const s = await server('codex');
    if (setup) { job('codex', { what: 'sandbox' }); await s.call('windowsSandbox/setupStart', { mode: setup === 'elevated' ? 'elevated' : 'unelevated' }).catch((e) => { over('codex', 'failed', e.message); throw e; }); return { state: 'working', job: shown('codex') }; }
    return { state: (await s.call('windowsSandbox/readiness')).status, job: shown('codex') };
  }
  return { look, signIn, code, stop, signOut, servers, serverIn, plugins, pluginSet, hooks, sandbox, job: shown, quit, close: () => quit() };
}
