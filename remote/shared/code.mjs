// The mark of a key as six short groups for people to compare, the same in the server, the desktop
// app and the phone apps: SHA-256 of the public key (its SubjectPublicKeyInfo in DER, not the whole
// certificate, which is written anew when an address changes), the first 15 bytes of it, in
// Crockford's base32. SHA-256 of nothing gives WERC-8GMR-ZGE1-96QV-YK49-JVXS.
const SIGNS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function groups(mark) {
  const b = Uint8Array.from(atob(String(mark).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)); let out = '', held = 0, n = 0;
  for (const x of b.slice(0, 15)) { held = (held << 8) | x; n += 8; while (n >= 5) { out += SIGNS[(held >> (n - 5)) & 31]; n -= 5; } held &= 255; }
  return out.match(/.{4}/g);
}
