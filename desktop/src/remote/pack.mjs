// Puts the files for the image together: the server, and the finished page. The page's fonts are
// the app's own, so the installer holds them once and they are taken from there.
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

async function each(from, to) { for (const e of await readdir(from, { withFileTypes: true })) { const a = join(from, e.name), b = join(to, e.name); if (e.isDirectory()) await each(a, b); else { await mkdir(dirname(b), { recursive: true }); await writeFile(b, await readFile(a)); } } }
/** Gives a new folder with everything in it. Whoever asked removes it. */
export async function pack({ server, dist, ui, into = tmpdir() }) {
  const dir = await mkdtemp(join(into, 'mhf-remote-')); 
  try {
    await each(join(server, 'server'), join(dir, 'server')); await each(join(server, 'shared'), join(dir, 'shared')); await each(dist, join(dir, 'web')); await writeFile(join(dir, 'Dockerfile'), await readFile(join(server, 'Dockerfile')));
    const borrowed = await readFile(join(dist, 'from-app.json'), 'utf8').then(JSON.parse, () => []); for (const f of borrowed) { if (!/^[\w.-]+$/.test(f)) throw new Error('A file of the page has an odd name.'); await writeFile(join(dir, 'web/assets', f), await readFile(join(ui, 'assets', f))); }
    await rm(join(dir, 'web/from-app.json'), { force: true }); return dir;
  } catch (e) { await rm(dir, { recursive: true, force: true }); throw e; }
}
