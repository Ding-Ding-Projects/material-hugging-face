// What Docker is asked for. The container gets no folder of the computer, no way to Docker itself,
// no extra rights and nothing to write on but its own small volume.
export const LABEL = 'material-hugging-face.remote', NAME = 'material-hugging-face-remote';
export const image = ({ tag, dir, version = '', quiet = true }) => ['build', ...(quiet ? ['--quiet'] : ['--progress', 'plain']), '--tag', tag, '--label', `${LABEL}=${version || 'yes'}`, dir];
/** `here` is a port for this computer only. `far` is the port of the home network, and is missing while that is off. */
export const start = ({ name = NAME, image: tag, volume = name, here, far, version = '' }) => [
  'run', '--detach', '--name', name, '--label', `${LABEL}=${version || 'yes'}`, '--restart', 'unless-stopped', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '100', '--memory', '512m',
  '--tmpfs', '/tmp:size=16m', '--tmpfs', '/run/desk:uid=1000,gid=1000,mode=0700,size=1m', '--volume', `${volume}:/data`, '--env', `MHF_REMOTE_VERSION=${version}`,
  '--publish', `127.0.0.1:${here}:8080`, ...(far ? ['--publish', `${far}:8443`] : []), tag,
];
export const ask = (name = NAME) => ['exec', '-i', name, 'node', 'server/desk.mjs'];
