// Hugging Face accounts. Each token is encrypted by the operating system and stays in the main
// process: the app's page sees only a name, what the token may do and its last four characters.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const TOKEN = /^(hf_|api_|hf_oauth_)?[A-Za-z0-9_\-.]{16,2000}$/;
export const cleanToken = (t) => String(t ?? '').trim().replace(/^["']|["']$/g, '');

export async function createAccounts({ file, safeStorage, home, env = process.env }) {
  const canSave = () => { try { return safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text'; } catch { return false; } };
  let saved = { active: null, list: [] };
  try { const s = JSON.parse(await readFile(file, 'utf8')); if (Array.isArray(s?.list)) saved = { active: s.active ?? null, list: s.list }; } catch { /* nothing saved yet */ }
  const session = new Map(); // tokens that could not be stored safely live here until the app closes
  const watchers = new Set();
  let queue = Promise.resolve();
  const write = () => (queue = queue.catch(() => {}).then(async () => {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.new`, JSON.stringify({ active: saved.list.find((a) => a.id === saved.active)?.secret ? saved.active : null, list: saved.list.filter((a) => a.secret) }, null, 2), { mode: 0o600 });
    await rename(`${file}.new`, file);
  }));
  const changed = async () => { await write(); for (const w of watchers) w(); };

  const read = (a) => {
    if (!a) return null;
    if (session.has(a.id)) return session.get(a.id);
    try { return safeStorage.decryptString(Buffer.from(a.secret, 'base64')); } catch { return null; }
  };
  const active = () => saved.list.find((a) => a.id === saved.active);
  const shown = (a) => ({ id: a.id, name: a.name, fullname: a.fullname, avatar: a.avatar, type: a.type, role: a.role, tokenName: a.tokenName, orgs: a.orgs, pro: a.pro, last4: a.last4, kept: !!a.secret, active: a.id === saved.active, broken: read(a) === null, scopes: a.scopes });

  return {
    canSave, watch: (fn) => watchers.add(fn),
    token: () => read(active()),
    tokenOf: (id) => read(saved.list.find((a) => a.id === id)),
    current: () => { const a = active(); return a ? shown(a) : null; },
    list: () => ({ canSave: canSave(), accounts: saved.list.map(shown) }),
    /** Checks the token with the Hub first, so a mistyped one is never kept. */
    async add(raw, check, { keepActive = false } = {}) {
      const token = cleanToken(raw);
      if (!TOKEN.test(token)) return { ok: false, error: 'That does not look like a Hugging Face token. It usually starts with hf_.' };
      const r = await check(token);
      if (!r.ok) return { ok: false, error: r.status === 401 ? 'Hugging Face does not know this token. Copy it again, or make a new one.' : r.error };
      const w = r.data;
      const auth = w.auth?.accessToken ?? {};
      const id = `${w.name}:${token.slice(-4)}`;
      const entry = {
        id, name: w.name, fullname: w.fullname ?? w.name, avatar: w.avatarUrl, type: w.type, pro: !!w.isPro, role: auth.role ?? w.auth?.type ?? 'unknown', tokenName: auth.displayName,
        orgs: (w.orgs ?? []).map((o) => ({ name: o.name, fullname: o.fullname, avatar: o.avatarUrl, role: o.roleInOrg })), last4: token.slice(-4),
        scopes: auth.fineGrained ? { global: auth.fineGrained.global ?? [], scoped: (auth.fineGrained.scoped ?? []).map((s) => ({ on: s.entity?.name ?? s.entity?.type, may: s.permissions ?? [] })) } : undefined,
      };
      if (canSave()) entry.secret = safeStorage.encryptString(token).toString('base64'); else session.set(id, token);
      const at = saved.list.findIndex((a) => a.id === id);
      if (at < 0) saved.list = [...saved.list, entry]; else saved.list[at] = entry;
      if (!keepActive) saved.active = id;
      await changed();
      return { ok: true, name: w.name, kept: !!entry.secret };
    },
    async use(id) {
      if (id !== null && !saved.list.some((a) => a.id === id)) return { ok: false, error: 'That account is not in the list.' };
      saved.active = id;
      await changed();
      return { ok: true };
    },
    async remove(id) {
      saved.list = saved.list.filter((a) => a.id !== id);
      session.delete(id);
      if (saved.active === id) saved.active = saved.list[0]?.id ?? null;
      await changed();
      return { ok: true };
    },
    /** A token another Hugging Face program left on this computer. Only where it is, never the token. */
    async found() {
      const t = cleanToken(env.HF_TOKEN ?? env.HUGGING_FACE_HUB_TOKEN);
      if (t) return { from: 'HF_TOKEN', token: t };
      const path = env.HF_TOKEN_PATH || join(env.HF_HOME || join(home, '.cache', 'huggingface'), 'token');
      const s = cleanToken(await readFile(path, 'utf8').catch(() => ''));
      return s ? { from: path, token: s } : null;
    },
  };
}
