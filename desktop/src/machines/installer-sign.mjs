// Signs what was built with a certificate that is on this computer already. The private key never leaves
// Windows: the app names the certificate, and Windows signs and says afterwards what it thinks of the result.
import { quoted } from './disks.mjs';
import { problem } from './problem.mjs';

// Started from a newer PowerShell, the one of Windows would look for its modules in the wrong place and have no certificates.
const ask = (run, script, timeoutMs = 60_000) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`$ErrorActionPreference='Stop'; $env:PSModulePath="$PSHOME\\Modules"; Import-Module Microsoft.PowerShell.Security; [Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`, 'utf16le').toString('base64')], { timeoutMs });
const THUMB = /^[0-9A-F]{40}$/;
export const STAMP = 'http://timestamp.digicert.com';

/** The certificates of this account that may sign programs and have their private key. */
export async function certificates(run) {
  const r = await ask(run, `ConvertTo-Json -Compress -InputObject @(Get-ChildItem Cert:\\CurrentUser\\My -CodeSigningCert | Where-Object { $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date) } | ForEach-Object { [pscustomobject]@{ id = $_.Thumbprint; name = $_.GetNameInfo('SimpleName', $false); until = $_.NotAfter.ToString('yyyy-MM-dd') } })`);
  if (!r.ok) throw problem('Windows did not list its certificates.', 'Windows 冇列出佢嘅證書。');
  const list = JSON.parse(r.output.trim() || '[]');
  return list.filter((c) => THUMB.test(c.id)).map((c) => ({ id: c.id, name: String(c.name), until: String(c.until) }));
}

/** Who a certificate says it belongs to, letter for letter. A package has to name the same. */
export async function subjectOf(run, { id }) {
  if (!THUMB.test(id ?? '')) throw problem('Choose a certificate.', '揀一張證書。');
  const r = await ask(run, `(Get-Item ${quoted(`Cert:\\CurrentUser\\My\\${id}`)}).Subject`);
  if (!r.ok || !r.output.trim()) throw problem('Windows did not list its certificates.', 'Windows 冇列出佢嘅證書。');
  return r.output.trim();
}

/** Signs one file and answers with what Windows itself says about it then. */
export async function sign(run, file, { id, stamp }) {
  if (!THUMB.test(id ?? '')) throw problem('Choose a certificate.', '揀一張證書。');
  const r = await ask(run, `$c = Get-Item ${quoted(`Cert:\\CurrentUser\\My\\${id}`)}; $s = Set-AuthenticodeSignature -LiteralPath ${quoted(file)} -Certificate $c -HashAlgorithm SHA256${stamp ? ` -TimestampServer ${quoted(STAMP)}` : ''}; $s = Get-AuthenticodeSignature -LiteralPath ${quoted(file)}; ConvertTo-Json -Compress -InputObject ([pscustomobject]@{ status = [string]$s.Status; by = $s.SignerCertificate.Thumbprint; stamped = [bool]$s.TimeStamperCertificate; says = $s.StatusMessage })`, 180_000);
  let s; try { s = JSON.parse(r.output); } catch { /* told below */ }
  if (!r.ok || s?.by !== id || (stamp && !s.stamped)) throw problem(`It was built but could not be signed: ${(s?.says || r.error || 'Windows did not say why.').slice(0, 300)}`, `整好咗但係簽唔到名：${(s?.says || r.error || 'Windows 冇講點解。').slice(0, 300)}`);
  return s.status === 'Valid' ? 'valid' : 'untrusted';
}
