// The installer builder. On Windows the setup exe is compiled and run quietly into a temporary
// folder with /plain, so no window, shortcut or registry entry is made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMachines } from '../src/machines/index.mjs';
import { asRtf, idFor, innoScript, msiVersion, nsisScript, toolFor, TOOLS, wixScript } from '../src/machines/installer-kinds.mjs';
import { setupSource } from '../src/machines/installer.mjs';
import { compiler } from '../src/machines/pack.mjs';
import { run } from '../src/machines/run.mjs';

async function demo(t) {
  const dir = await mkdtemp(join(tmpdir(), 'mr-setup-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, 'tool');
  await mkdir(join(root, 'data'), { recursive: true });
  await writeFile(join(root, 'tool.exe'), 'pretend program');
  await writeFile(join(root, 'data', 'words.txt'), 'words');
  await writeFile(join(root, '.env'), 'PASSWORD=1');
  return { dir, root };
}
const about = { name: 'Demo Tool', version: '1.2.0', publisher: 'Demo "team"', main: 'tool.exe' };

test('bad names, versions and programs are refused before anything is written', async (t) => {
  const { dir, root } = await demo(t);
  const machines = createMachines({ platform: 'win32', appData: dir, documents: dir, run: async () => ({ ok: false, output: '' }) });
  const seen = (await machines({ op: 'setup-preview', folder: root })).value;
  assert.deepEqual([seen.programs, seen.count, seen.leftCount], [['tool.exe'], 2, 1]);
  for (const change of [{ name: '..' }, { name: 'a\\b' }, { name: 'CON' }, { version: 'one' }, { publisher: 'a\nb' }, { main: '.env' }, { main: 'data/words.txt' }, {}]) {
    assert.equal((await machines({ op: 'setup-build', folder: root, ...about, ...change })).ok, false, JSON.stringify(change));
  }
  assert.deepEqual(await readdir(dir), ['tool']);
  assert.match(setupSource(about), /Publisher = "Demo \\"team\\"";/);
});

test('the setup exe installs, updates and removes only its own files', { skip: process.platform !== 'win32' || !existsSync(compiler(process.env)) }, async (t) => {
  const { dir, root } = await demo(t);
  const machines = createMachines({ appData: dir, documents: dir });
  const made = await machines({ op: 'setup-build', folder: root, ...about });
  assert.equal(made.ok, true, made.error);
  assert.equal(made.value.target, `${root}-setup-1.2.0.exe`);
  const into = join(dir, 'installed');
  const quiet = [`/dir=${into}`, '/quiet', '/plain'];
  for (let i = 0; i < 2; i++) assert.equal((await run(made.value.target, quiet)).ok, true);
  assert.equal(await readFile(join(into, 'data', 'words.txt'), 'utf8'), 'words');
  assert.equal(existsSync(join(into, '.env')), false);
  await writeFile(join(into, 'mine.txt'), 'keep');
  assert.equal((await run(made.value.target, [...quiet, '/uninstall'])).ok, true);
  assert.equal(existsSync(join(into, 'tool.exe')), false);
  assert.equal(existsSync(join(into, 'data')), false);
  assert.equal(await readFile(join(into, 'mine.txt'), 'utf8'), 'keep');
  assert.equal((await run(made.value.target, [`/dir=${dir}`, '/quiet', '/plain'])).ok, false);
});

test('the branded program carries the mark that makes Setup run its install steps', { skip: process.platform !== 'win32' && 'needs a Windows program to brand' }, async () => {
  const { brand } = await import('../scripts/brand-exe.mjs');
  const { readFileSync } = await import('node:fs');
  const made = brand(readFileSync(process.execPath), readFileSync(new URL('../build/icon.ico', import.meta.url)), { name: 'The App', company: 'Us', version: '1.2.3', description: 'About it' });
  const { NtExecutable, NtExecutableResource, Resource } = await import('resedit');
  const values = Resource.VersionInfo.fromEntries(NtExecutableResource.from(NtExecutable.from(made, { ignoreCert: true })).entries)[0].getStringValues({ lang: 1033, codepage: 1200 });
  assert.equal(values.SquirrelAwareVersion, '1');
  assert.equal(values.ProductName, 'The App');
});

const odd = { name: 'Demo Tool', version: '1.2.0', publisher: 'A & "B" {c} $d', main: 'tool.exe', desktop: true, open: true, everyone: false, files: [{ from: 'C:\\in\\tool.exe', name: 'tool.exe' }, { from: 'C:\\in\\da{ta\\$a & b.txt', name: 'da{ta/deep/$a & b.txt' }] };
test('the scripts for the other kinds keep odd names as they are', () => {
  const inno = innoScript(odd), nsis = nsisScript(odd), wix = wixScript(odd);
  assert.match(inno, /AppPublisher=A & "B" \{\{c\} \$d/);
  assert.match(inno, /Source: "C:\\in\\da\{\{ta\\\$a & b\.txt"; DestDir: "\{app\}\\da\{\{ta\\deep"; DestName: "\$a & b\.txt"/);
  assert.match(inno, /PrivilegesRequired=lowest/);
  assert.match(nsis, /File "\/oname=\$\$a & b\.txt" "C:\\in\\da\{ta\\\$\$a & b\.txt"/);
  assert.match(nsis, /"Publisher" "A & \$\\"B\$\\" \{c\} \$\$d"/);
  // Never a removal of a folder with what is in it.
  assert.doesNotMatch(nsis, /RMDir \/r/i);
  assert.match(nsis, /RMDir "\$INSTDIR\\da\{ta\\deep"\n {2}RMDir "\$INSTDIR\\da\{ta"\n {2}RMDir "\$INSTDIR"/);
  assert.match(wix, /Manufacturer="A &#38; &#34;B&#34; \{c\} \$d"/);
  assert.match(wix, /<File Id="main" Name="tool\.exe"/);
  assert.equal([...wix.matchAll(/<Component Id="(\w+)"/g)].length, [...wix.matchAll(/<ComponentRef Id="(\w+)"/g)].length);
  for (const s of [innoScript, nsisScript, wixScript].map((f) => f({ ...odd, everyone: true }))) assert.match(s, /admin|perMachine/);
});
test('a product keeps its id, an MSI takes only versions it can hold, and a licence becomes a document', () => {
  assert.equal(idFor('a', 'b'), idFor('a', 'b')); assert.notEqual(idFor('a', 'b'), idFor('a', 'c')); assert.match(idFor('a', 'b'), /^[0-9A-F]{8}-[0-9A-F]{4}-5[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/);
  assert.equal(msiVersion('2'), '2.0.0'); for (const v of ['1.2.3.4', '300.1', '1.1.70000']) assert.throws(() => msiVersion(v));
  assert.equal(asRtf('a{b}\\\n權'), '{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Segoe UI;}}\\fs18 a\\{b\\}\\\\\\par\n\\u27402?}');
});
test('a compiler with another sum is never unpacked', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mr-tool-')); t.after(() => rm(dir, { recursive: true, force: true }));
  let ran = 0, asked = '';
  const fetch = async (url) => { asked = url; return new Response('something else'); };
  await assert.rejects(toolFor('nsis', { run: async () => { ran++; return { ok: true, output: '' }; }, env: {}, dir, fetch }), /does not match/);
  assert.equal(ran, 0); assert.equal(asked, `https://api.nuget.org/v3-flatcontainer/nsis-tool/${TOOLS.nsis.version}/nsis-tool.${TOOLS.nsis.version}.nupkg`); assert.deepEqual(await readdir(dir), []);
});
test('the portable zip and the scripts are made without a compiler', async (t) => {
  const { dir, root } = await demo(t), machines = createMachines({ platform: 'win32', appData: dir, documents: dir, run: async () => ({ ok: false, output: '' }) });
  const zip = await machines({ op: 'setup-build', folder: root, ...about, kind: 'zip' });
  assert.equal(zip.value?.target, `${root}-portable-1.2.0.zip`, zip.error); assert.equal((await readFile(zip.value.target)).subarray(0, 2).toString(), 'PK');
  const s = await machines({ op: 'setup-script', folder: root, ...about, kind: 'msi' }); assert.equal(s.value?.name, 'setup.wxs', s.error); assert.ok(!s.value.text.includes('.env'));
  for (const more of [{ kind: 'other' }, { kind: 'exe' }, { kind: 'inno', licence: 'C:\\x.exe' }]) assert.equal((await machines({ op: 'setup-script', folder: root, ...about, ...more })).ok, false);
});
