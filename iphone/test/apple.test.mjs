// Apple is played by a stand-in here. The real service needs a membership.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { verify, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { apple, papers, token } from '../signing/apple.mjs';

const dir = mkdtempSync(join(tmpdir(), 'apple-')), ssl = (...a) => execFileSync('openssl', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
ssl('genrsa', '-out', 'key.pem', '2048'); ssl('genrsa', '-out', 'other.pem', '2048'); ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '900', '-subj', '/CN=maker');
const key = readFileSync(join(dir, 'key.pem'), 'utf8'), DAY = 86_400_000, request = (k = 'key.pem') => ssl('req', '-new', '-key', k, '-subj', '/CN=x');
const issue = (csr, days) => { writeFileSync(join(dir, 'r.csr'), csr); ssl('x509', '-req', '-in', 'r.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-set_serial', String(Math.floor(Math.random() * 1e9)), '-days', String(days), '-out', 'c.pem'); return readFileSync(join(dir, 'c.pem'), 'utf8').replace(/-----[^-]+-----|\s/g, ''); };
const api = generateKeyPairSync('ec', { namedCurve: 'P-256' }), who = { id: 'KID', issuer: 'ISS', key: api.privateKey.export({ type: 'pkcs8', format: 'pem' }) };

function standIn({ certs = [], devices = ['d1'], profiles = [], status } = {}) {
  const made = [], now = Date.now(), db = { certificates: certs, devices: devices.map((id) => ({ id, attributes: {} })), bundleIds: [], profiles };
  const fetchFn = async (url, { method, headers, body }) => {
    const [h, p, s] = headers.authorization.slice(7).split('.'); assert.ok(verify('sha256', Buffer.from(`${h}.${p}`), { key: api.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
    if (status) return { status, ok: false, json: async () => ({}) };
    const type = new URL(url).pathname.slice(4); if (method === 'GET') return { status: 200, ok: true, json: async () => ({ data: db[type] }) };
    const { data } = JSON.parse(body), v = { id: `${type}${db[type].length + 1}`, attributes: { ...data.attributes, expirationDate: new Date(now + 365 * DAY).toISOString() }, relationships: data.relationships };
    if (type === 'certificates') v.attributes.certificateContent = issue(data.attributes.csrContent, 365);
    if (type === 'profiles') Object.assign(v.attributes, { profileState: 'ACTIVE', profileContent: Buffer.from('profile').toString('base64') });
    db[type].push(v); made.push(type); return { status: 201, ok: true, json: async () => ({ data: v }) };
  };
  return { a: apple(who, { fetchFn }), made, db };
}
const cert = (id, days, k) => ({ id, attributes: { certificateContent: issue(request(k), days), expirationDate: new Date(Date.now() + days * DAY).toISOString() } }), quiet = { say: () => {} };

test('the token names the key and lasts ten minutes', () => { const [h, p] = token(who).split('.').slice(0, 2).map((x) => JSON.parse(Buffer.from(x, 'base64url'))); assert.equal(h.kid, 'KID'); assert.equal(p.exp - p.iat, 600); });
test('the first time everything is made, the second time nothing', async () => {
  const s = standIn(), v = await papers(s.a, key, request, quiet); assert.deepEqual(s.made, ['certificates', 'bundleIds', 'profiles']); assert.match(v.certificate, /BEGIN CERTIFICATE/); assert.equal(v.profile.toString(), 'profile');
  s.made.length = 0; await papers(s.a, key, request, quiet); assert.deepEqual(s.made, []);
});
test('a certificate that ends within a month gets a follower, and the old one stays', async () => {
  const s = standIn({ certs: [cert('old', 20)] }); await papers(s.a, key, request, quiet); assert.deepEqual(s.made, ['certificates', 'bundleIds', 'profiles']); assert.equal(s.db.certificates[0].id, 'old');
  assert.equal(s.db.profiles[0].relationships.certificates.data[0].id, 'certificates2');
});
test("somebody else's certificate is not used", async () => { const s = standIn({ certs: [cert('theirs', 300, 'other.pem')] }); await papers(s.a, key, request, quiet); assert.ok(s.made.includes('certificates')); });
test('a new iPhone gets a new profile', async () => { const s = standIn(); await papers(s.a, key, request, quiet); s.db.devices.push({ id: 'd2', attributes: {} }); s.made.length = 0; await papers(s.a, key, request, quiet); assert.deepEqual(s.made, ['profiles']); });
test('looking makes nothing and says how long it lasts', async () => { const s = standIn({ certs: [cert('old', 20)] }); assert.ok((await papers(s.a, key, request, { ...quiet, look: true })).least < 30); assert.deepEqual(s.made, []); });
test('plain words when no iPhone is registered, or Apple refuses the key', async () => { await assert.rejects(papers(standIn({ devices: [] }).a, key, request, quiet), /No iPhone is registered/); await assert.rejects(papers(standIn({ status: 401 }).a, key, request, quiet), /does not know this API key/); });
