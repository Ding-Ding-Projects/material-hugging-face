// Finds, fetches, starts and stops the two desktop apps this app can connect. They come from their
// makers' own addresses, and nothing is opened before Windows says the maker signed it.
import { execFile, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const APPS = {
  claude: {
    name: 'Claude', maker: 'Anthropic', page: 'https://claude.com/download', terms: 'https://www.anthropic.com/legal/consumer-terms', packages: ['Claude'], old: ['AnthropicClaude', 'claude.exe'], signer: /(^|[ ,])O="?Anthropic/,
    files: { x64: 'https://claude.ai/api/desktop/win32/x64/msix/latest/redirect', arm64: 'https://claude.ai/api/desktop/win32/arm64/msix/latest/redirect' },
  },
  codex: {
    name: 'Codex', maker: 'OpenAI', page: 'https://chatgpt.com/codex', terms: 'https://openai.com/policies/terms-of-use', packages: ['OpenAI.Codex', 'OpenAI.ChatGPT'], signer: /(^|[ ,])O="?OpenAI|CN="?(OpenAI|50BDFD77-8903-4850-9FFE-6E8522F64D5B)/i,
    files: { x64: 'https://persistent.oaistatic.com/codex-app-prod/ChatGPT-x64.msix', arm64: 'https://persistent.oaistatic.com/codex-app-prod/ChatGPT-arm64.msix' },
  },
};
const LIMIT = 3 * 1024 ** 3, q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const HEAD = "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; ";
const shell = () => join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
/** One question to Windows. PSModulePath is left out so that Windows' own modules are the ones used. */
export const powershell = (script, { timeout = 60_000, signal } = {}) => new Promise((ok, no) => {
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^psmodulepath$/i.test(k)) delete env[k];
  execFile(shell(), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', HEAD + script], { windowsHide: true, timeout, signal, env, maxBuffer: 1 << 24 }, (e, out, err) => (e ? no(Object.assign(new Error(String(err || out || e.message).trim().slice(0, 1500)), { code: e.code, name: e.name })) : ok(String(out).trim())));
});

export function createAppSetup({ ask = powershell, fetcher = fetch, dir, platform = process.platform, arch = process.arch, start = spawn, local = process.env.LOCALAPPDATA ?? '' }) {
  const known = (id) => { const a = APPS[id]; if (!a) throw new Error('That app is not known here.'); return a; };
  const kept = new Map();
  /** Whether it is here, which version, and whether it is open. Asked again after a few seconds. */
  async function look(id, again = false) {
    const a = known(id), was = kept.get(id);
    if (platform !== 'win32') return { here: undefined, open: undefined, can: false };
    if (was && !again && Date.now() - was.at < 4000) return was.value;
    const out = JSON.parse(await ask(`$p = @(${a.packages.map((n) => `Get-AppxPackage -Name ${q(n)}`).join('; ')}) | Select-Object -First 1; $o = @{ here = $false; open = $false };
      if ($p) { $o.here = $true; $o.version = [string]$p.Version; $o.place = $p.InstallLocation; $m = (Get-AppxPackageManifest $p).Package.Applications.Application | Select-Object -First 1; $o.start = $p.PackageFamilyName + '!' + $m.Id }
      ${a.old ? `elseif (Test-Path -LiteralPath ${q(join(local, ...a.old))}) { $o.here = $true; $o.place = ${q(join(local, a.old[0]))}; $o.program = ${q(join(local, ...a.old))} }` : ''}
      if ($o.place) { $o.open = @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($o.place + '\\', 'OrdinalIgnoreCase') }).Count -gt 0 }
      ConvertTo-Json -Compress $o`));
    const value = { ...out, can: !!a.files[arch] }; kept.set(id, { at: Date.now(), value }); return value;
  }
  async function fetchFile(a, tell, signal) {
    let url = new URL(a.files[arch]), r;
    for (let i = 0; ; i++) {
      if (url.protocol !== 'https:' || i > 6) throw new Error(`${a.maker} points somewhere else, so nothing was fetched.`);
      try { r = await fetcher(url.href, { redirect: 'manual', signal, headers: { 'user-agent': 'material-hugging-face' } }); } catch (e) { if (signal?.aborted) throw e; throw new Error(`${a.maker} could not be reached. Check the connection and try again.`); }
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url); continue; }
      break;
    }
    if (!r.ok || !r.body) throw new Error(`${a.maker} answered ${r.status}.`);
    const total = Number(r.headers.get('content-length')) || 0, file = join(dir, `${a.name}-setup.msix`); let done = 0;
    await mkdir(dir, { recursive: true });
    await pipeline(r.body, new Transform({ transform(c, _e, next) { done += c.length; tell({ step: 'Downloading', done, total }); next(done > LIMIT ? new Error('The file is longer than expected.') : null, c); } }), createWriteStream(file), { signal });
    if (total && (await stat(file)).size !== total) throw new Error('The download ended early. Try again.');
    return file;
  }
  /** Fetches the app from its maker and has Windows install it for this person. */
  async function install(id, { tell = () => {}, signal } = {}) {
    const a = known(id); if (platform !== 'win32' || !a.files[arch]) throw new Error(`Get ${a.name} from its maker, ${a.maker}, then press the button again.`);
    const file = join(dir, `${a.name}-setup.msix`);
    try {
      await fetchFile(a, tell, signal);
      tell({ step: 'Checking who signed it' });
      const s = await ask(`$s = Get-AuthenticodeSignature -LiteralPath ${q(file)}; "$($s.Status)|$($s.SignerCertificate.Subject)"`, { signal, timeout: 300_000 });
      if (!s.startsWith('Valid|') || !a.signer.test(s.slice(6))) throw new Error(`The file is not signed by ${a.maker}, so it was not opened.`);
      tell({ step: 'Installing' });
      const add = `Add-AppxPackage -Path ${q(file)} -ForceApplicationShutdown:$false`;
      try { await ask(add, { timeout: 900_000, signal }); } catch (e) {
        if (signal?.aborted) throw e;
        if (!/0x80073D28|0x80070005|0x80073CF6|administrator|elevat|privilege|denied/i.test(e.message)) throw new Error(`Windows could not install ${a.name}. ${e.message.split('\n')[0].slice(0, 300)}`);
        // Its maker's package brings a service, which Windows only takes with the person's permission.
        tell({ step: 'Waiting for your yes in the Windows window' });
        const inner = Buffer.from(`$ErrorActionPreference='Stop'; ${add}`, 'utf16le').toString('base64');
        try { await ask(`$p = Start-Process -FilePath ${q(shell())} -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${inner}'; exit $p.ExitCode`, { timeout: 900_000, signal }); }
        catch (x) { if (signal?.aborted) throw x; throw new Error(/cancel/i.test(x.message) ? `Windows asked for permission to install ${a.name} and did not get it.` : `Windows could not install ${a.name}. ${x.message.split('\n')[0].slice(0, 300)}`); }
      }
      if (!(await look(id, true)).here) throw new Error(`Windows finished, but ${a.name} is not there for you. If someone else gave the permission, it was installed for them.`);
    } finally { await rm(file, { force: true }).catch(() => {}); }
  }
  /** Opens it. When it is open already it is closed first, because it reads its settings only when it starts. */
  async function open(id, restart = false) {
    const a = known(id), l = await look(id, true); if (!l.here) throw new Error(`${a.name} is not on this computer.`);
    if (l.open && restart) {
      await ask(`$at = ${q(`${l.place}\\`)}; $all = { @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($at, 'OrdinalIgnoreCase') }) }; & $all | ForEach-Object { [void]$_.CloseMainWindow() }; Start-Sleep -Milliseconds 1500; & $all | Stop-Process -Force -ErrorAction SilentlyContinue; for ($i = 0; $i -lt 40 -and (& $all).Count; $i++) { Start-Sleep -Milliseconds 250 }`);
    }
    const p = l.start ? start(join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [`shell:AppsFolder\\${l.start}`], { detached: true, stdio: 'ignore' }) : start(l.program, [], { detached: true, stdio: 'ignore' });
    await new Promise((ok, no) => { p.once('error', no); p.once('spawn', () => { p.unref(); ok(); }); }); kept.delete(id);
  }
  return { look, install, open };
}
