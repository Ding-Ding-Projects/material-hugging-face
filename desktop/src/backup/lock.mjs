// The lock of a model backup. Everything is encrypted on this computer before any of it leaves.
//
// A password a person picks is slow to turn into a key (scrypt), because the locked parts are
// public and anyone may try passwords on them for as long as they like. That key opens only one
// small thing: the random key of this one backup. The random key locks the parts, each part under
// a key of its own, in pieces of 1 MiB. A piece that was changed, moved, swapped or left out is
// noticed (AES-256-GCM), and so is a part that ends early.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';

export const PIECE = 1 << 20, TAG = 16, SALT = 16;
const COST = { N: 1 << 18, r: 8, p: 1 };
const slow = promisify(scrypt);
export class Wrong extends Error {}

const b64 = (b) => Buffer.from(b).toString('base64url');
const bin = (s) => Buffer.from(String(s ?? ''), 'base64url');
const bound = (head) => Buffer.from(`model-backup 1 ${head.id} ${head.N} ${head.r} ${head.p} ${head.salt}`);

async function stretch(password, head) {
  const { N, r, p } = head;
  // The head comes from a public place, so it may not ask for all the memory of this computer.
  if (!(Number.isInteger(N) && N >= 1 << 14 && N <= 1 << 20 && (N & (N - 1)) === 0 && r === 8 && Number.isInteger(p) && p >= 1 && p <= 4)) throw new Error('This backup was made in a way this app does not know.');
  return slow(Buffer.from(String(password).normalize('NFKC')), bin(head.salt), 32, { N, r, p, maxmem: 256 * N * r });
}

/** A new random key, and the head that lets the password open it again. The head is public. */
export async function newLock(password, cost = COST) {
  const key = randomBytes(32), nonce = randomBytes(12);
  const head = { v: 1, id: b64(randomBytes(12)), ...cost, salt: b64(randomBytes(16)) };
  const c = createCipheriv('aes-256-gcm', await stretch(password, head), nonce);
  c.setAAD(bound(head));
  head.key = b64(Buffer.concat([nonce, c.update(key), c.final(), c.getAuthTag()]));
  return { key, head };
}

/** The key of a backup. A wrong password is told at once, before anything is fetched. */
export async function openLock(password, head) {
  const box = bin(head?.key);
  if (head?.v !== 1 || box.length !== 60) throw new Error('This backup was made in a way this app does not know.');
  const d = createDecipheriv('aes-256-gcm', await stretch(password, head), box.subarray(0, 12));
  d.setAAD(bound(head)); d.setAuthTag(box.subarray(44));
  try { return Buffer.concat([d.update(box.subarray(12, 44)), d.final()]); } catch { throw new Wrong('That password does not open this backup.'); }
}

/** Too short, too plain or well known: the parts are public, so a weak password is no lock at all. */
export function weak(password) {
  const p = String(password ?? '');
  if (p.length < 12) return 'Use at least 12 characters.';
  if (new Set(p.toLowerCase()).size < 6) return 'Use more different characters.';
  if (/^(.{1,4})\1+$/.test(p) || /(password|qwerty|letmein|12345678|iloveyou)/i.test(p)) return 'That password is easy to guess. Use a longer one that only you know.';
  return '';
}

/** How long a part is once it is locked. */
export const lockedSize = (plain) => SALT + plain + TAG * Math.max(1, Math.ceil(plain / PIECE));
/** Where piece `n` of a locked part starts. */
export const pieceAt = (n) => SALT + n * (PIECE + TAG);

const partKey = (key, salt, name) => Buffer.from(hkdfSync('sha256', key, salt, Buffer.from(`model-backup part ${name}`), 32));
const nonceOf = (n, last) => { const b = Buffer.alloc(12); b.writeUInt32BE(n, 4); b[11] = last ? 1 : 0; b[0] = 1; return b; };

/** Locks one part piece by piece. The same key, name and salt give the same bytes, so a broken upload can go on. */
export function locker(key, name, salt = randomBytes(SALT)) {
  const k = partKey(key, salt, name); let n = 0, over = false;
  return {
    salt,
    next(plain, last) {
      if (over || plain.length > PIECE || (!last && plain.length !== PIECE)) throw new Error('A piece has the wrong size.');
      const c = createCipheriv('aes-256-gcm', k, nonceOf(n++, last)); over = last;
      return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
    },
  };
}
/** Opens the pieces of one part again, from any piece on. */
export function opener(key, name, salt, from = 0) {
  const k = partKey(key, salt, name); let n = from;
  return (piece, last) => {
    if (piece.length < TAG) throw new Wrong('A part of this backup is damaged or was changed.');
    const d = createDecipheriv('aes-256-gcm', k, nonceOf(n++, last));
    d.setAuthTag(piece.subarray(piece.length - TAG));
    try { return Buffer.concat([d.update(piece.subarray(0, piece.length - TAG)), d.final()]); } catch { throw new Wrong('A part of this backup is damaged or was changed.'); }
  };
}

/** A small thing in one go: the list of what is in the backup. */
export function lockAll(key, name, data) {
  const l = locker(key, name), out = [l.salt];
  for (let at = 0; ; at += PIECE) { const last = at + PIECE >= data.length; out.push(l.next(data.subarray(at, at + PIECE), last)); if (last) break; }
  return Buffer.concat(out);
}
export function openAll(key, name, data) {
  const open = opener(key, name, data.subarray(0, SALT)), out = [];
  for (let at = SALT; ; at += PIECE + TAG) { const last = at + PIECE + TAG >= data.length; out.push(open(data.subarray(at, at + PIECE + TAG), last)); if (last) break; }
  return Buffer.concat(out);
}

// ---- The wrapping: every part is an ordinary tar file with one entry, which is what a layer of an image is. ----
export const HEAD = 512;
const octal = (n, width) => `${n.toString(8).padStart(width - 1, '0')}\0`;
export function tarHead(name, size) {
  const b = Buffer.alloc(HEAD);
  b.write(name, 0, 100); b.write(octal(0o644, 8), 100); b.write(octal(0, 8), 108); b.write(octal(0, 8), 116);
  if (size < 8 ** 11) b.write(octal(size, 12), 124); else { b[124] = 0x80; b.writeBigUInt64BE(BigInt(size), 128); }
  b.write(octal(0, 12), 136); b.write('        ', 148); b.write('0', 156); b.write('ustar\0', 257); b.write('00', 263);
  b.write(`${[...b].reduce((n, x) => n + x, 0).toString(8).padStart(6, '0')}\0 `, 148);
  return b;
}
/** The zeros after the entry: up to a full block, and two empty blocks. */
export const tarTail = (size) => Buffer.alloc(((512 - (size % 512)) % 512) + 1024);
export const layerSize = (plain) => { const l = lockedSize(plain); return HEAD + l + ((512 - (l % 512)) % 512) + 1024; };
export const digestOf = (data) => `sha256:${createHash('sha256').update(data).digest('hex')}`;
