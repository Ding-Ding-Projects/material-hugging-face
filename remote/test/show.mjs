// Starts the page with three made-up computers, to look at and to try by hand:
//   npm run build -w remote && node remote/test/show.mjs
// The owner is "Owner" with the password "warm-dumplings-at-noon", unless --empty is given.
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemote } from '../server/app.mjs';
import { scramble } from '../shared/words.mjs';
import { createLink, join, lookAt } from '../../desktop/src/remote/link.mjs';
import { standIn } from './stand-in.mjs';

export async function show({ here = 8787, far = 8788, empty = false, slow } = {}) {
  const dir = await mkdtemp(path(tmpdir(), 'mhf-show-')), r = await createRemote({ dir, web: fileURLToPath(new URL('../dist', import.meta.url)), socket: process.platform === 'win32' ? undefined : path(dir, 'desk'), version: '0.1.0', log: console.error });
  const p = await r.listen({ here, far, host: '127.0.0.1' }), address = `http://localhost:${p.here}`, links = [], stands = []; if (empty) return { address, r, close: () => r.close() };
  await r.manage({ do: 'owner', username: 'Owner', word: await scramble('warm-dumplings-at-noon') });
  for (const [name, system, level, o] of [['Studio PC', 'Windows 11, RTX 3070 Ti, 80 GB', 'control', {}], ['Kitchen laptop', 'Windows 11, no graphics card, 16 GB', 'look', { empty: true }], ['Old gaming PC', 'Windows 10, GTX 1660, 32 GB', 'control', { gone: true }]]) {
    const entry = await join({ address, print: await lookAt(address), username: 'owner', password: 'warm-dumplings-at-noon', name, system }), s = standIn({ level: () => level, slow, ...o });
    const link = createLink({ entry, about: () => ({ level, version: '0.1.133', system }), ask: s.ask, watch: s.watch, state: s.state }); s.use(link); links.push(link); stands.push(s); if (o.gone) { await new Promise((ok) => { setTimeout(ok, 300); }); link.stop(); }
  }
  return { address, r, stands, links, close: () => { for (const l of links) l.stop(); return r.close(); } };
}
if (process.argv[1]?.endsWith('show.mjs')) { const s = await show({ empty: process.argv.includes('--empty') }); console.log(s.address); }
