// The certificate for the home network. No company vouches for an address at home, so the server
// makes its own: a key that stays, and a paper around it that is written anew when the addresses
// change or a year is nearly over. Node can read certificates but not write them, so the few
// structures needed (RFC 5280) are written here.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';

const long = (n) => { if (n < 128) return Buffer.from([n]); const b = []; for (let x = n; x; x >>= 8) b.unshift(x & 255); return Buffer.from([128 | b.length, ...b]); };
const tag = (t, ...parts) => { const body = Buffer.concat(parts.map((p) => Buffer.from(p))); return Buffer.concat([Buffer.from([t]), long(body.length), body]); };
const list = (...p) => tag(0x30, ...p), whole = (b) => tag(2, b[0] & 128 ? Buffer.concat([Buffer.from([0]), b]) : b), bits = (b) => tag(3, Buffer.from([0]), b), octets = (b) => tag(4, b);
const oid = (text) => { const [a, b, ...rest] = text.split('.').map(Number), out = [a * 40 + b]; for (const n of rest) { const l = [n & 127]; for (let x = n >> 7; x; x >>= 7) l.unshift((x & 127) | 128); out.push(...l); } return tag(6, Buffer.from(out)); };
const time = (at) => tag(0x17, `${new Date(at).toISOString().replace(/[-:T]|\.\d+/g, '').slice(2, 14)}Z`); // until 2049
const name = (text) => list(tag(0x31, list(oid('2.5.4.3'), tag(12, text))));
const more = (id, value, must = false) => list(oid(id), ...(must ? [Buffer.from([1, 1, 255])] : []), octets(value));
const ECDSA = list(oid('1.2.840.10045.4.3.2')), DAY = 86_400_000;
const address = (ip) => { if (isIP(ip) === 4) return Buffer.from(ip.split('.').map(Number)); const h = new URL(`http://[${ip}]`).hostname.slice(1, -1), [a, b = ''] = h.split('::'), l = a ? a.split(':') : [], r = b ? b.split(':') : []; return Buffer.concat([...l, ...Array(8 - l.length - r.length).fill('0'), ...r].map((x) => { const n = parseInt(x, 16); return Buffer.from([n >> 8, n & 255]); })); };

export const newKey = () => generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });

const seal = (inside, key) => `-----BEGIN CERTIFICATE-----\n${list(inside, ECDSA, bits(sign('sha256', inside, key))).toString('base64').replace(/(.{64})/g, '$1\n').trim()}\n-----END CERTIFICATE-----\n`;
const facts = (pem) => { const key = createPrivateKey(pem), spki = createPublicKey(key).export({ type: 'spki', format: 'der' }); return { key, spki, id: createHash('sha1').update(spki).digest() }; };
const number = () => { const b = randomBytes(16); b[0] = (b[0] & 127) | 1; return whole(b); };
const HOME = ['localhost', 'local', 'lan', 'home', 'internal', 'home.arpa'], NETS = [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['169.254.0.0', 16], ['127.0.0.0', 8], ['fc00::', 7], ['fe80::', 10], ['::1', 128]];
const bitsOf = (n, size) => Buffer.from(Array.from({ length: size }, (_, i) => (256 - 2 ** (8 - Math.max(0, Math.min(8, n - i * 8)))) & 255));
/** Addresses and names that only exist at home. Nothing else ever gets a certificate here. */
export const atHome = (h) => (isIP(h) ? NETS.some(([net, n]) => isIP(net) === isIP(h) && address(h).every((b, i) => (b & bitsOf(n, address(net).length)[i]) === address(net)[i])) : HOME.some((d) => h.toLowerCase() === d || h.toLowerCase().endsWith(`.${d}`)));

/**
 * The maker of the certificates, for phones that only accept a page whose maker they were told to
 * trust. It says in itself that it is good for home addresses only, so even in wrong hands it
 * cannot stand for a website.
 */
export function authority({ now = Date.now(), years = 10 } = {}) {
  const pem = newKey(), { key, spki, id } = facts(pem), only = [...HOME.map((d) => tag(0x82, d)), ...NETS.map(([net, n]) => tag(0x87, address(net), bitsOf(n, address(net).length)))].map((x) => list(x)), who = name('Material Hugging Face at home, maker');
  return { key: pem, cert: seal(list(tag(0xa0, Buffer.from([2, 1, 2])), number(), ECDSA, who, list(time(now - DAY), time(now + years * 365 * DAY)), who, spki, tag(0xa3, list(more('2.5.29.19', list(Buffer.from([1, 1, 255]), Buffer.from([2, 1, 0])), true), more('2.5.29.15', tag(3, Buffer.from([1, 6])), true), more('2.5.29.14', octets(id)), more('2.5.29.30', list(tag(0xa0, ...only)), true)))), key) };
}
/** A certificate for these names and addresses, signed by that maker. `all` is for the test that tries a website. */
export function certificate(keyPem, hosts, { by, now = Date.now(), days = 397, all = false }) {
  const mine = facts(keyPem), maker = facts(by.key), alt = [...new Set(['localhost', '127.0.0.1', ...hosts.filter((h) => all || atHome(h))])].map((h) => (isIP(h) ? tag(0x87, address(h)) : tag(0x82, h)));
  return seal(list(tag(0xa0, Buffer.from([2, 1, 2])), number(), ECDSA, name('Material Hugging Face at home, maker'), list(time(now - DAY), time(now + days * DAY)), name('Material Hugging Face at home'), mine.spki,
    tag(0xa3, list(more('2.5.29.19', list(), true), more('2.5.29.15', tag(3, Buffer.from([7, 128])), true), more('2.5.29.37', list(oid('1.3.6.1.5.5.7.3.1'))), more('2.5.29.14', octets(mine.id)), more('2.5.29.35', list(tag(0x80, maker.id))), more('2.5.29.17', list(...alt))))), maker.key);
}
/** What stays the same while the key does. Computers that joined hold on to this. */
export const keyMark = (certPem) => createHash('sha256').update(new X509Certificate(certPem).publicKey.export({ type: 'spki', format: 'der' })).digest('base64url');
