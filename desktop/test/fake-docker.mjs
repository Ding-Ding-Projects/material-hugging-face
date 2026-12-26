// Stands in for Docker: keeps what it was asked in a file, and runs the stand-in for Java in the lent folder.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const [what, ...more] = process.argv.slice(2), note = process.env.FAKE_DOCKER_LOG;
const before = existsSync(note) ? 1 : 0;
appendFileSync(note, `${JSON.stringify([what, ...more])}\n`);
if (what === 'version') console.log('28.0.0');
else if (what === 'image') process.exit(before && process.env.FAKE_DOCKER_IMAGE === 'no' ? 1 : 0);
else if (what === 'ps' && process.env.FAKE_DOCKER_LEFT) console.log('abc');
else if (what === 'run') {
  const folder = more[more.indexOf('-v') + 1].replace(/:\/server$/, ''), args = more.slice(more.indexOf('java') + 1);
  const child = spawn(process.execPath, [fileURLToPath(new URL('./fake-java.mjs', import.meta.url)), ...args], { cwd: folder, stdio: 'inherit' });
  child.on('close', (c) => process.exit(c ?? 1));
}
