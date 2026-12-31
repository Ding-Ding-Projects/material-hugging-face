// Starts a program together with everything it will start later, so that one stop ends all of it.
// On Windows that is a job object of the system, held by one small helper; on Linux every process
// carries a mark in its surroundings, which also finds those whose parent has gone.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const MARK = 'MHF_SESSION_MARK';
// Closing the helper closes its jobs, and closing a job ends what is in it. So nothing outlives this app.
const HELPER = `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Jobs {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr j, int c, IntPtr p, uint l);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateJobObject(IntPtr j, uint c);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(uint a, bool i, int id);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr j, int c, IntPtr p, uint l, IntPtr r);
  public static IntPtr Make(int id) {
    IntPtr j = CreateJobObject(IntPtr.Zero, null); if (j == IntPtr.Zero) throw new Exception("job " + Marshal.GetLastWin32Error());
    int size = IntPtr.Size == 8 ? 144 : 112; IntPtr p = Marshal.AllocHGlobal(size); for (int i = 0; i < size; i++) Marshal.WriteByte(p, i, 0);
    Marshal.WriteInt32(p, 16, 0x2000); bool ok = SetInformationJobObject(j, 9, p, (uint)size); Marshal.FreeHGlobal(p); if (!ok) throw new Exception("limit " + Marshal.GetLastWin32Error());
    IntPtr h = OpenProcess(0x0101, false, id); if (h == IntPtr.Zero) throw new Exception("open " + Marshal.GetLastWin32Error());
    ok = AssignProcessToJobObject(j, h); int e = Marshal.GetLastWin32Error(); CloseHandle(h); if (!ok) throw new Exception("assign " + e); return j;
  }
  public static void End(IntPtr j) { TerminateJobObject(j, 1); CloseHandle(j); }
  public static int Count(IntPtr j) { IntPtr p = Marshal.AllocHGlobal(64); bool ok = QueryInformationJobObject(j, 1, p, 48, IntPtr.Zero); int n = ok ? Marshal.ReadInt32(p, 40) : -1; Marshal.FreeHGlobal(p); return n; }
}
'@
$jobs = @{}
[Console]::Out.WriteLine('ready')
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $w = $l.Split(' '); try {
    if ($w[1] -eq 'make') { $jobs[$w[2]] = [Jobs]::Make([int]$w[3]); $r = 'ok' }
    elseif ($w[1] -eq 'end') { if ($jobs.ContainsKey($w[2])) { [Jobs]::End($jobs[$w[2]]); $jobs.Remove($w[2]) }; $r = 'ok' }
    elseif ($w[1] -eq 'count') { $r = 'ok ' + $(if ($jobs.ContainsKey($w[2])) { [Jobs]::Count($jobs[$w[2]]) } else { 0 }) }
  } catch { $r = 'no ' + $_.Exception.Message.Replace([char]10, ' ').Replace([char]13, ' ') }
  [Console]::Out.WriteLine($w[0] + ' ' + $r)
}`;

let helper;
function jobs() {
  if (helper) return helper;
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^psmodulepath$/i.test(k)) delete env[k];
  const p = spawn(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(HELPER, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
  const wait = new Map(); let n = 0, begun, failed, err = '';
  const ready = new Promise((ok, no) => { begun = ok; failed = no; }); ready.catch(() => {});
  p.stderr.on('data', (d) => { err = (err + d).slice(-2000); }); p.stdin.on('error', () => {});
  createInterface({ input: p.stdout }).on('line', (l) => { if (l === 'ready') return begun(); const [, id, how, rest] = /^(\d+) (ok|no) ?(.*)$/.exec(l) ?? [], w = wait.get(id); wait.delete(id); if (w) (how === 'ok' ? w.ok(rest) : w.no(new Error(rest))); });
  const gone = () => { if (helper?.p === p) helper = undefined; const e = new Error(`Windows did not let this app hold the programs of a session together. ${err.split('\n')[0]}`.trim()); failed(e); for (const w of wait.values()) w.no(e); wait.clear(); };
  p.once('error', gone); p.once('exit', gone);
  helper = { p, async call(...words) { await ready; const id = String(++n); return new Promise((ok, no) => { wait.set(id, { ok, no }); p.stdin.write(`${[id, ...words].join(' ')}\n`); }); }, close: () => p.stdin.end() };
  return helper;
}
/** Every process of this computer that carries the mark. Those of other people cannot be read, and are not ours. */
async function marked(mark) {
  const out = [], want = Buffer.from(`${MARK}=${mark}`);
  for (const d of await readdir('/proc').catch(() => [])) if (/^\d+$/.test(d)) { const e = await readFile(`/proc/${d}/environ`).catch(() => undefined); if (e?.includes(want)) out.push(Number(d)); }
  return out;
}
const kill = (pid, how) => { try { process.kill(pid, how); } catch { /* gone already */ } };

/** On Linux: ends what an app that went away without closing has left behind. The mark says which app it was. */
export async function sweep(alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }) {
  let n = 0; for (const d of await readdir('/proc').catch(() => [])) if (/^\d+$/.test(d) && Number(d) !== process.pid) { const e = await readFile(`/proc/${d}/environ`, 'latin1').catch(() => ''), m = new RegExp(`(?:^|\0)${MARK}=(\\d+)\\.`).exec(e); if (m && !alive(Number(m[1]))) { kill(Number(d), 'SIGTERM'); n++; } } return n;
}
let swept = false;

/** Starts the program. ready is true once later programs are held too; end() stops all of them. */
export function startTree(command, args, { cwd, env = process.env, platform = process.platform } = {}) {
  if (!swept && platform === 'linux') { swept = true; void sweep(); }
  const mark = `${process.pid}.${randomBytes(9).toString('hex')}`, child = spawn(command, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...env, [MARK]: mark }, detached: platform !== 'win32' });
  child.stdin.on('error', () => {}); let over = false; child.once('exit', () => { over = true; }); child.once('error', () => { over = true; });
  const ready = platform === 'win32' ? new Promise((ok, no) => { child.once('error', no); child.once('spawn', () => jobs().call('make', mark, String(child.pid)).then(ok, no)); }) : new Promise((ok, no) => { child.once('error', no); child.once('spawn', ok); });
  ready.catch(() => {});
  return {
    child, ready, over: () => over,
    async count() { return platform === 'win32' ? Number(await jobs().call('count', mark).catch(() => 0)) || 0 : (await marked(mark)).length; },
    async end() {
      if (platform === 'win32') {
        await ready.catch(() => {}); await jobs().call('end', mark).catch(() => {});
        if (!over) await new Promise((ok) => execFile(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => ok()));
        return;
      }
      if (child.pid) { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone already */ } }
      for (const p of await marked(mark)) kill(p, 'SIGTERM');
      for (let i = 0; i < 12; i++) { const l = await marked(mark); if (!l.length) return; await new Promise((r) => setTimeout(r, 100)); if (i > 4) for (const p of l) kill(p, 'SIGKILL'); }
    },
  };
}
export const closeTrees = () => { helper?.close(); };
