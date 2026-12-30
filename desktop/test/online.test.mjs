// The online installer against a release server on this computer: a good download, and everything that can be in the way.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';

const windows = process.platform === 'win32', at = (p) => join(import.meta.dirname, '..', p);
const csc = windows ? join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe') : 'mcs';
const can = windows ? existsSync(csc) : spawnSync('mcs', ['--version']).status === 0 && spawnSync('mono', ['--version']).status === 0;
if (windows && !can) throw new Error('The C# compiler of Windows is not there.');
const options = { skip: can ? false : 'there is no C# compiler here; the Windows job runs these' };

let dir, exe, updater, server, base, site;
const compile = (out, files, more = []) => {
  const r = spawnSync(csc, ['-nologo', '-langversion:5', `-out:${out}`, '-r:System.Core.dll', '-r:System.IO.Compression.dll', '-r:System.IO.Compression.FileSystem.dll', ...more, ...files], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
};
/** Stands in for Squirrel: does what it is told in the folder it is told, and writes down how it was called. */
const STAND_IN = `using System; using System.IO; static class P { static int Main(string[] a) {
  // As the real one does: the app goes beside the folder this program runs from, or is the folder it already runs from.
  var own = Path.GetDirectoryName(System.Reflection.Assembly.GetEntryAssembly().Location); var root = a[0] == "--install" ? Path.Combine(Path.GetDirectoryName(own), "MaterialHuggingFace") : own; Directory.CreateDirectory(root); File.AppendAllText(Path.Combine(root, "calls.txt"), a[0] + "\\n");
  if (a[0] == "--processStart") return 0; if (Environment.GetEnvironmentVariable("STAND_FAILS") == "1") return 1;
  var v = File.ReadAllText(Path.Combine(a[1], "RELEASES")).Split(' ')[1].Replace("MaterialHuggingFace-", "").Replace("-full.nupkg", "");
  if (a[0] == "--install") File.Copy(System.Reflection.Assembly.GetEntryAssembly().Location, Path.Combine(root, "Update.exe"), true);
  var d = Path.Combine(root, "app-" + v); Directory.CreateDirectory(d); File.WriteAllText(Path.Combine(d, "Material Hugging Face.exe"), v); return 0; } }`;
const sum = (kind, b) => createHash(kind).update(b).digest('hex');

function release(version, { sums = {}, size } = {}) {
  const tag = `desktop-v${version}-7-abcdef123456`, name = `MaterialHuggingFace-${version}-full.nupkg`, pack = Buffer.from(zipSync({ 'lib/net45/squirrel.exe': updater, 'lib/net45/data.bin': randomBytes(900_000) }, { level: 0 }));
  const list = Buffer.from(`\uFEFF${sum('sha1', pack).toUpperCase()} ${name} ${size ?? pack.length}`);
  return { tag, name, pack, files: { RELEASES: list, 'SHA256SUMS.txt': Buffer.from([['RELEASES', sum('sha256', list)], [name, sum('sha256', pack)]].map(([n, s]) => `${sums[n] ?? s}  ${n}`).join('\r\n')), [name]: pack } };
}
before(async () => {
  if (!can) return;
  dir = await mkdtemp(join(tmpdir(), 'online-')); exe = join(dir, 'check.exe'); await writeFile(join(dir, 'stand.cs'), STAND_IN);
  compile(exe, [at('online/Fetch.cs'), at('online/Check.cs')], ['-define:TEST']); compile(join(dir, 'stand.exe'), [join(dir, 'stand.cs')]); updater = await readFile(join(dir, 'stand.exe'));
  server = createServer((q, a) => {
    site.asked.push([q.url, q.headers.range]);
    if (site.status) { a.writeHead(site.status).end(); return; }
    if (q.url === '/app/releases/latest') { a.writeHead(302, { location: site.away ?? (site.release ? `/app/releases/tag/${site.release.tag}` : '/app/releases') }).end(); return; }
    const file = decodeURIComponent(q.url).split('/').at(-1), b = q.url.startsWith(`/app/releases/download/${site.release?.tag}/`) && site.release.files[file];
    if (!b) { a.writeHead(404).end(); return; }
    if (file.endsWith('.nupkg') && site.elsewhere) { a.writeHead(302, { location: site.elsewhere }).end(); return; }
    const from = site.ranges === false ? 0 : Number(/^bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0), part = b.subarray(from);
    a.writeHead(from ? 206 : 200, { 'content-length': part.length, ...(from ? { 'content-range': `bytes ${from}-${b.length - 1}/${b.length}` } : {}) });
    if (file.endsWith('.nupkg') && site.cuts > 0) { site.cuts--; a.write(part.subarray(0, 200_000), () => setTimeout(() => a.destroy(), 50)); return; }
    a.end(part);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}/app`;
});
after(async () => { server?.closeAllConnections(); server?.close(); if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}); });

/** One start of the installer, on a computer of its own unless one is given. */
async function run(more, { root, env = {}, stopAt, address = base } = {}) {
  site = { asked: [], cuts: 0, ...more }; const own = await mkdtemp(join(dir, 'pc-')), home = root ?? join(own, 'MaterialHuggingFace'), work = `${home}-online`;
  const args = [address, work, home, ...(stopAt ? [String(stopAt)] : [])];
  const c = windows ? spawn(exe, args, { env: { ...process.env, ...env } }) : spawn('mono', [exe, ...args], { env: { ...process.env, ONLINE_RUN_WITH: 'mono', ...env } });
  let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); const code = await new Promise((r) => { c.on('close', r); });
  const lines = out.trim().split(/\r?\n/); return { code, out, end: lines.at(-1), home, work, calls: await readFile(join(home, 'calls.txt'), 'utf8').then((t) => t.trim().split('\n'), () => []), left: await readdir(work).catch(() => []) };
}

test('one start finds, fetches, checks and installs the newest release, and leaves nothing behind', options, async () => {
  const r = await run({ release: release('0.1.9') });
  assert.equal(r.end, 'end installed 0.1.9', r.out); assert.equal(r.code, 0); assert.deepEqual(r.calls, ['--install']); assert.deepEqual(r.left, []);
  assert.ok(existsSync(join(r.home, 'app-0.1.9', 'Material Hugging Face.exe')));
});
test('a wrong fingerprint installs nothing and throws the download away', options, async () => {
  for (const name of ['MaterialHuggingFace-0.1.9-full.nupkg', 'RELEASES']) { const r = await run({ release: release('0.1.9', { sums: { [name]: 'a'.repeat(64) } }) }); assert.match(r.end, /^end mismatch/, r.out); assert.equal(r.code, 1); assert.deepEqual(r.calls, []); assert.deepEqual(r.left.filter((f) => f.includes('nupkg')), []); }
});
test('a wrong size installs nothing', options, async () => {
  for (const size of [900_000, 2_000_000]) { const r = await run({ release: release('0.1.9', { size }) }); assert.match(r.end, /^end mismatch/, r.out); assert.deepEqual(r.calls, []); assert.deepEqual(r.left, []); }
});
test('a broken download goes on from where it stopped, and starts over where that is not possible', options, async () => {
  const one = await run({ release: release('0.1.9'), cuts: 2 }); assert.equal(one.end, 'end installed 0.1.9', one.out);
  const ranges = site.asked.filter(([u]) => u.endsWith('.nupkg')).map(([, x]) => x); assert.equal(ranges.length, 3); assert.equal(ranges[0], undefined); assert.match(ranges[1], /^bytes=\d{4,}-$/); assert.ok(Number(ranges[2].match(/\d+/)[0]) > Number(ranges[1].match(/\d+/)[0]));
  const two = await run({ release: release('0.1.9'), cuts: 1, ranges: false }); assert.equal(two.end, 'end installed 0.1.9', two.out);
});
test('no internet, a busy place, no release and no access are told apart', options, async () => {
  assert.match((await run({}, { address: 'http://127.0.0.1:9/app' })).end, /^end offline/);
  assert.match((await run({ status: 503 })).end, /^end busy/); assert.match((await run({ status: 404 })).end, /^end missing/); assert.match((await run({})).end, /^end missing/); assert.match((await run({ status: 403 })).end, /^end blocked/);
});
test('a download is never taken from another address', options, async () => {
  for (const elsewhere of ['http://localhost:9/x.nupkg', 'https://example.com/x.nupkg', 'https://github.com/somebody/else/releases/download/x/x.nupkg']) { const r = await run({ release: release('0.1.9'), elsewhere }); assert.match(r.end, /^end blocked/, r.out); assert.deepEqual(r.calls, []); }
});
test('too little space is told before the download starts', options, async () => {
  const r = await run({ release: release('0.1.9') }, { env: { ONLINE_FREE: '1000000' } }); assert.match(r.end, /^end space \d+/, r.out); assert.ok(!site.asked.some(([u]) => u.endsWith('.nupkg')));
});
test('cancel stops it and removes what was fetched', options, async () => {
  const r = await run({ release: release('0.1.9') }, { stopAt: 1 }); assert.equal(r.end, 'end cancelled', r.out); assert.equal(r.code, 2); assert.deepEqual(r.calls, []); assert.deepEqual(r.left, []);
});
test('an older version is never put over a newer one; over an older one its own updater does the work', options, async () => {
  const first = await run({ release: release('0.1.9') });
  const old = await run({ release: release('0.1.8') }, { root: first.home }); assert.equal(old.end, 'end newer', old.out); assert.deepEqual(old.calls, ['--install']);
  const next = await run({ release: release('0.1.10') }, { root: first.home }); assert.equal(next.end, 'end installed 0.1.10', next.out); assert.deepEqual(next.calls.slice(0, 3), ['--install', '--update', ...(next.calls[2] ? ['--processStart'] : [])]); assert.ok(existsSync(join(first.home, 'app-0.1.9', 'Material Hugging Face.exe')), 'the earlier version is still whole');
  const broken = await run({ release: release('0.1.11') }, { root: first.home, env: { STAND_FAILS: '1' } }); assert.match(broken.end, /^end install/, broken.out); assert.equal(broken.code, 1); assert.ok(existsSync(join(first.home, 'app-0.1.10', 'Material Hugging Face.exe')));
});
test('the released file names only the address of the app, and the tests are not in it', options, async () => {
  const out = join(dir, 'plain.exe'); compile(out, [at('online/Fetch.cs'), at('online/Check.cs')]); const text = (await readFile(out)).toString('utf16le') + (await readFile(out)).subarray(1).toString('utf16le');
  assert.ok(text.includes('https://github.com/Ding-Ding-Projects/material-hugging-face')); assert.ok(!text.includes('ONLINE_FREE')); assert.ok(!text.includes('127.0.0.1')); assert.ok((await stat(out)).size < 100_000);
});
test('the window builds with the compiler of Windows, and stays a small file', { skip: windows ? false : 'Windows only' }, async () => {
  const out = join(dir, 'window.exe'), wpf = join(csc, '../WPF');
  compile(out, [at('online/Fetch.cs'), at('online/Window.cs')], ['-target:winexe', `-lib:${wpf}`, '-r:System.dll', '-r:System.Xaml.dll', '-r:PresentationCore.dll', '-r:PresentationFramework.dll', '-r:WindowsBase.dll', `-win32icon:${at('build/icon.ico')}`, `-win32manifest:${at('online/app.manifest')}`, `-resource:${at('build/icon.png')},logo.png`]);
  assert.ok((await stat(out)).size < 1_000_000);
});
