// The real web app with made-up computers, for the tests in the simulator, and a small door beside
// it that the tests knock on: which code it shows, swap its key, go away, come back.
//   node iphone/test/serve.mjs     needs `npm run build -w remote` first
import http from 'node:http';
import { execFile } from 'node:child_process';
import { X509Certificate, createHash } from 'node:crypto';
import { show } from '../../remote/test/show.mjs';
import { groups } from '../../remote/shared/code.mjs';

let now = await show({ here: 8787, far: 8788 });
const mark = () => createHash('sha256').update(new X509Certificate(now.r.paper()).publicKey.export({ type: 'spki', format: 'der' })).digest('base64url');
const phone = (...a) => new Promise((ok) => { execFile('xcrun', ['simctl', 'spawn', 'booted', 'notifyutil', ...a], (e) => ok(e ? 'no' : 'ok')); });
const DO = {
  code: () => groups(mark()).join('-'),
  swap: async () => { await now.close(); now = await show({ here: 8787, far: 8788 }); return DO.code(); },
  stop: async () => { await now.close(); return 'ok'; },
  start: async () => { now = await show({ here: 8787, far: 8788 }); return DO.code(); },
  // The simulator's own way to have a face, and to show it.
  face: async () => { await phone('-s', 'com.apple.BiometricKit.enrollmentChanged', '1'); return phone('-p', 'com.apple.BiometricKit.enrollmentChanged'); },
  look: () => phone('-p', 'com.apple.BiometricKit_Sim.pearl.match'),
};
http.createServer(async (q, a) => { const f = DO[q.url.slice(1)]; try { a.end(f ? await f() : 'ready'); } catch (e) { a.statusCode = 500; a.end(e.message); } }).listen(8790, '127.0.0.1', () => console.log('ready', DO.code()));
