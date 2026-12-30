// The real web app of remote/, with its made-up computers, its own certificate door and its alerts, and next to it a
// small control for the test. Build the page first: node node_modules/vite/bin/vite.js build -c remote/web/vite.config.ts
import http from 'node:http';
import { show } from '../../remote/test/show.mjs';
import { groups } from '../../remote/shared/code.mjs';

const web = await show({ here: 8787, far: 8788, slow: 40 });
const [desk] = web.stands;
const does = {
  '/seen': () => ({ code: groups(web.r.print()), devices: web.r.people.devices().map((d) => d.name ?? ''), jobs: desk.jobs.map(({ id, title, state, items }) => ({ id, title, state, choice: items.findLast((i) => i.kind === 'ask')?.choice ?? '', last: items.at(-1) })), chats: desk.chats.map((c) => ({ title: c.title, last: c.messages.at(-1)?.text ?? '' })) }),
  '/ask': (q) => desk.DO['agents.start']({ tool: 'codex', text: q.get('text'), folder: 'D:\\work\\menu-site', model: { label: 'gpt-oss-20b' }, rights: 'ask' }),
};
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), run = does[u.pathname];
  res.writeHead(run ? 200 : 404, { 'content-type': 'application/json' });
  res.end(JSON.stringify(run ? run(u.searchParams) ?? {} : {}));
}).listen(8444, '127.0.0.1', () => console.log('The real web app is ready.'));
process.on('SIGTERM', () => process.exit(0));
