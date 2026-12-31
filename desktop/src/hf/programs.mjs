// Runs two programs for the person: hf, Hugging Face's own command, and uv, which starts Python
// scripts with everything they need. Both can be missing; uv is then fetched from the Python package
// index, checked against the sum below, and it brings hf along. Nothing goes through a shell.
import { createHash } from 'node:crypto';
import { chmod, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { spawn as start } from 'node:child_process';
import { delimiter, isAbsolute, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { onWindows } from './mcp.mjs';

export const UV = '0.14.0', HF = '2.8.0';
const HOST = 'https://files.pythonhosted.org/packages/';
export const PINS = {
  'win32-x64': ['bf/58/06a44d31faa6c149eb8ff52b5f8788a1a7ab49a99600d648c49c96d0f53d/uv-0.14.0-py3-none-win_amd64.whl', 'bf2aa77b0798ddc74520593c4a89f37deca603761eec08a792587a934f42ecb3'],
  'win32-arm64': ['e6/65/a1ecdbc0a69e69aaa5774e78c91db1574936e6a0c28de130b3e23f28ca23/uv-0.14.0-py3-none-win_arm64.whl', 'f16a8c333b11056609b5827f2ea7fe863fd73b6110cc8626bcb4ff1e848f34c5'],
  'linux-x64': ['82/2e/71128f4d8235d7d82560f0c9ab305f26880a2122e4402f464dff7aae14f1/uv-0.14.0-py3-none-manylinux2014_x86_64.manylinux_2_17_x86_64.whl', 'db600d1278ae358b79cad74f956e1e147a9d234303dbf67c2749bb9f0446bb66'],
  'linux-arm64': ['c3/9c/539451da25a0501c0512317f41678d73a97601e29693ea0737a4b3967c24/uv-0.14.0-py3-none-manylinux2014_aarch64.manylinux_2_17_aarch64.musllinux_1_1_aarch64.whl', '8e0f49f43a6b8dffa1101e53543e751f8ef2b89e2554b820dfd556bc4a4ae3c3'],
};
const LIMIT = 80 * 1024 * 1024;

/** One file out of a ZIP, found through the list at its end. */
export function fromZip(zip, wanted) {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('That is not a ZIP file.');
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('The ZIP file is damaged.');
    const how = zip.readUInt16LE(at + 10), packed = zip.readUInt32LE(at + 20), size = zip.readUInt32LE(at + 24), long = zip.readUInt16LE(at + 28), more = zip.readUInt16LE(at + 30), said = zip.readUInt16LE(at + 32), head = zip.readUInt32LE(at + 42);
    if (wanted(zip.toString('utf8', at + 46, at + 46 + long))) {
      const from = head + 30 + zip.readUInt16LE(head + 26) + zip.readUInt16LE(head + 28), bytes = zip.subarray(from, from + packed);
      const out = how === 0 ? bytes : how === 8 ? inflateRawSync(bytes, { maxOutputLength: 300 * 1024 * 1024 }) : null;
      if (!out || out.length !== size) throw new Error('The ZIP file is damaged.');
      return out;
    }
    at += 46 + long + more + said;
  }
  throw new Error('The program is not in the ZIP file.');
}

// Commands that only look. Everything else is asked about first.
const LOOKS = new Set(['list', 'ls', 'list-catalog', 'info', 'inspect', 'describe', 'hardware', 'logs', 'stats', 'env', 'version', 'whoami', 'card', 'leaderboard', 'search', 'read', 'preview', 'templates', 'quota', 'diff', 'parquet', 'wait', 'verify']);
// These print a token, wait for typing, or belong to another program. The app has a place of its own for each.
const NOT_HERE = ['auth token', 'auth login', 'auth switch', 'lfs-multipart-upload', 'update'];
// These open a shell on a computer of Hugging Face. hf says where it is, and the app talks to it line by line.
const SHELLS = ['jobs ssh', 'spaces ssh'];
/** Reads the address out of the line `hf … ssh --dry-run` prints. Nothing else of that line is used. */
export function shellAt(said) {
  const line = String(said).split(/\r?\n/).findLast((l) => /^ssh\s/.test(l.trim())) ?? '', m = /(?:\s-p (\d{1,5}))?\s'?([\w.][\w.-]*@[A-Za-z0-9][A-Za-z0-9.-]*)'?\s*$/.exec(line);
  return m ? { to: m[2], port: m[1] } : undefined;
}
/** Whether these parts may run here, and whether they only look. */
export function judge(kind, args, command = '') {
  if (!Array.isArray(args) || !args.length || args.length > 500 || args.some((a) => typeof a !== 'string' || a.length > 100_000 || a.includes('\0'))) return { ok: false, error: 'There is nothing to run.' };
  if (kind === 'uv') return ['run', 'tool'].includes(args[0]) ? { ok: true, asks: true } : { ok: false, error: 'Only uv run and uv tool can be started here.' };
  if (kind !== 'hf') return { ok: false, error: 'That program is not known.' };
  const words = String(command).split(' ').filter(Boolean);
  if (!words.length || words.some((w, i) => args[i] !== w || !/^[a-z][a-z-]*$/.test(w))) return { ok: false, error: 'That command is not known.' };
  if (NOT_HERE.some((n) => args.join(' ') === n || args.join(' ').startsWith(`${n} `))) return { ok: false, error: 'This one has a place of its own in the app.' };
  if (args.some((a) => /^--(token|profile)(=|$)/.test(a))) return { ok: false, error: 'The account in use is passed on by itself. Leave the token out.' };
  return { ok: true, asks: !LOOKS.has(words.at(-1)) || args.some((a) => /^--(local-dir|cache-dir)/.test(a)) };
}
/** How the line looks to a person. */
export const asLine = (parts) => parts.map((a) => (/^[\w./:=@%+,-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(' ');

export function createPrograms({ dir, fetch: send = fetch, token = () => undefined, config, emit = () => {}, env = process.env, platform = process.platform, arch = process.arch, spawn = start, pins = PINS, host = HOST, plan }) {
  const win = platform === 'win32', name = win ? 'uv.exe' : 'uv', own = join(dir, 'programs', `uv-${UV}`, name);
  const running = new Map();
  let fetching;
  const find = (what) => {
    if (win) { const p = onWindows(`${what}.exe`, env); return p && isAbsolute(p) ? p : ''; }
    for (const p of String(env.PATH ?? '').split(delimiter)) { const f = join(p, what); try { if (isAbsolute(p) && statSync(f).isFile()) return f; } catch { /* not here */ } }
    return '';
  };
  const uv = () => (existsSync(own) ? own : find('uv'));

  async function getUv(report) {
    const pin = pins[`${platform}-${arch}`];
    if (!pin) throw new Error('uv is not offered for this kind of computer. Install it from its own website.');
    const res = await send(host + pin[0], { signal: AbortSignal.timeout(300_000) });
    if (!res.ok) throw new Error(`uv could not be fetched (${res.status}).`);
    const all = Number(res.headers.get('content-length')) || 0, parts = [];
    let got = 0;
    for await (const c of res.body) { parts.push(c); got += c.length; if (got > LIMIT) throw new Error('uv is larger than it should be.'); report(got, all); }
    const zip = Buffer.concat(parts);
    if (createHash('sha256').update(zip).digest('hex') !== pin[1]) throw new Error('uv does not match the sum it should have, so it was not used.');
    const bytes = fromZip(zip, (n) => n.endsWith(`/scripts/${name}`)), folder = join(dir, 'programs', `uv-${UV}`);
    await mkdir(folder, { recursive: true });
    const fresh = `${own}.new`;
    await rm(fresh, { force: true });
    await writeFile(fresh, bytes); await chmod(fresh, 0o755); await rename(fresh, own);
  }
  const ready = (report) => (uv() ? Promise.resolve() : (fetching ??= getUv(report).finally(() => { fetching = undefined; })));

  /** What the program may see: the paths it needs, the settings of the Configuration page and the account in use. */
  function around() {
    const keep = win ? ['PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMFILES', 'PROCESSOR_ARCHITECTURE', 'TEMP', 'TMP', 'USERNAME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'COMSPEC'] : ['PATH', 'HOME', 'LANG', 'LOGNAME', 'SHELL', 'TMPDIR', 'USER', 'XDG_CACHE_HOME', 'XDG_DATA_HOME', 'XDG_CONFIG_HOME', 'LD_LIBRARY_PATH'];
    const out = {};
    for (const [k, v] of Object.entries(env)) if (keep.includes(k.toUpperCase()) || /^(HF_|CUDA|NVIDIA|ROCM|HSA_|UV_|SSL_|REQUESTS_CA|HTTPS?_PROXY$|NO_PROXY$)/i.test(k)) out[k] = v;
    const t = token();
    return { ...out, ...config.changed(), ...(t ? { HF_TOKEN: t } : {}), NO_COLOR: '1', PYTHONUTF8: '1', PYTHONUNBUFFERED: '1', COLUMNS: '140', HF_HUB_DISABLE_UPDATE_CHECK: '1' };
  }

  async function run({ key, kind, args, command, cwd }, allow = async () => true) {
    key = String(key ?? '');
    if (!key || running.has(key)) return { ok: false, error: 'It is running already.' };
    const verdict = judge(kind, args, command);
    if (!verdict.ok) return verdict;
    const folder = cwd ? String(cwd) : env.HOME ?? env.USERPROFILE ?? process.cwd();
    if (cwd && !(await stat(folder).then((s) => s.isDirectory(), () => false))) return { ok: false, error: 'That folder is not there.' };
    const line = asLine([kind, ...args]);
    if ((verdict.asks || cwd) && !(await allow({ line, folder, fetches: !uv() }))) return { ok: false, cancelled: true };
    // Training and benchmarks work this computer hard. The commands of hf only move files and settings.
    const pass = kind === 'uv' && plan ? await plan.enter({ kind: 'job', name: line.slice(0, 120), stop: () => running.get(key)?.stop() }) : undefined;
    if (pass && !pass.ok) return { ok: false, error: pass.error, needs: 'plan', held: pass.held };
    const t = token(), clean = (s) => (t ? s.replaceAll(t, '[token]') : s), one = { stop: () => { one.stopped = true; } };
    running.set(key, one);
    void (async () => {
      let code = null, error;
      try {
        const there = kind === 'hf' && find('hf');
        if (!there) await ready((got, all) => emit({ key, type: 'fetch', got, all }));
        if (one.stopped) throw new Error('It was stopped.');
        const [file, parts] = there ? [there, args] : [uv(), kind === 'hf' ? ['tool', 'run', '--from', `huggingface_hub==${HF}`, 'hf', ...args] : args];
        emit({ key, type: 'begin', line });
        const shell = SHELLS.includes(command) && !args.includes('--dry-run'); let heard = '';
        const go = (file, parts, talk = false) => new Promise((done, no) => {
          // A group of its own on Linux, so stopping it also stops what it started.
          const child = spawn(file, parts, { cwd: folder, env: around(), stdio: [talk ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true, detached: !win });
          if (talk) { child.stdin.on('error', () => {}); one.say = (text) => { child.stdin.write(`${text}\n`); emit({ key, type: 'out', text: `> ${clean(text)}\n` }); }; one.finish = () => child.stdin.end(); emit({ key, type: 'talk' }); }
          one.stop = () => { one.stopped = true; if (win) spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill()); else { try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill(); } setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* it has ended */ } }, 5000).unref(); } };
          // A token could be cut in two between messages, so the end of each is held back until the next.
          for (const [stream, type] of [[child.stdout, 'out'], [child.stderr, 'err']]) {
            let held = '';
            const tail = t ? t.length - 1 : 0;
            stream.setEncoding('utf8');
            const say = (all) => { held = clean(held); const cut = all ? held.length : Math.max(0, held.length - tail); if (cut) { if (shell && !talk && type === 'out') heard = (heard + held.slice(0, cut)).slice(-20_000); emit({ key, type, text: held.slice(0, cut) }); held = held.slice(cut); } };
            let soon;
            stream.on('data', (d) => { held += d; say(false); clearTimeout(soon); soon = setTimeout(() => say(true), 120); });
            stream.on('end', () => { clearTimeout(soon); say(true); });
          }
          child.on('error', no); child.on('close', done);
        });
        code = await go(file, shell ? [...parts, '--dry-run'] : parts);
        if (shell && code === 0 && !one.stopped) {
          const at = shellAt(heard), ssh = win ? join(env.SystemRoot ?? env.SYSTEMROOT ?? 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe') : find('ssh'), i = args.findIndex((a) => a === '-i' || a === '--identity-file'), mine = i >= 0 ? args[i + 1] : args.find((a) => a.startsWith('--identity-file='))?.slice(16);
          if (!at) throw new Error('hf did not say where that shell is.');
          if (!ssh || (win && !existsSync(ssh))) throw new Error('ssh is not on this computer. In Windows it is the optional feature OpenSSH Client.');
          // A new computer is remembered at its first visit, and one whose key changed later is refused. Nothing waits for typing that nobody sees.
          code = await go(ssh, ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ServerAliveInterval=30', ...(mine ? ['-i', mine] : []), ...(at.port ? ['-p', at.port] : []), at.to], true);
          if (code === 255 && !one.stopped) throw new Error('ssh could not get in. Your public key has to stand at huggingface.co/settings/keys, and its private half has to be on this computer without a passphrase or in the ssh agent.');
        }
      } catch (e) { error = clean(e.message); }
      running.delete(key); void pass?.done();
      emit({ key, type: 'end', code, error: one.stopped ? undefined : error, stopped: !!one.stopped });
    })();
    return { ok: true };
  }

  return {
    status: () => ({ uv: uv(), own: existsSync(own), hf: find('hf'), can: !!pins[`${platform}-${arch}`] || !!uv(), uvVersion: UV, hfVersion: HF, running: [...running.keys()] }),
    /** A line for a running shell; without one it is told that nothing more comes. */
    say: ({ key, text, end } = {}) => { const one = running.get(String(key)); if (!one?.say) return { ok: false, error: 'It does not listen now.' }; if (end) one.finish(); else if (typeof text !== 'string' || text.length > 100_000 || text.includes('\0')) return { ok: false, error: 'There is nothing to send.' }; else one.say(text); return { ok: true }; },
    run, stop: (key) => { running.get(String(key))?.stop(); return { ok: true }; },
    stopAll: () => { for (const r of running.values()) r.stop(); },
  };
}
