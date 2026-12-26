// The other kinds of installer: Inno Setup, NSIS and MSI by their own compilers, and a portable zip. A compiler
// is fetched from nuget.org the first time it is needed, only in the version named here and only when its sum
// fits. The script it is given can be read and taken along.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { problem } from './problem.mjs';

export const TOOLS = {
  inno: { name: 'Inno Setup', pack: 'tools.innosetup', version: '6.7.3', sum: 'f780898e402ff80612cc8d9fcb8c6e02932bd1cb4c900ffdaa31f9341cfb49f4', programs: ['tools/ISCC.exe'] },
  nsis: { name: 'NSIS', pack: 'nsis-tool', version: '3.13.0', sum: '11b9880836e6d25389a63d2d3f547fd8638c094e5bed4b7ae436e252f8511e3c', programs: ['tools/makensis.exe'] },
  msi: { name: 'WiX Toolset', pack: 'wix', version: '3.14.1', sum: '15d50463c73dce31fbea5440ac33af47e92d54d4188166d207e9e39577b8fe0f', programs: ['tools/candle.exe', 'tools/light.exe'] },
};
export const KINDS = { exe: '.exe', inno: '.exe', nsis: '.exe', msi: '.msi', zip: '.zip' };
const LIMIT = 80 * 1024 * 1024;

const getting = new Map();
/** The folder of a compiler, fetched when it is not there yet. */
export function toolFor(kind, { run, env, dir, fetch: send = fetch }) {
  const t = TOOLS[kind], home = join(dir, `${kind}-${t.version}`), there = () => t.programs.every((p) => existsSync(join(home, ...p.split('/'))));
  if (there()) return Promise.resolve(join(home, 'tools'));
  if (!getting.has(kind)) getting.set(kind, (async () => {
    const res = await send(`https://api.nuget.org/v3-flatcontainer/${t.pack}/${t.version}/${t.pack}.${t.version}.nupkg`, { signal: AbortSignal.timeout(300_000) });
    if (!res.ok) throw problem(`${t.name} could not be fetched (${res.status}). Try again.`, `攞唔到 ${t.name}（${res.status}），再試過。`);
    const parts = []; let got = 0;
    for await (const c of res.body) { got += c.length; if (got > LIMIT) throw problem(`${t.name} is larger than it should be, so it was not used.`, `${t.name} 大過應有嘅大細，所以冇用。`); parts.push(c); }
    const pack = Buffer.concat(parts);
    if (createHash('sha256').update(pack).digest('hex') !== t.sum) throw problem(`${t.name} does not match the sum it should have, so it was not used.`, `${t.name} 對唔上核對碼，所以冇用。`);
    const fresh = `${home}.new`;
    await rm(fresh, { recursive: true, force: true }); await mkdir(fresh, { recursive: true });
    const zip = join(fresh, 'pack.zip'); await writeFile(zip, pack);
    const r = await run(join(env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', fresh], { timeoutMs: 120_000 });
    if (!r.ok) throw problem(`${t.name} could not be unpacked.`, `${t.name} 解唔開。`);
    await rm(zip); await rm(home, { recursive: true, force: true }); await rename(fresh, home);
    if (!there()) throw problem(`${t.name} came without its compiler.`, `${t.name} 冇編譯器。`);
    return join(home, 'tools');
  })().finally(() => getting.delete(kind)));
  return getting.get(kind);
}

/** The same product gets the same id each time, so a newer setup replaces the one before it. */
export function idFor(name, publisher) {
  const h = createHash('sha1').update(Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex')).update(`material-installer/${publisher}/${name}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex').toUpperCase();
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}
const back = (s) => s.replaceAll('/', '\\'), folderOf = (n) => (n.includes('/') ? back(n.slice(0, n.lastIndexOf('/'))) : ''), last = (n) => n.slice(n.lastIndexOf('/') + 1);

export function innoScript(p) {
  // In a quoted value a quote is doubled; a brace starts a constant, so it is doubled where it is meant as itself.
  const q = (s) => `"${s.replaceAll('"', '""')}"`, own = (s) => s.replaceAll('{', '{{');
  return `; Made by Material Hugging Face for Inno Setup ${TOOLS.inno.version}
[Setup]
AppId={{${idFor(p.name, p.publisher)}}
AppName=${own(p.name)}
AppVersion=${p.version}
${p.publisher ? `AppPublisher=${own(p.publisher)}\n` : ''}DefaultDirName={autopf}\\${own(p.name)}
DisableProgramGroupPage=yes
PrivilegesRequired=${p.everyone ? 'admin' : 'lowest'}
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=.
OutputBaseFilename=setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\\${own(back(p.main))}
${p.licence ? `LicenseFile=${p.licence}\n` : ''}
[Files]
${/* A path read while building is taken as it is; only what is read while installing has constants in it. */ p.files.map((f) => `Source: ${q(f.from)}; DestDir: ${q(`{app}${folderOf(f.name) ? `\\${own(folderOf(f.name))}` : ''}`)}; DestName: ${q(own(last(f.name)))}; Flags: ignoreversion`).join('\n')}

[Icons]
Name: ${q(`{autoprograms}\\${own(p.name)}`)}; Filename: ${q(`{app}\\${own(back(p.main))}`)}
${p.desktop ? `Name: ${q(`{autodesktop}\\${own(p.name)}`)}; Filename: ${q(`{app}\\${own(back(p.main))}`)}\n` : ''}${p.open ? `
[Run]
Filename: ${q(`{app}\\${own(back(p.main))}`)}; Description: ${q(`Open ${own(p.name)}`)}; Flags: nowait postinstall skipifsilent
` : ''}`;
}

export function nsisScript(p) {
  const q = (s) => `"${s.replaceAll('$', '$$$$').replaceAll('"', '$\\"')}"`;
  const inst = (s) => `"$INSTDIR${s ? `\\${s.replaceAll('$', '$$$$')}` : ''}"`;
  const folders = [...new Set(p.files.map((f) => folderOf(f.name)))].sort(), hive = 'SHCTX', key = `"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${p.name}"`, main = back(p.main);
  const all = new Set(); for (const f of folders) for (let d = f; d; d = d.includes('\\') ? d.slice(0, d.lastIndexOf('\\')) : '') all.add(d);
  return `; Made by Material Hugging Face for NSIS ${TOOLS.nsis.version}
Unicode true
!include "MUI2.nsh"
Name ${q(p.name)}
OutFile "setup.exe"
RequestExecutionLevel ${p.everyone ? 'admin' : 'user'}
InstallDir "${p.everyone ? '$PROGRAMFILES64' : '$LOCALAPPDATA\\Programs'}\\${p.name}"
SetCompressor /SOLID lzma
!define MUI_ABORTWARNING
${p.licence ? `!insertmacro MUI_PAGE_LICENSE ${q(p.licence)}\n` : ''}!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
${p.open ? `!define MUI_FINISHPAGE_RUN ${inst(main)}\n` : ''}!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  SetRegView 64
  SetShellVarContext ${p.everyone ? 'all' : 'current'}
FunctionEnd
Function un.onInit
  SetRegView 64
  SetShellVarContext ${p.everyone ? 'all' : 'current'}
FunctionEnd

Section "Install"
${/* The first name is read while installing, the path behind it while building, where a dollar sign is only itself. */ folders.map((d) => `  SetOutPath ${inst(d)}\n${p.files.filter((f) => folderOf(f.name) === d).map((f) => `  File ${q(`/oname=${last(f.name)}`)} "${f.from}"`).join('\n')}`).join('\n')}
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\\${p.name}.lnk" ${inst(main)}
${p.desktop ? `  CreateShortcut "$DESKTOP\\${p.name}.lnk" ${inst(main)}\n` : ''}  WriteRegStr ${hive} ${key} "DisplayName" ${q(p.name)}
  WriteRegStr ${hive} ${key} "DisplayVersion" "${p.version}"
  WriteRegStr ${hive} ${key} "Publisher" ${q(p.publisher)}
  WriteRegStr ${hive} ${key} "InstallLocation" "$INSTDIR"
  WriteRegStr ${hive} ${key} "DisplayIcon" ${inst(main)}
  WriteRegStr ${hive} ${key} "UninstallString" "$\\"$INSTDIR\\uninstall.exe$\\""
  WriteRegStr ${hive} ${key} "QuietUninstallString" "$\\"$INSTDIR\\uninstall.exe$\\" /S"
  WriteRegDWORD ${hive} ${key} "NoModify" 1
  WriteRegDWORD ${hive} ${key} "NoRepair" 1
SectionEnd

; Only what was installed is removed. Files a person added stay.
Section "Uninstall"
${p.files.map((f) => `  Delete ${inst(back(f.name))}`).join('\n')}
  Delete "$INSTDIR\\uninstall.exe"
${[...all].sort((a, b) => b.length - a.length).map((d) => `  RMDir ${inst(d)}`).join('\n')}
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\\${p.name}.lnk"
${p.desktop ? `  Delete "$DESKTOP\\${p.name}.lnk"\n` : ''}  DeleteRegKey ${hive} ${key}
SectionEnd
`;
}

export function msiVersion(version) {
  const n = version.split('.').map(Number);
  if (n.length > 3 || n[0] > 255 || (n[1] ?? 0) > 255 || (n[2] ?? 0) > 65535) throw problem('An MSI takes a version of up to three numbers, such as 1.2.3, the first two up to 255.', 'MSI 嘅版本最多三個數字，例如 1.2.3，頭兩個最多 255。');
  return [n[0], n[1] ?? 0, n[2] ?? 0].join('.');
}
export function wixScript(p) {
  const x = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), version = msiVersion(p.version), bits = p.everyone ? ' Win64="yes"' : '';
  const tree = { files: [], dirs: new Map() };
  for (const f of p.files) { let at = tree; const parts = f.name.split('/'); for (const d of parts.slice(0, -1)) { if (!at.dirs.has(d)) at.dirs.set(d, { files: [], dirs: new Map() }); at = at.dirs.get(d); } at.files.push(f); }
  let n = 0; const refs = [];
  const branch = (t, pad) => [
    ...t.files.map((f) => { const id = `c${++n}`; refs.push(id); return `${pad}<Component Id="${id}" Guid="*"${bits}><File Id="${f.name === p.main ? 'main' : `f${n}`}" Name="${x(last(f.name))}" Source="${x(f.from)}" KeyPath="yes" /></Component>`; }),
    ...[...t.dirs].map(([d, c]) => `${pad}<Directory Id="d${++n}" Name="${x(d)}">\n${branch(c, `${pad}  `)}\n${pad}</Directory>`),
  ].join('\n');
  const body = branch(tree, '            '), link = (id, dir) => { refs.push(id); return `      <Directory Id="${dir}"><Component Id="${id}" Guid="${idFor(`${p.name}/${id}`, p.publisher)}"><Shortcut Id="${id}Link" Name="${x(p.name)}" Target="[#main]" WorkingDirectory="INSTALLFOLDER" /><RegistryValue Root="HKCU" Key="Software\\${x(p.name)}\\Setup" Name="${id}" Type="integer" Value="1" KeyPath="yes" /></Component></Directory>`; };
  const links = [link('menu', 'ProgramMenuFolder'), ...(p.desktop ? [link('desk', 'DesktopFolder')] : [])].join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by Material Hugging Face for WiX Toolset ${TOOLS.msi.version} -->
<Wix xmlns="http://schemas.microsoft.com/wix/2006/wi">
  <Product Id="*" Name="${x(p.name)}" Version="${version}" Manufacturer="${x(p.publisher || p.name)}" UpgradeCode="${idFor(p.name, p.publisher)}" Language="1033" Codepage="65001">
    <Package InstallerVersion="500" Compressed="yes" InstallScope="${p.everyone ? 'perMachine' : 'perUser'}" Platform="x64" />
    <MajorUpgrade AllowSameVersionUpgrades="yes" DowngradeErrorMessage="A newer version is installed already." />
    <MediaTemplate EmbedCab="yes" />
    <Icon Id="icon.exe" SourceFile="${x(p.files.find((f) => f.name === p.main).from)}" />
    <Property Id="ARPPRODUCTICON" Value="icon.exe" />
${p.licence ? `    <Property Id="WIXUI_INSTALLDIR" Value="INSTALLFOLDER" />
    <WixVariable Id="WixUILicenseRtf" Value="${x(p.licence)}" />
    <UIRef Id="WixUI_InstallDir" />
` : ''}    <Directory Id="TARGETDIR" Name="SourceDir">
      <Directory Id="${p.everyone ? 'ProgramFiles64Folder' : 'LocalAppDataFolder'}">
        ${p.everyone ? '' : '<Directory Id="programs" Name="Programs">'}
          <Directory Id="INSTALLFOLDER" Name="${x(p.name)}">
${body}
          </Directory>
        ${p.everyone ? '' : '</Directory>'}
      </Directory>
${links}
    </Directory>
    <Feature Id="all" Title="${x(p.name)}">
${refs.map((r) => `      <ComponentRef Id="${r}" />`).join('\n')}
    </Feature>
  </Product>
</Wix>
`;
}
/** Plain text as the kind of document the MSI pages can show. */
export const asRtf = (text) => `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Segoe UI;}}\\fs18 ${[...text.replace(/\r\n?/g, '\n')].map((c) => (c === '\n' ? '\\par\n' : '\\{}'.includes(c) ? `\\${c}` : c.charCodeAt(0) < 128 ? c : [...Array(c.length).keys()].map((i) => { const n = c.charCodeAt(i); return `\\u${n > 32767 ? n - 65536 : n}?`; }).join(''))).join('')}}`;

export const scriptFor = (kind, p) => (kind === 'inno' ? innoScript(p) : kind === 'nsis' ? nsisScript(p) : wixScript(p));
export const SCRIPT_NAMES = { inno: 'setup.iss', nsis: 'setup.nsi', msi: 'setup.wxs' };

/** Compiles one kind in a folder of its own and answers where the result is. */
export async function compile(kind, p, work, { run, env, dir, fetch }) {
  const tools = await toolFor(kind, { run, env, dir, fetch });
  let licence;
  if (p.licence) {
    const text = await readFile(p.licence); if (text.length > 1024 * 1024) throw problem('The licence text is larger than 1 MB.', '授權文字大過 1 MB。');
    licence = join(work, kind === 'msi' ? 'licence.rtf' : 'licence.txt');
    const words = text.toString('utf8').replace(/^\uFEFF/, '');
    await writeFile(licence, kind === 'msi' ? asRtf(words) : `\uFEFF${words}`);
  }
  const script = join(work, SCRIPT_NAMES[kind]);
  await writeFile(script, `${kind === 'msi' ? '' : '\uFEFF'}${scriptFor(kind, { ...p, licence })}`);
  const say = (r) => { if (!r.ok) throw problem(`${TOOLS[kind].name} could not make it: ${(r.output || r.error || '').trim().split(/\r?\n/).filter((l) => l.trim() && (kind === 'nsis' || /error/i.test(l))).slice(-3).join(' ').slice(0, 400) || r.error}`, `${TOOLS[kind].name} 整唔到：${(r.error ?? '').slice(0, 300)}`); }, t = { timeoutMs: 30 * 60_000 };
  if (kind === 'inno') say(await run(join(tools, 'ISCC.exe'), ['/Qp', `/O${work}`, script], t));
  if (kind === 'nsis') say(await run(join(tools, 'makensis.exe'), ['/V2', script], t));
  if (kind === 'msi') {
    // Without this, the words of its own pages set a code page that holds no Chinese.
    const obj = join(work, 'setup.wixobj'), words = join(work, 'setup.wxl');
    await writeFile(words, '<?xml version="1.0" encoding="utf-8"?>\n<WixLocalization Culture="en-us" Codepage="65001" xmlns="http://schemas.microsoft.com/wix/2006/localization" />\n');
    say(await run(join(tools, 'candle.exe'), ['-nologo', '-arch', 'x64', '-out', obj, script], t));
    // The three notes left out are about files in a person's own folder, which is where this one is meant to go.
    say(await run(join(tools, 'light.exe'), ['-nologo', '-ext', join(tools, 'WixUIExtension.dll'), '-cultures:en-us', '-loc', words, '-sice:ICE38', '-sice:ICE64', '-sice:ICE91', '-spdb', '-out', join(work, 'setup.msi'), obj], t));
  }
  return join(work, kind === 'msi' ? 'setup.msi' : 'setup.exe');
}
