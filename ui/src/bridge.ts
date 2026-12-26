// The app's own local tools (web requests, Ollama, extensions, game servers) run in the main
// process of the desktop app. This is the one door to them. In a plain browser there is no door,
// and the controls say so.
import { reported } from './motion/events';
import { reportAnswer } from './personal/drumroll';
import { jobs } from './jobs';

export type BridgeOp = { op: `ext-${string}` | `api-${string}` | `ollama-${string}` | `llama-${string}` | `mc-${string}` | `conv-${string}` | `site-${string}`; [k: string]: unknown };
export interface BridgeResult { ok: boolean; output: string; error?: string; errorZh?: string; changed?: boolean; data?: Uint8Array }

interface DesktopBridge { run(op: BridgeOp): Promise<BridgeResult> }
const desktop = (): DesktopBridge | undefined => (globalThis as any).materialHuggingFace?.bridge;

/** Whether the local tools can run here. */
export const canAct = (): boolean => !!desktop();
export const WHY_NO_BRIDGE = 'This works in the desktop app. A browser page cannot reach the programs on this computer.';

/** For questions asked again and again: no job is listed. */
export async function askBridge(op: BridgeOp): Promise<BridgeResult> {
  const d = desktop();
  return d ? d.run(op) : { ok: false, output: '', error: WHY_NO_BRIDGE };
}

export async function runBridge(op: BridgeOp): Promise<BridgeResult> {
  const job = jobs.start('Action', op.op, ['Asked the app']);
  try {
    const r = await askBridge(op);
    if (r.ok) jobs.finish(job); else jobs.fail(job, r.error ?? r.output);
    reported(op.op, r.ok, r.changed);
    reportAnswer(r.ok, `${r.error ?? ''}\n${r.output ?? ''}`, op.op);
    return r;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    jobs.fail(job, msg);
    reported(op.op, false);
    return { ok: false, output: '', error: msg };
  }
}
