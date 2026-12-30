// What the server remembers, in one file of its own volume: the owner, the devices that are signed
// in, the computers that joined and its own keys. Passwords and sign-ins are kept only as marks
// that cannot be turned back.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { authority, newKey } from './certificate.mjs';

export const mark = (secret) => createHash('sha256').update(String(secret)).digest('base64url');
export const secret = () => randomBytes(32).toString('base64url');
const fresh = () => ({ v: 1, id: randomBytes(12).toString('base64url'), key: generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }), https: newKey(), maker: authority(), owner: null, devices: [], known: [], computers: [], lan: { hosts: [] }, tries: [] });

export async function openStore(dir) {
  const file = join(dir, 'state.json'); await mkdir(dir, { recursive: true });
  let data;
  try { data = JSON.parse(await readFile(file, 'utf8')); if (data?.v !== 1) throw new Error('The stored state is from another version.'); }
  // Only a missing file means a new start. A damaged one stops here, or a stranger could register anew.
  catch (e) { if (e.code !== 'ENOENT') throw e; data = fresh(); }
  let writing = Promise.resolve(), later;
  const save = () => { clearTimeout(later); later = undefined; return (writing = writing.catch(() => {}).then(async () => { const part = `${file}.part`; await writeFile(part, JSON.stringify(data), { mode: 0o600 }); await rename(part, file); })); };
  await save();
  return { data, save, /** For what may be a minute old after a crash. */ soon() { later ??= setTimeout(() => { save().catch(() => {}); }, 30_000); later.unref?.(); }, close: () => { clearTimeout(later); return save(); } };
}
