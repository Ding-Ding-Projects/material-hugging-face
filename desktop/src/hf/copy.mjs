// A copy of a repository made by way of this computer, for when Hugging Face does not copy it
// itself: the files are fetched, a new repository is made, and they are sent as one commit.
import { mkdir, mkdtemp, rm, statfs } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { commit } from './commit.mjs';
import { explain, failure } from './client.mjs';
import { byId } from './ops.mjs';

const prefix = { model: '', dataset: 'datasets/', space: 'spaces/', kernel: 'kernels/' };
export async function copyRepo({ client, config, tmp }, { type = 'model', from, to, owner, visibility = 'private', sdk }, { report = () => {}, signal } = {}) {
  let dir;
  try {
    if (!(type in prefix)) return { ok: false, error: 'That kind of repository is not known.' };
    const [space, name] = String(to).split('/'), hub = config.hosts().hub.replace(/\/+$/, '');
    report({ step: 'asking', sent: 0, total: 0 });
    const files = [];
    let page = await client.call(byId('repo.tree'), { repo_type: type, repo_id: from, revision: 'main', path: '', recursive: true });
    for (;;) { if (!page.ok) return page; files.push(...page.data.filter((f) => f.type === 'file')); if (!page.next) break; page = await client.page(page.next); }
    if (!files.length) return { ok: false, error: 'That repository has no files to copy.' };
    const total = files.reduce((n, f) => n + f.size, 0);
    await mkdir(tmp, { recursive: true });
    const disk = await statfs(tmp).catch(() => null);
    if (disk && disk.bavail * disk.bsize < total * 1.05) return { ok: false, error: `The files need ${Math.ceil(total / 1e9)} GB of room on this computer while they are copied, and there is less.` };
    dir = await mkdtemp(join(tmp, 'copy-'));
    let got = 0;
    for (const f of files) {
      if (f.path.split('/').some((p) => p === '..' || !p || p === '.git')) return { ok: false, error: `"${f.path}" is not a path that can be copied.` };
      const to2 = join(dir, 'files', ...f.path.split('/'));
      await mkdir(dirname(to2), { recursive: true });
      const res = await client.raw(`${hub}/${prefix[type]}${from}/resolve/main/${f.path.split('/').map(encodeURIComponent).join('/')}`, { signal, ms: 0 });
      if (!res.ok) return { ok: false, status: res.status, ...explain(res.status, res.headers.get('x-error-code'), res.headers.get('x-error-message')) };
      const flow = Readable.fromWeb(res.body); flow.on('data', (c) => { got += c.length; report({ step: 'fetching', sent: got, total, file: f.path }); });
      await pipeline(flow, createWriteStream(to2), { signal });
    }
    const made = await client.call(byId('repo.create'), { name, ...(space !== owner ? { organization: space } : {}), type, visibility, ...(type === 'space' ? { sdk: sdk ?? 'static' } : {}) });
    if (!made.ok) return made;
    const r = await commit({ client, config }, { type, repo: to, title: `Copy of ${from}`, ops: files.map((f) => ({ add: f.path, from: join(dir, 'files', ...f.path.split('/')) })) }, { report, signal });
    return r.ok ? { ...r, files: files.length } : { ...r, error: `${to} was made, but the files did not all arrive. ${r.error}` };
  } catch (e) { return { ok: false, ...failure(e) }; }
  finally { if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
