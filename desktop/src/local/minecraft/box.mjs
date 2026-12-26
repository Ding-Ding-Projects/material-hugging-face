// A server in a Docker container of this computer. The folder of the server is lent to the container, and
// Docker's own program stands where Java would, so the console, stopping and backups work the same way.
import { execFile, spawn } from 'node:child_process';
import { refuse } from './say.mjs';

/** The Java images that are published; a server gets the lowest one that is new enough. */
const JAVAS = [8, 11, 17, 21, 25];
export const image = (java) => `eclipse-temurin:${JAVAS.find((v) => v >= java) ?? java}-jre`;
export const boxName = (id) => `material-minecraft-${id}`;

export function createBoxes({ docker = { command: 'docker', prefix: [] }, tell = () => {} } = {}) {
  const ask = (args, timeout = 30_000) => new Promise((done) => execFile(docker.command, [...docker.prefix, ...args], { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (e, out, err) => done({ ok: !e, out: String(out).trim(), err: e ? String(err || e.message).trim() : '', missing: e?.code === 'ENOENT' })));
  const state = async () => { const r = await ask(['version', '--format', '{{.Server.Version}}'], 15_000); return r.ok && r.out ? 'running' : r.missing ? 'missing' : 'stopped'; };
  const runs = async (id) => { const r = await ask(['ps', '-q', '--filter', `name=^/?${boxName(id)}$`]); return r.ok && !!r.out; };
  let fetching;
  async function need(name) {
    if ((await ask(['image', 'inspect', '--format', '{{.Id}}', name])).ok) return;
    fetching ??= (async () => { tell({ name }); try { const r = await ask(['pull', '--quiet', name], 20 * 60_000); if (!r.ok) refuse(`Docker could not fetch ${name}: ${r.err.slice(-300)}`, `Docker 攞唔到 ${name}：${r.err.slice(-300)}`); } finally { fetching = undefined; tell(null); } })();
    await fetching;
  }
  return {
    state, runs,
    async start({ id, files, java, memoryMb, port, args }) {
      const now = await state();
      if (now !== 'running') refuse(now === 'missing' ? 'Docker is not installed. Install Docker, or run this server without it.' : 'Docker is not running. Start it, then start the server.', now === 'missing' ? '未裝 Docker。裝咗先，或者唔用 Docker 行呢個伺服器。' : 'Docker 未開。開咗先再開伺服器。');
      if (await runs(id)) refuse(`A container of this server still runs. Stop it first with: docker stop ${boxName(id)}`, `呢個伺服器嘅容器仲行緊。先停咗佢：docker stop ${boxName(id)}`);
      const name = image(java); await need(name);
      await ask(['rm', '-f', boxName(id)]);
      const who = process.getuid ? ['--user', `${process.getuid()}:${process.getgid()}`] : [];
      // Java takes more than its heap, so the container gets a quarter more and some room for threads.
      return spawn(docker.command, [...docker.prefix, 'run', '--rm', '-i', '--name', boxName(id), '--label', 'material-hugging-face.minecraft', '--memory', `${Math.ceil(memoryMb * 1.25) + 512}m`, '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--stop-timeout', '60', ...who, '-p', `${port}:${port}`, '-v', `${files}:/server`, '-w', '/server', '-e', 'HOME=/server', name, 'java', `-Xmx${memoryMb}M`, ...args, 'nogui'], { stdio: 'pipe', windowsHide: true });
    },
    kill: (id) => ask(['kill', boxName(id)]),
  };
}
