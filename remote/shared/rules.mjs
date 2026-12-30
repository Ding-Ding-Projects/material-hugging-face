// What a username and a password have to be. The page, the server and the desktop app all ask here.
export const USERNAME = /^[\p{L}\p{N}](?:[\p{L}\p{N}._@ -]{0,38}[\p{L}\p{N}])?$/u;
export const LEAST = 10, MOST = 200;
/** One name for every way to write it. */
export const plain = (name) => String(name ?? '').normalize('NFKC').trim().toLowerCase();
const EASY = /^(?:(.)\1+|(?:0?1234567890?|qwertyuiop|asdfghjkl|zxcvbnm|password|passw0rd|letmein|iloveyou|welcome|admin|huggingface|hugging face)[\d!.?*#-]*)$/i;
const letters = (t) => plain(t).replace(/\P{L}+/gu, '');
/** How strong a password is, from 0 to 4, from its length and its different signs. */
export function strength(word, name = '') {
  const w = String(word ?? '');
  if (w.length < LEAST || EASY.test(w) || (letters(name).length > 1 && letters(w) === letters(name))) return 0;
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\d]/u, /[^\x00-\x7f]/].filter((r) => r.test(w)).length, different = new Set(w).size;
  if (different < 5) return 1;
  return Math.min(4, 1 + (w.length >= 12) + (w.length >= 16) + (kinds >= 3 || w.length >= 22 ? 1 : 0));
}
/** Why it cannot be used, as a short code, or nothing. */
export function refuse(name, word) {
  if (!USERNAME.test(String(name ?? '').normalize('NFKC').trim())) return 'username';
  if (typeof word !== 'string' || word.length < LEAST) return 'short';
  if (word.length > MOST) return 'long';
  return strength(word, name) < 1 ? 'easy' : undefined;
}
