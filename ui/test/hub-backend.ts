// Gives a test page the real main-process code, talking to the made-up Hub on this computer.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { Readable } from 'node:stream';
// @ts-expect-error plain module
import { createHub } from '../../desktop/src/hf/hub.mjs';
// @ts-expect-error plain module
import { createFakeHub } from '../../desktop/test/fake-hub.mjs';

/** jsdom replaces the web classes of Node, so this asks through node:http and only ever reaches this computer. */
const local = async (url: string | URL, o: any = {}): Promise<any> => {
  const u = new URL(String(url));
  if (u.hostname !== '127.0.0.1') throw new TypeError('Tests have no network.');
  return new Promise((ok, no) => {
    const headers = Object.fromEntries(o.headers ? (typeof o.headers.entries === 'function' ? o.headers.entries() : Object.entries(o.headers)) : []) as Record<string, string>;
    const req = http.request(u, { method: o.method ?? 'GET', headers }, (res) => {
      const all = async () => { const parts: Buffer[] = []; for await (const c of res) parts.push(c as Buffer); return Buffer.concat(parts); };
      ok({ ok: res.statusCode! >= 200 && res.statusCode! < 300, status: res.statusCode, url: String(u), headers: { get: (n: string) => (res.headers[n.toLowerCase()] as string) ?? null }, body: Readable.toWeb(res), text: async () => (await all()).toString(), json: async () => JSON.parse((await all()).toString()), arrayBuffer: all });
    });
    req.on('error', no);
    o.signal?.addEventListener('abort', () => { req.destroy(); no(o.signal.reason ?? new Error('stopped')); });
    req.end(typeof o.body === 'string' || Buffer.isBuffer(o.body) ? o.body : undefined);
  });
};

export async function backend(signedIn = true, more: object = {}): Promise<{ hub: any; fake: any; close: () => void }> {
  const fake = createFakeHub(), base = await fake.listen(), dir = mkdtempSync(join(tmpdir(), 'mhf-ui-'));
  const listeners: [string, (v: unknown) => void][] = [];
  const hub = await createHub({ ...more, dir, home: dir, fetch: local, env: { HF_TEST_HOST: base, HF_HOME: join(dir, 'hf') }, emit: (channel: string, value: unknown) => { for (const [n, fn] of listeners) if (channel === n || channel === `hub:${n}`) fn(value); },
    safeStorage: { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: (s: string) => Buffer.from(s).reverse(), decryptString: (b: Buffer) => Buffer.from(b).reverse().toString() } });
  if (signedIn) { const r = await hub.add({ token: fake.TOKEN }); if (!r.ok) throw new Error(r.error); }
  const d = hub.downloads;
  (globalThis as any).materialHuggingFace = { hub: {
    call: hub.call, page: hub.page, curl: async (o: string, v: object) => hub.curl(o, v), file: hub.file, live: (a: boolean) => hub.live.list(a), liveCall: hub.live.call,
    accounts: async () => hub.accounts.list(), config: async () => hub.config.get(), setConfig: async (n: string, v: unknown) => hub.config.set(n, v), resetConfig: async () => hub.config.reset(), configLines: async (k: string) => hub.config.lines(k),
    planDownload: d.plan, download: d.add, downloads: async () => ({ list: await d.list(), free: await d.free() }), cache: hub.cache.scan, commit: hub.commit, copyRepo: hub.copyRepo, refreshAccount: hub.refreshAccount,
    chat: async (r: object) => hub.streams.chat(r), follow: async (r: object) => hub.streams.follow(r), stopStream: async (id: number) => hub.streams.stop(id),
    tracker: hub.tracker, limits: async () => hub.limits(), programs: async () => hub.programs.status(), runProgram: async (r: object) => hub.programs.run(r), stopProgram: async (k: string) => hub.programs.stop(k), servers: async () => [], serverModels: hub.serverModels, ...Object.fromEntries(['list', 'save', 'remove', 'tools', 'call', 'stop'].map((k) => [`mcp${k[0].toUpperCase()}${k.slice(1)}`, async (...a: unknown[]) => hub.mcp[k](...a)])), inferTasks: async () => hub.infer.tasks, infer: hub.infer.run,
    on: (n: string, fn: (v: unknown) => void) => { listeners.push([n, fn]); return () => {}; },
  } };
  return { hub, fake, close: () => { hub.close(); fake.close(); delete (globalThis as any).materialHuggingFace; } };
}
export const until = async (fn: () => unknown, what = 'it', ms = 5000): Promise<void> => { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error(`${what} did not happen in time`); await new Promise((r) => setTimeout(r, 15)); } };
