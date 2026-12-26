// One place that turns an action of the app's own tools into work.
import { runExtensions } from './extensions.mjs';
import { runApi } from './api-send.mjs';
import { runOllama } from './ollama.mjs';
import { runConvert } from './convert.mjs';
import { hostMinecraft } from './minecraft/manager.mjs';

export async function runAction(op) {
  const kind = typeof op?.op === 'string' ? op.op.split('-')[0] : '';
  if (kind === 'api') return runApi(op);
  if (kind === 'ollama') return runOllama(op);
  if (kind === 'ext') return runExtensions(op);
  if (kind === 'conv') return runConvert(op);
  if (kind === 'mc') return hostMinecraft().action(op);
  return { ok: false, output: '', error: 'That action is not allowed.' };
}
/** Daily restarts and backups run while the app does; every running server is asked to stop with it. */
export const startGameSchedules = () => hostMinecraft().startSchedules();
export const stopGameServers = () => hostMinecraft().shutdown();
export const gameServersRunning = () => hostMinecraft().running();
