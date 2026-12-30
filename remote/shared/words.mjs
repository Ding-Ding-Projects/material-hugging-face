// The scrambled form of a password: scrypt with a salt of its own. Made by the server when somebody
// registers on the page, and by the desktop app when the owner is typed in before hosting.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
const N = 2 ** 16, R = 8, P = 2, LENGTH = 32;
const work = (word, salt, n, r, p) => new Promise((ok, no) => scrypt(word.normalize('NFKC'), salt, LENGTH, { N: n, r, p, maxmem: 256 * n * r }, (e, key) => (e ? no(e) : ok(key))));
const FORM = /^scrypt\$(\d{5,7})\$(\d{1,2})\$(\d{1,2})\$([\w-]{22})\$([\w-]{43})$/;
export async function scramble(word) { const salt = randomBytes(16); return ['scrypt', N, R, P, salt.toString('base64url'), (await work(word, salt, N, R, P)).toString('base64url')].join('$'); }
export const isScrambled = (text) => { const m = FORM.exec(String(text ?? '')); return !!m && Number(m[1]) >= 2 ** 15 && Number(m[1]) <= 2 ** 18 && Number(m[2]) === 8 && Number(m[3]) >= 1 && Number(m[3]) <= 4; };
export async function matches(word, text) {
  const m = FORM.exec(String(text ?? '')); if (!m) return false;
  const want = Buffer.from(m[5], 'base64url'), got = await work(word, Buffer.from(m[4], 'base64url'), Number(m[1]), Number(m[2]), Number(m[3]));
  return timingSafeEqual(want, got);
}
