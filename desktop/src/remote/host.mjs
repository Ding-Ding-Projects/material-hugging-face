// Puts the hosted page up with Docker, on this computer or on another one that SSH reaches, and
// looks after it: started, updated, opened to the home network, stopped and taken away. Docker
// itself is only ever asked from here. Nothing in the container can reach it.
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HOST, nameOf, sshEnv, sshWhy, thereArgs } from '../local/far.mjs';
import { ask as deskArgs, image as imageArgs, LABEL, NAME, start as startArgs } from './host-commands.mjs';
import { pack } from './pack.mjs';

const away = () => new Error('That address is not one at home, so the page is not opened there. Use the address the computer has on your own network, such as 192.168.1.20, or its name with .local at the end.');
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const trouble = (message, needs) => Object.assign(new Error(message), { needs });
const NOT_HOME = /^(vEthernet|docker|br-|veth|virbr|vmnet|VMware|VirtualBox|Tailscale|ZeroTier|tun|tap|utun|wg|ham)/i;
/** The addresses this computer has on its own network, the most usual kind first. */
export const lan = (all = networkInterfaces()) => { const kind = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 2); return Object.entries(all).filter(([n]) => !NOT_HOME.test(n)).flatMap(([, l]) => l).filter((i) => i.family === 'IPv4' && !i.internal && !/^169\.254\./.test(i.address)).map((i) => i.address).sort((a, b) => kind(a) - kind(b)); };
const free = (port) => new Promise((ok) => { const s = createServer().once('error', () => ok(false)).listen(port, '0.0.0.0', () => s.close(() => ok(true))); });
async function port(wanted, not = []) { for (let p = wanted; p < wanted + 50; p++) if (!not.includes(p) && await free(p)) return p; throw new Error('No free port was found. Choose one yourself.'); }

export function createHosting({ files, need, version, name = NAME, env = process.env, home = lan, patience = 40_000 }) {
  const atHome = async (host) => (await import(pathToFileURL(join(files.server, 'server', 'certificate.mjs')).href)).atHome(host);
  /** Docker's own program. What it should not show in a list of programs goes in through the pipe. */
  const docker = (where, args, { input, line, limit = 90_000, job } = {}) => new Promise((ok) => {
    const p = spawn('docker', [...thereArgs(where), ...args], { windowsHide: true, env: { ...env, ...sshEnv(where) } }); let out = '', err = '', half = '';
    const t = setTimeout(() => p.kill(), limit), hear = (c) => { if (!line) return; half += c; const l = half.split(/\r?\n/); half = l.pop(); for (const x of l) if (x.trim()) line(x.trim()); };
    if (job) job.kill = () => p.kill();
    p.stdout.on('data', (c) => { out += c; hear(c); }); p.stderr.on('data', (c) => { err += c; hear(c); }); p.stdin.on('error', () => {});
    p.on('error', (e) => { clearTimeout(t); ok({ ok: false, out, err: e.message, missing: e.code === 'ENOENT' }); }); p.on('close', (code) => { clearTimeout(t); if (job) job.kill = undefined; ok({ ok: code === 0, out: out.trim(), err: err.trim() }); }); p.stdin.end(input ?? '');
  });
  const why = (where, r) => (where ? sshWhy(where, r.err) : '') || r.err.slice(0, 300) || 'Docker did not answer.';
  const must = async (where, args, o) => { const r = await docker(where, args, o); if (!r.ok) throw new Error(why(where, r)); return r.out; };
  const boxes = async (where) => {
    const r = await docker(where, ['ps', '--all', '--filter', `label=${LABEL}`, '--format', '{{json .}}'], { limit: where ? 30_000 : 15_000 });
    if (!r.ok) return { docker: r.missing ? 'missing' : 'stopped', why: where ? why(where, r) : undefined, list: [] };
    return { docker: 'running', list: r.out.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((c) => c.Names === name || c.Names.startsWith(`${name}-`)).map((c) => ({ name: c.Names, state: c.State, since: Date.parse(String(c.CreatedAt).replace(/ [A-Z]{2,5}$/, '')) || undefined, image: c.Image, version: new RegExp(`${LABEL.replaceAll('.', '\\.')}=([^,]*)`).exec(c.Labels)?.[1] ?? '', here: Number(/127\.0\.0\.1:(\d+)->8080/.exec(c.Ports)?.[1]) || 0, far: Number(/:(\d+)->8443/.exec(c.Ports)?.[1]) || 0 })) };
  };
  const place = (where) => { if (where && !HOST.test(where)) throw new Error('Write the other computer as name@address, such as pat@192.168.1.20.'); return where || ''; };
  /** One question to the server inside. */
  async function desk(where, o) { const r = await docker(where, deskArgs(name), { input: JSON.stringify(o), limit: 30_000 }); let v; try { v = JSON.parse(r.out); } catch { throw new Error(why(where, r)); } if (!v.ok) throw Object.assign(new Error(v.code === 'closed' ? 'This page has an owner already.' : v.code === 'username' ? 'That username cannot be used.' : 'The page did not take that.'), { code: v.code }); return v; }
  const inside = async (where, box, o) => { const r = await docker(where, deskArgs(box), { input: JSON.stringify(o), limit: 20_000 }); try { return JSON.parse(r.out); } catch { return { ok: false }; } };
  async function answers(where, box) { const until = Date.now() + patience; while (Date.now() < until) { const s = await inside(where, box, { do: 'state' }); if (s.ok) return s; if (/^(exited|dead)$/.test((await docker(where, ['inspect', '--format', '{{.State.Status}}', box])).out)) return undefined; await pause(400); } return undefined; }
  const drop = async (where, box) => { for (let i = 0; i < 20; i++) { await docker(where, ['rm', '--force', box]); const r = await docker(where, ['ps', '--all', '--quiet', '--filter', `name=^/?${box}$`]); if (r.ok && !r.out) return; await pause(400); } };
  const images = async (where, keep) => { const r = await docker(where, ['images', '--filter', `label=${LABEL}`, '--format', '{{.Repository}}:{{.Tag}}']); for (const i of r.out.split('\n').filter((x) => x.startsWith(`${name}:`) && x !== keep)) await docker(where, ['rmi', i]); };

  /** A new container takes the place of the one that runs. If it does not answer, the one before comes back. */
  async function swap(where, o) {
    const old = (await boxes(where)).list.find((b) => b.name === name), before = `${name}-before`; await drop(where, before);
    if (old) { await docker(where, ['stop', '--time', '5', name]); await must(where, ['rename', name, before]); }
    const r = await docker(where, startArgs({ name, volume: name, version, ...o })), s = r.ok ? await answers(where, name) : undefined;
    if (s) { await drop(where, before); return s; }
    const said = r.ok ? (await docker(where, ['logs', '--tail', '5', name])).out : r.err; await drop(where, name);
    if (old) { await docker(where, ['rename', before, name]); if (old.state === 'running') await docker(where, ['start', name]); }
    if (/port is already allocated|address already in use|ports are not available/i.test(said)) throw trouble('That port is in use by another program. Choose another one.', 'port');
    throw new Error(`The page did not start${old ? ', so the one before runs again' : ''}. ${where ? sshWhy(where, said) || said.slice(0, 300) : said.slice(0, 300)}`.trim());
  }
  const names = (where) => (where ? [nameOf(where)] : home());
  let told = ''; // the addresses it was given last, so that ones it does not take are not offered again and again

  return {
    place, desk, names,
    /** What is there: Docker, the container, and what the server inside says. */
    async look(where = '') {
      const b = await boxes(place(where)), box = b.list.find((x) => x.name === name); if (!box) return { docker: b.docker, why: b.why };
      let s; if (box.state === 'running') { s = await inside(where, name, { do: 'state' }); if (s.ok && box.far) { const l = names(where); if (l.length && l.join() !== s.hosts.join() && l.join() !== told) { told = l.join(); await inside(where, name, { do: 'hosts', hosts: l }); s = await inside(where, name, { do: 'state' }); } } }
      return { docker: b.docker, box, state: s?.ok ? s : undefined };
    },
    /**
     * The one press. Everything missing is fetched, and each step is told as it happens. An owner that was typed in
     * arrives scrambled, and one that exists already is never written over.
     */
    async host({ where = '', here, far, owner, open = false }, job) {
      const step = (id, note = '') => { for (const s of job.steps) if (s.state === 'running') s.state = 'done'; const s = job.steps.find((x) => x.id === id); if (s) Object.assign(s, { state: 'running', note }); job.tell(); }, note = (t) => { const s = job.steps.find((x) => x.state === 'running'); if (s) s.note = t; job.tell(); };
      const checked = () => { if (job.stopped) throw trouble('Stopped.', 'stopped'); };
      place(where); job.steps = ['docker', 'files', 'build', 'start', ...(owner ? ['owner'] : []), ...(open || where ? ['home'] : [])].map((id) => ({ id, state: 'waiting', note: '' }));
      // The page's certificate is good for addresses at home only, so another one is turned down before anything is made.
      if (where && !(await atHome(nameOf(where)))) throw away();
      step('docker'); let b = await boxes(where);
      if (b.docker !== 'running') { if (where) throw new Error(b.why || 'Docker is not running there. Start it, then try again.'); await need('docker', (t) => note(t.step ?? '')); b = await boxes(where); if (b.docker !== 'running') throw new Error('Docker is not running. Start it, then try again.'); }
      note((await docker(where, ['version', '--format', '{{.Server.Version}}'])).out); checked();
      const was = b.list.find((x) => x.name === name); let known;
      if (was?.state === 'running') known = await inside(where, name, { do: 'state' });
      // From afar nobody could register: the plain door of that computer is its own alone.
      if (where && !owner && !known?.owner) throw trouble('On another computer the owner is chosen here first. Type a username and a password.', 'owner');
      step('files', version); const dir = await pack(files); let tag = `${name}:${Date.now().toString(36)}`;
      try {
        checked(); step('build'); const lines = [];
        const r = await docker(where, imageArgs({ tag, dir, version, quiet: false }), { limit: 20 * 60_000, job, line: (l) => { lines.push(l); if (lines.length > 60) lines.shift(); const m = /^#\d+ \[\s*(\d+)\/(\d+)\]/.exec(l), d = /([\d.]+)([kM]B) \/ ([\d.]+)([kM]B)/.exec(l); if (m) note(`${m[1]} / ${m[2]}`); else if (d) note(d[0]); } });
        checked(); if (!r.ok) throw new Error(`Docker could not build the page. ${(where ? sshWhy(where, r.err) : '') || lines.filter((l) => /error|failed|denied|no space/i.test(l)).slice(-2).join(' ').slice(0, 400) || lines.at(-1) || ''}`.trim());
      } finally { await rm(dir, { recursive: true, force: true }); }
      step('start');
      if (was?.state === 'running') { // The new one has to answer somewhere quiet before the one that runs is touched.
        const trial = `${name}-trial`; await drop(where, trial); await docker(where, ['volume', 'rm', trial]);
        const t = await docker(where, startArgs({ name: trial, volume: trial, image: tag, version, here: '' })), good = t.ok && await answers(where, trial); await drop(where, trial); await docker(where, ['volume', 'rm', trial]);
        if (!good) { await docker(where, ['rmi', tag]); throw new Error(`The new version did not answer, so the one before still runs. ${t.err}`.trim()); } checked();
      }
      const kept = !was && (await docker(where, ['volume', 'inspect', name])).ok, old = was ?? {}, wantFar = !!(where || open || old.far);
      const a = here || old.here || (where ? 8787 : await port(8787)), z = wantFar ? far || old.far || (where ? 8788 : await port(8788, [a])) : 0;
      if (a === z) throw trouble('The two ports have to be different.', 'port');
      try {
      let s = await swap(where, { image: tag, here: a, far: z }); if (s.version && version && s.version !== version) job.odd = s.version;
      if (owner) { step('owner'); if (!s.owner) { await desk(where, { do: 'owner', username: owner.username, word: owner.word }); } else job.kept = s.owner.name; }
      if (z) { step('home', names(where)[0] ?? ''); const h = await desk(where, { do: 'hosts', hosts: names(where) }); if (where && !h.hosts.length) throw away(); }
      s = await desk(where, { do: 'state' }); if (z && !s.owner) s = await swap(where, { image: tag, here: a }); // never open without an owner
      await images(where, tag); for (const x of job.steps) x.state = 'done'; job.tell();
      return { here: a, far: s.owner ? z : 0, state: s };
      } catch (e) { // A first try that failed leaves nothing behind that the app would not know of.
        if (!was) { await drop(where, name); if (!kept) await docker(where, ['volume', 'rm', name]); await docker(where, ['rmi', tag]); } throw e;
      }
    },
    /** Opens or shuts the door to the home network. The page is gone for a few seconds. */
    async open(where, on, { far } = {}) {
      const now = (await boxes(place(where))).list.find((b) => b.name === name); if (!now || now.state !== 'running') throw new Error('The page is not running.'); if (!!now.far === on) return { here: now.here, far: now.far };
      if (where && !on) throw new Error('On another computer the page is only reached over the home network. Stop it to close it.');
      if (on && !(await desk(where, { do: 'state' })).owner) throw trouble('Somebody has to register first. Until then only this computer reaches the page.', 'owner');
      const z = on ? far || await port(8788, [now.here]) : 0; await swap(where, { image: now.image, here: now.here, far: z, version: now.version }); if (on) await desk(where, { do: 'hosts', hosts: names(where) }); return { here: now.here, far: z };
    },
    async start(where) { await must(place(where), ['start', name]); if (!(await answers(where, name))) throw new Error('The page did not answer.'); },
    async stop(where) { await must(place(where), ['stop', '--time', '5', name]); },
    /** Takes away the container, its memory with the account and the computers, and its image. Nothing else. */
    async remove(where) { for (const b of (await boxes(place(where))).list) await drop(where, b.name); await docker(where, ['volume', 'rm', name]); await images(where); },
  };
}
