// The door from the page to Hugging Face. Every request is made by the desktop app's main process,
// which holds the tokens; the page only ever sees answers.
import { zh } from '../cantonese';
import { answered } from './speed';
import { ApiError } from '../api';
export { ApiError };
import { jobs } from '../jobs';
import { offerNext } from '../momentum';
import { reported } from '../motion/events';
import type { Op } from '../../../desktop/src/hf/ops.mjs';

export type RepoType = 'model' | 'dataset' | 'space' | 'kernel';
export interface Answer<T = any> { ok: boolean; data: T; status: number; ms: number; next?: string; total?: number; error?: string; needs?: 'token' | 'terms' | 'access' | 'network' | 'offline'; code?: string; requestId?: string; retryAfter?: number; url?: string; stopped?: boolean }
export interface Account { id: string; name: string; fullname: string; avatar?: string; type: string; role: string; tokenName?: string; orgs: { name: string; fullname?: string; avatar?: string; role?: string }[]; pro: boolean; last4: string; kept: boolean; active: boolean; broken: boolean; scopes?: { global: string[]; scoped: { on: string; may: string[] }[] } }
export interface Variable { name: string; type: string; group: string; en: string; yue: string; default?: string; min?: number; max?: number; options?: string[]; value: string; fromEnv: string; used: string }
export interface Config { variables: Variable[]; app: Record<string, any>; paths: { home: string; cache: string }; hosts: Record<string, string> }
export interface DownloadFile { path: string; size: number; got: number; state: string; error?: string }
export interface Download { id: string; type: RepoType; repo: string; revision: string; commit?: string; state: 'waiting' | 'running' | 'paused' | 'done' | 'failed'; error?: string; needs?: string; total: number; done: number; speed: number; added: number; ended?: number; dir?: string; path: string; count: number; finished: number; now: string[]; files?: DownloadFile[] }
export interface CacheRevision { commit: string; refs: string[]; files: { path: string; size: number; missing: boolean }[]; size: number; modified: number }
export interface CacheRepo { type: RepoType; repo: string; folder: string; path: string; revisions: CacheRevision[]; size: number; partial: number; files: number; used: number }
export interface Cache { path: string; repos: CacheRepo[]; problems: { folder: string; error: string }[]; size: number }
export type Result<T = {}> = { ok: boolean; error?: string; cancelled?: boolean; needs?: string } & T;

export interface ToolServer { name: string; kind: 'http' | 'program'; url?: string; account?: boolean; command?: string; args?: string[]; names: string[]; trusted: boolean; running: boolean; problem: string; kept: boolean }
export interface ServerTool { name: string; title: string; description: string; parameters: any; reads: boolean }
export interface HubBridge {
  call(op: string, values?: Record<string, unknown>): Promise<Answer>;
  page(url: string, as?: string): Promise<Answer>;
  curl(op: string, values?: Record<string, unknown>): Promise<Result<{ text: string }>>;
  file(r: { type?: RepoType; repo: string; revision?: string; path: string; max?: number; start?: number }): Promise<Result<{ data: Uint8Array; type: string; cut: boolean; size: number; status?: number }>>;
  live(again?: boolean): Promise<Result<{ ops: Op[]; at: number; stale?: string }>>;
  liveCall(id: string, values?: Record<string, unknown>): Promise<Answer>;
  accounts(): Promise<{ canSave: boolean; accounts: Account[] }>;
  addAccount(): Promise<Result<{ name?: string; kept?: boolean }>>;
  useAccount(id: string | null): Promise<Result>;
  removeAccount(id: string): Promise<Result>;
  config(): Promise<Config>;
  setConfig(name: 'go' | string, value: unknown): Promise<Result>;
  resetConfig(): Promise<Result>;
  configLines(kind: string): Promise<string>;
  planDownload(r: object): Promise<Result<{ files: { path: string; size: number }[]; total: number; of: number; commit: string }>>;
  download(r: object): Promise<Result<{ id: string }>>;
  downloads(): Promise<{ list: Download[]; free?: number; memory?: number }>;
  pauseDownload(id: string): Promise<Result>; resumeDownload(id: string): Promise<Result>; removeDownload(id: string): Promise<Result>; openDownload(id: string): Promise<Result>;
  cache(): Promise<Cache>;
  removeFromCache(folder: string, commits: string[]): Promise<Result<{ freed: number }>>;
  removePartial(): Promise<Result<{ freed: number }>>;
  verifyCache(folder: string, commit: string): Promise<Result<{ good: number; bad: { path: string; why: string }[]; unknown: string[] }>>;
  openCache(type?: string, repo?: string): Promise<Result>;
  pick(kind: 'file' | 'folder', into?: string): Promise<Result<{ files: { path: string; from: string; size: number }[] }>>;
  dropped(files: File[], into?: string): Promise<Result<{ files: { path: string; from: string; size: number }[] }>>;
  copyRepo(r: object): Promise<Result<{ files: number; url?: string }>>;
  refreshAccount(id: string): Promise<Result>;
  commit(r: object): Promise<Result<{ url?: string; pr?: string; commit?: string; skipped?: string[] }>>;
  stopCommit(key: string): Promise<Result>;
  chat(r: object): Promise<Result<{ id: number }>>;
  follow(r: object): Promise<Result<{ id: number }>>;
  stopStream(id: number): Promise<Result>;
  servers(): Promise<{ name: string; url: string; models: string[] }[]>;
  serverModels(url: string): Promise<Result<{ models: string[] }>>;
  inferTasks(): Promise<{ id: string; gives: string; needs: string[] }[]>;
  infer(r: object): Promise<Result<{ value: any; ms: number }>>;
  stopInfer(key: string): Promise<Result>;
  mcpList(): Promise<ToolServer[]>;
  mcpSave(s: object, before?: string): Promise<Result>;
  mcpRemove(name: string): Promise<Result>;
  mcpTools(name: string): Promise<Result<{ title: string; tools: ServerTool[] }>>;
  mcpCall(name: string, tool: string, args: object): Promise<Result<{ text: string; failed: boolean }>>;
  mcpStop(name: string): Promise<Result>;
  save(name: string, data: string | Uint8Array): Promise<Result<{ path?: string }>>;
  tracker(r: { at: string; name: string; body?: object }): Promise<Result<{ data: any }>>;
  /** Answers of the one-command setup, handed over once. */
  first?(): Promise<{ look?: 'modern' | 'plain'; language?: 'en' | 'yue' | 'both'; wrong?: string[] }>;
  computer(): Promise<{ busy: number; all: number; memory: number; free: number }>;
  limits(): Promise<{ kind: string; left: number; total?: number; window?: number; until: number }[]>;
  programs(): Promise<{ uv: string; own: boolean; hf: string; can: boolean; uvVersion: string; hfVersion: string; running: string[] }>;
  runProgram(r: { key: string; kind: 'hf' | 'uv'; args: string[]; command?: string; cwd?: string }): Promise<Result>;
  stopProgram(key: string): Promise<Result>;
  tellProgram(r: { key: string; text?: string; end?: boolean }): Promise<Result>;
  on(name: 'go' | 'program' | 'helper' | 'downloads' | 'downloaded' | 'stream' | 'account' | 'upload' | 'backup' | 'coding', fn: (value: any) => void): () => void;
}

export const WHY_NO_HUB = 'This works in the desktop app. A browser page cannot reach Hugging Face with your account.';
export const hub = (): HubBridge | undefined => (globalThis as any).materialHuggingFace?.hub;

const toError = (r: Answer | Result): ApiError => new ApiError(zh(r.error ?? 'Hugging Face sent no reason.'), (r as Answer).status ?? 0, { code: (r as Answer).code, requestId: (r as Answer).requestId, retryAfter: (r as Answer).retryAfter, needs: (r as Answer).needs });

/** Asks something. A failure is thrown, so a page can show it where the answer would have been. */
export async function ask<T = any>(op: string, values: Record<string, unknown> = {}): Promise<Answer<T>> {
  const h = hub();
  if (!h) throw new ApiError(WHY_NO_HUB);
  const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && v !== '' && v !== null));
  const r = op.startsWith('live:') ? await h.liveCall(op, clean) : await h.call(op, clean);
  answered((r as Answer).ms);
  if (!r.ok) throw toError(r);
  return r as Answer<T>;
}
export const get = async <T = any>(op: string, values?: Record<string, unknown>): Promise<T> => (await ask<T>(op, values)).data;

export async function more<T = any>(url: string): Promise<Answer<T>> {
  const r = await hub()!.page(url);
  if (!r.ok) throw toError(r);
  return r as Answer<T>;
}

/** Changes something: listed as a job, so it shows on the activity page and in the notifications. */
export async function change<T = any>(title: string, op: string, values: Record<string, unknown> = {}): Promise<Answer<T>> {
  const job = jobs.start('Action', title, ['Asked Hugging Face'], { icon: 'cloud_sync' });
  try { const r = await ask<T>(op, values); jobs.finish(job); reported(op, true); offerNext({ op, type: values.repo_type, repo: values.repo_id }); return r; }
  catch (e) { jobs.fail(job, e instanceof Error ? e.message : String(e)); reported(op, false); throw e; }
}
