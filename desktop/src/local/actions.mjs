// One place that turns an action of the app's own tools into work.
import { runExtensions } from './extensions.mjs';
import { runApi } from './api-send.mjs';
import { runOllama } from './ollama.mjs';
import { llama } from './llama.mjs';
import { runConvert } from './convert.mjs';
import { runSessions } from './agent-sessions.mjs';
import { runSites } from './sites.mjs';
import { amazon } from './amazon.mjs';
import { links } from './links.mjs';
import { createReady } from './ready.mjs';
import { bring } from './bring.mjs';
import { hostMinecraft } from './minecraft/manager.mjs';

let token, hugging;
/** The Hugging Face side: the models on this computer come from its downloads. */
export const setHub = (h) => { hugging = h; };
const ready = createReady({ ollama: runOllama, llama, hub: () => hugging });
/** Where the account's token is read when a person lets a site of theirs use it. */
export const setToken = (f) => { token = f; };

/** Programs this app brings along: found again at the start, and shown while one is fetched. */
export const startBringing = (changed) => { bring().ready(); bring().watch(changed); return (id) => bring().need(id); };
/** Connections of other desktop apps. hub() says where Hugging Face answers and with which token. */
export const startLinks = (hub) => { void links({ hub }).resume(); };
export const linksConnected = () => links().connected();
export const stopLinks = () => links().stop();

export async function runAction(op) {
  const kind = typeof op?.op === 'string' ? op.op.split('-')[0] : '';
  if (kind === 'api') return runApi(op);
  if (kind === 'ollama') return runOllama(op);
  if (kind === 'here') return ready.run(op);
  if (kind === 'llama') return llama().run(op);
  if (kind === 'ext') return runExtensions(op);
  if (kind === 'trace') return runSessions(op);
  if (kind === 'conv') return runConvert(op);
  if (kind === 'site') return runSites(op, { token });
  if (kind === 'aws') return amazon({ token: () => token?.() }).run(op);
  if (kind === 'link') return links().run(op);
  if (kind === 'mc') return hostMinecraft().action(op);
  return { ok: false, output: '', error: 'That action is not allowed.' };
}
/** The model servers this app started: the chat finds them, and they end with the app. */
export const ownServers = { servers: () => llama().servers(), keyFor: (url) => llama().keyFor(url), stopAll: () => llama().stopAll() };
/** Daily restarts and backups run while the app does; every running server is asked to stop with it. */
export const startGameSchedules = () => hostMinecraft().startSchedules();
export const stopGameServers = () => hostMinecraft().shutdown();
export const gameServersRunning = () => hostMinecraft().running();
