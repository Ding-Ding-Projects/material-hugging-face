// Only for a paid Apple Developer membership. Asks Apple for what an iPhone wants to see before it
// installs an app: a certificate for our key and a profile that names the iPhones. Both end after
// about a year, so this takes new ones a month earlier. The private key stays the same, nothing is
// revoked, and an installed app keeps working until its own day.
//   node iphone/signing/apple.mjs KEY.pem OUT_FOLDER [--look]
// Reads APPLE_KEY_ID, APPLE_ISSUER and APPLE_API_KEY (the text of the .p8 file) from the environment.
// --look only says how long things still last. It ends with 2 when something ends within 30 days.
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, sign, X509Certificate } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DAY = 86_400_000, EARLY = 30 * DAY, BUNDLE = 'io.github.ding-ding-projects.webcontrol', NAME = 'Web Control';
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const spki = (k) => k.export({ type: 'spki', format: 'der' }).toString('base64');
export const days = (until, now = Date.now()) => Math.floor((Date.parse(until) - now) / DAY);

export function token({ id, issuer, key }, now = Date.now()) {
  const text = `${b64({ alg: 'ES256', kid: id, typ: 'JWT' })}.${b64({ iss: issuer, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 600, aud: 'appstoreconnect-v1' })}`;
  return `${text}.${sign('sha256', Buffer.from(text), { key: createPrivateKey(key), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

export function apple(who, { base = 'https://api.appstoreconnect.apple.com', fetchFn = fetch } = {}) {
  const call = async (method, path, body) => {
    const r = await fetchFn(base + path, { method, headers: { authorization: `Bearer ${token(who)}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    const v = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('Apple does not know this API key any more. Make a new one in App Store Connect, Users and Access, Integrations, and put it into the repository secrets.');
    if (!r.ok) throw new Error(`Apple refused ${method} ${path.split('?')[0]}: ${(v.errors ?? []).map((e) => e.detail ?? e.title).join(' ') || r.status}`);
    return v;
  };
  return {
    get: (p) => call('GET', p), make: (type, attributes, relationships) => call('POST', `/v1/${type}`, { data: { type, attributes, ...(relationships ? { relationships } : {}) } }).then((v) => v.data),
  };
}

const certOf = (c) => new X509Certificate(Buffer.from(c.attributes.certificateContent, 'base64'));
/** The certificate for our key that lasts longest. Certificates of other keys belong to somebody else and are left alone. */
export function best(list, keyPem, now = Date.now()) {
  const mine = spki(createPublicKey(keyPem));
  return list.filter((c) => c.attributes.certificateContent && Date.parse(c.attributes.expirationDate) > now && spki(certOf(c).publicKey) === mine).sort((a, b) => Date.parse(b.attributes.expirationDate) - Date.parse(a.attributes.expirationDate))[0];
}

export async function papers(a, keyPem, request, { look = false, now = Date.now(), say = console.log } = {}) {
  const all = (await a.get('/v1/certificates?filter[certificateType]=DEVELOPMENT&limit=200')).data;
  let cert = best(all, keyPem, now); const left = cert ? days(cert.attributes.expirationDate, now) : -1;
  if (look) { say(cert ? `The signing certificate lasts ${left} more days.` : 'There is no signing certificate for this key.'); }
  if (!look && (!cert || Date.parse(cert.attributes.expirationDate) - now < EARLY)) { cert = await a.make('certificates', { certificateType: 'DEVELOPMENT', csrContent: request() }); say(`A new signing certificate, good for ${days(cert.attributes.expirationDate, now)} days. The old one was not touched.`); }
  const devices = (await a.get('/v1/devices?filter[platform]=IOS&filter[status]=ENABLED&limit=200')).data.map((d) => d.id).sort();
  if (!devices.length) throw new Error('No iPhone is registered yet. Add yours at developer.apple.com, Certificates, Identifiers & Profiles, Devices.');
  let bundle = (await a.get(`/v1/bundleIds?filter[identifier]=${BUNDLE}&limit=200`)).data.find((b) => b.attributes.identifier === BUNDLE);
  if (!bundle && !look) bundle = await a.make('bundleIds', { identifier: BUNDLE, name: NAME, platform: 'IOS' });
  const known = (await a.get('/v1/profiles?filter[profileType]=IOS_APP_DEVELOPMENT&include=certificates,devices&limit=200')).data
    .filter((p) => p.attributes.name.startsWith(NAME) && p.attributes.profileState === 'ACTIVE' && p.relationships?.certificates?.data?.some((c) => c.id === cert?.id) && devices.every((d) => p.relationships?.devices?.data?.some((x) => x.id === d)))
    .sort((x, y) => Date.parse(y.attributes.expirationDate) - Date.parse(x.attributes.expirationDate));
  let profile = known[0];
  if (look) { const p = profile ? days(profile.attributes.expirationDate, now) : -1; say(profile ? `The profile lasts ${p} more days.` : 'There is no profile for this certificate and these iPhones.'); return { least: Math.min(left, p) }; }
  if (!profile || Date.parse(profile.attributes.expirationDate) - now < EARLY) {
    profile = await a.make('profiles', { name: `${NAME} ${new Date(now).toISOString().slice(0, 16)}`, profileType: 'IOS_APP_DEVELOPMENT' }, { bundleId: { data: { type: 'bundleIds', id: bundle.id } }, certificates: { data: [{ type: 'certificates', id: cert.id }] }, devices: { data: devices.map((id) => ({ type: 'devices', id })) } });
    say(`A new profile for ${devices.length} iPhone${devices.length > 1 ? 's' : ''}, good for ${days(profile.attributes.expirationDate, now)} days.`);
  }
  return { certificate: certOf(cert).toString(), profile: Buffer.from(profile.attributes.profileContent, 'base64') };
}

if (process.argv[1]?.endsWith('apple.mjs')) {
  const [keyFile, out] = process.argv.slice(2), look = process.argv.includes('--look'), env = process.env;
  try {
    const request = () => execFileSync('openssl', ['req', '-new', '-key', keyFile, '-subj', `/CN=${NAME}`], { encoding: 'utf8' });
    const v = await papers(apple({ id: env.APPLE_KEY_ID, issuer: env.APPLE_ISSUER, key: env.APPLE_API_KEY }), readFileSync(keyFile, 'utf8'), request, { look });
    if (look) { if (v.least < 30) { console.log(`::warning::${v.least < 0 ? 'The signing papers are missing or have ended' : `The signing papers end in ${v.least} days`}. The next build takes new ones by itself.`); process.exitCode = 2; } } else { mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'cert.pem'), v.certificate); writeFileSync(join(out, 'app.mobileprovision'), v.profile); }
  } catch (e) { console.log(`::error::${e.message}`); process.exitCode = 1; }
}
