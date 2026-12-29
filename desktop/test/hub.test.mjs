import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, stat, readlink, lstat, mkdir, truncate } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHub } from '../src/hf/hub.mjs';
import { createFakeHub, SHA } from './fake-hub.mjs';
import { OPS } from '../src/hf/ops.mjs';
import { build, convert, asCurl, nextPage } from '../src/hf/request.mjs';
import { HOSTS, check } from '../src/hf/config.mjs';
import { events, createReply, chatTarget } from '../src/hf/streams.mjs';
import { toCall, TASKS } from '../src/hf/infer.mjs';
import { inside } from '../src/hf/cache.mjs';
import { matcher } from '../src/hf/downloads.mjs';
import { fromOpenApi } from '../src/hf/live.mjs';

let fake, base, dir, hub, seen;
const key = (s) => Buffer.from(s).toString('base64');
const safeStorage = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: (s) => Buffer.from(`enc:${key(s)}`), decryptString: (b) => { const t = b.toString(); if (!t.startsWith('enc:')) throw new Error('bad'); return Buffer.from(t.slice(4), 'base64').toString(); } };
const make = (o = {}) => createHub({ dir, home: dir, safeStorage, env: { HF_TEST_HOST: base, HF_HOME: join(dir, 'hf') }, emit: (channel, value) => seen.push({ channel, value }), ...o });
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('It did not happen in time.'); await new Promise((r) => setTimeout(r, 20)); } };

before(async () => { fake = createFakeHub(); base = await fake.listen(); });
after(() => fake.close());
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'mhf-')); seen = []; fake.state.requests.length = 0; fake.state.slow = 0; fake.state.cut = 0; fake.state.chatError = null; hub = await make(); });
const signIn = () => hub.add({ token: fake.TOKEN });

test('every action has a unique id, a known host and builds with sample values', () => {
  assert.equal(new Set(OPS.map((o) => o.id)).size, OPS.length);
  for (const o of OPS) {
    const v = {};
    for (const p of o.params) if (p.required && p.value === undefined) v[p.name] = o.whole === p.name ? { x: 1 } : { int: 3, number: 3, bool: true, list: ['a'], json: [{ x: 1 }], map: { A: '1' }, repo: 'me/thing', choice: p.options?.[0] }[p.type] ?? 'x';
    const r = build(o, v, HOSTS);
    assert.ok(!/[{}]/.test(r.url), `${o.id}: ${r.url}`);
    assert.ok(o.titleYue && o.title, o.id);
  }
});

test('values are checked before anything is sent', () => {
  assert.throws(() => build('repo.info', { repo_id: '../etc' }, HOSTS), /owner\/name/);
  assert.throws(() => build('repo.tree', { repo_id: 'a/b', path: 'x/../../y' }, HOSTS), /dots/);
  assert.throws(() => build('models.list', { sort: 'nope' }, HOSTS), /must be one of/);
  assert.throws(() => build('models.list', { surprise: 1 }, HOSTS), /not part/);
  assert.throws(() => build('nope', {}, HOSTS), /not known/);
  assert.throws(() => convert({ name: 'n', type: 'int' }, '1.5'), /whole number/);
  assert.deepEqual(convert({ name: 'e', type: 'map' }, 'A=1\nB=x=y'), { A: '1', B: 'x=y' });
  assert.equal(build('repo.tree', { repo_id: 'a/b', revision: 'refs/pr/1', path: 'my dir/f' }, HOSTS).url, 'https://huggingface.co/api/models/a/b/tree/refs%2Fpr%2F1/my%20dir/f');
  assert.equal(build('repo.tree', { repo_id: 'a/b' }, HOSTS).url, 'https://huggingface.co/api/models/a/b/tree/main');
  assert.deepEqual(build('collection.add', { slug: 'a/b-1', 'item.id': 'x/y', 'item.type': 'model' }, HOSTS).body, { item: { id: 'x/y', type: 'model' } });
  assert.equal(build('repo.settings', { repo_id: 'a/b', gated: 'false' }, HOSTS).body.gated, false);
});

test('a copied command never holds the token', () => {
  const t = asCurl(build('repo.create', { name: "it's" }, HOSTS));
  assert.match(t, /\$HF_TOKEN/);
  assert.ok(!t.includes('hf_'));
});

test('only pages on the same host are followed', async () => {
  assert.equal(nextPage('<https://evil.example/x>; rel="next"', 'https://huggingface.co/api/models'), undefined);
  assert.equal((await hub.page('https://evil.example/x')).ok, false);
  const first = await hub.call('models.list', { limit: 10, sort: 'likes' });
  assert.equal(first.data.length, 10);
  const second = await hub.page(first.next);
  assert.equal(second.data.length, 10);
  assert.notEqual(second.data[0].id, first.data[0].id);
});

test('an account is checked, kept encrypted and never shown', async () => {
  assert.equal((await hub.add({ token: 'nonsense' })).ok, false);
  assert.match((await hub.add({ token: 'hf_wrongwrongwrongwrong' })).error, /does not know this token/);
  assert.equal((await signIn()).ok, true);
  const text = await readFile(join(dir, 'accounts.json'), 'utf8');
  assert.ok(!text.includes(fake.TOKEN));
  assert.ok(!JSON.stringify(hub.accounts.list()).includes(fake.TOKEN));
  assert.equal(hub.accounts.current().name, 'tester');
  const again = await make();
  assert.equal(again.accounts.token(), fake.TOKEN);
  await again.accounts.remove(again.accounts.current().id);
  assert.equal(again.accounts.token(), null);
});

test('without safe storage a token lasts only until the app closes', async () => {
  const h = await make({ safeStorage: { ...safeStorage, getSelectedStorageBackend: () => 'basic_text' } });
  const r = await h.add({ token: fake.TOKEN });
  assert.equal(r.kept, false);
  assert.equal(h.accounts.token(), fake.TOKEN);
  assert.ok(!(await readFile(join(dir, 'accounts.json'), 'utf8')).includes('tester'));
});

test('a token of another Hugging Face tool is offered by place, not by value', async () => {
  await mkdir(join(dir, 'hf'), { recursive: true });
  await writeFile(join(dir, 'hf', 'token'), `${fake.TOKEN}\n`);
  assert.equal((await hub.accounts.found()).from, join(dir, 'hf', 'token'));
  assert.equal((await hub.add({ found: true })).ok, true);
});

test('the token goes to Hugging Face only', async () => {
  await signIn();
  assert.ok(hub.client.headers(`${base}/api/x`).authorization);
  assert.equal(hub.client.headers('https://cdn.example/file').authorization, undefined);
  assert.equal(hub.client.headers('http://huggingface.co/api').authorization, undefined);
});

test('failures are explained in plain words', async () => {
  const gone = await hub.call('repo.info', { repo_id: 'no/such' });
  assert.equal(gone.ok, false);
  assert.equal(gone.needs, 'access');
  assert.match(gone.error, /No repository has that name/);
  assert.equal((await hub.call('billing.credits')).needs, 'token');
  const dead = await make({ env: { HF_TEST_HOST: 'http://127.0.0.1:9', HF_HOME: join(dir, 'hf') } });
  const r = await dead.call('models.list');
  assert.equal(r.needs, 'network');
});

test('a download lands in the shared cache layout, checked and linked', async () => {
  const r = await hub.downloads.add({ repo: 'tiny/chat-7b' });
  assert.equal(r.ok, true, r.error);
  await until(async () => (await hub.downloads.list())[0].state === 'done');
  const root = join(dir, 'hf', 'hub', 'models--tiny--chat-7b');
  assert.equal(await readFile(join(root, 'refs', 'main'), 'utf8'), SHA);
  const link = join(root, 'snapshots', SHA, 'model.safetensors');
  assert.ok((await lstat(link)).isSymbolicLink());
  assert.match(await readlink(link), /^\.\.[\\/]\.\.[\\/]blobs[\\/][0-9a-f]{64}$/);
  assert.deepEqual(await readFile(link), fake.files['model.safetensors']);
  assert.equal(await readFile(join(root, 'snapshots', SHA, 'sub', 'notes.txt'), 'utf8'), 'hello');
  const s = await hub.cache.scan();
  assert.equal(s.repos[0].repo, 'tiny/chat-7b');
  assert.equal(s.repos[0].revisions[0].refs[0], 'main');
  const v = await hub.cache.verify('models--tiny--chat-7b', SHA);
  assert.equal(v.good, 6);
  assert.deepEqual(v.bad, []);
  // A second download finds everything already there.
  fake.state.requests.length = 0;
  await hub.downloads.add({ repo: 'tiny/chat-7b' });
  await until(async () => (await hub.downloads.list())[0].state === 'done');
  assert.equal(fake.state.requests.filter((q) => q.path.includes('/resolve/')).length, 0);
  const gone = await hub.cache.remove('models--tiny--chat-7b', [SHA]);
  assert.ok(gone.freed > 300_000);
  assert.equal((await hub.cache.scan()).repos.length, 0);
});

test('a broken connection continues from where it stopped', async () => {
  fake.state.cut = 2;
  await hub.downloads.add({ repo: 'tiny/chat-7b', files: ['model.safetensors'] });
  await until(async () => (await hub.downloads.list())[0].state === 'done');
  // A cut connection may lose what was still on its way, so each try asks for what is missing on
  // disk: never less than before, never past what was sent. The finished file is checked by its sum.
  const [first, second, third, ...more] = fake.state.requests.filter((q) => q.path.includes('/resolve/')).map((q) => q.headers.range);
  const from = (r) => Number(/^bytes=(\d+)-$/.exec(r)[1]);
  assert.equal(first, undefined); assert.deepEqual(more, []);
  assert.ok(from(second) > 0 && from(second) <= 100_000, second);
  assert.ok(from(third) > from(second) && from(third) <= from(second) + 100_000, third);
});

test('pause, close, open again and resume', async () => {
  fake.state.slow = 25;
  const { id } = await hub.downloads.add({ repo: 'tiny/chat-7b', files: ['model.safetensors'] });
  await until(async () => (await hub.downloads.list())[0].done > 60_000);
  await hub.downloads.pause(id);
  await until(async () => (await hub.downloads.list())[0].state === 'paused');
  fake.state.slow = 0;
  const again = await make();
  assert.equal((await again.downloads.list())[0].state, 'paused');
  await again.downloads.resume(id);
  await until(async () => (await again.downloads.list())[0].state === 'done');
  assert.match(fake.state.requests.filter((q) => q.path.includes('/resolve/')).at(-1).headers.range, /^bytes=\d{5,}-$/);
});

test('a download that ran when the app closed goes on by itself, and a paused one waits for the person', async () => {
  fake.state.slow = 25;
  const one = await hub.downloads.add({ repo: 'tiny/chat-7b', files: ['model.safetensors'] }), two = await hub.downloads.add({ repo: 'tiny/chat-7b', files: ['config.json'] });
  await hub.downloads.pause(two.id);
  await until(async () => (await hub.downloads.list()).find((d) => d.id === one.id).done > 60_000);
  hub.close(); await new Promise((r) => setTimeout(r, 200)); fake.state.slow = 0;
  const again = await make();
  const l = await again.downloads.list(); assert.equal(l.length, 2); assert.ok(l.find((d) => d.id === one.id).done > 40_000, 'what was there is counted');
  await until(async () => (await again.downloads.list()).find((d) => d.id === one.id).state === 'done');
});

test('more than two wait in line, can be paused there, and start by themselves', async () => {
  fake.state.slow = 25;
  const ids = []; for (const f of [['model.safetensors'], ['model.safetensors', 'config.json'], ['model.safetensors', 'sub/notes.txt'], ['model.safetensors', 'README.md']]) ids.push((await hub.downloads.add({ repo: 'tiny/chat-7b', files: f, dir: join(dir, `to${ids.length}`) })).id);
  const state = async (i) => (await hub.downloads.list()).find((d) => d.id === ids[i]).state;
  assert.deepEqual([await state(0), await state(1), await state(2), await state(3)], ['running', 'running', 'waiting', 'waiting']);
  await hub.downloads.pause(ids[2]); assert.equal(await state(2), 'paused');
  const twice = await hub.downloads.add({ repo: 'tiny/chat-7b', files: ['model.safetensors'], dir: join(dir, 'to0') }); assert.equal(twice.id, ids[0]);
  await hub.downloads.pause(ids[0]); await hub.downloads.resume(ids[0]); // pressed twice in a hurry
  fake.state.slow = 0;
  await until(async () => (await state(0)) === 'done' && (await state(1)) === 'done' && (await state(3)) === 'done');
  assert.equal(await state(2), 'paused'); await hub.downloads.resume(ids[2]); await until(async () => (await state(2)) === 'done');
});

test('a file that is not what was published is thrown away', async () => {
  const good = fake.files['sub/notes.txt'];
  const p = await hub.downloads.plan({ repo: 'tiny/chat-7b', files: ['sub/notes.txt'] });
  assert.equal(p.files.length, 1);
  const h = await make({ fetch: async (u, o) => (String(u).includes('/resolve/') ? new Response('HELLO') : fetch(u, o)) });
  await h.downloads.add({ repo: 'tiny/chat-7b', files: ['sub/notes.txt'] });
  const d = await until(async () => { const x = (await h.downloads.list())[0]; return x.state === 'failed' && x; });
  assert.match(d.error, /not the one Hugging Face published/);
  fake.files['sub/notes.txt'] = good;
});

test('a gated repository says what to do', async () => {
  await hub.downloads.add({ repo: 'tiny/gated-13b' });
  const d = await until(async () => { const x = (await hub.downloads.list())[0]; return x.state === 'failed' && x; });
  assert.equal(d.needs, 'terms');
  assert.match(d.error, /asks for permission/);
});

test('patterns choose files, and paths cannot leave the folder', () => {
  const m = matcher(['*.json', 'data/']);
  assert.ok(m('config.json') && m('data/x/y.bin') && !m('model.bin'));
  assert.throws(() => inside('/tmp/x', '../y'));
  assert.throws(() => inside('/tmp/x', 'a/../../y'));
});

test('removing one revision keeps files another one uses', async () => {
  const root = join(dir, 'hf', 'hub', 'models--a--b');
  const { place } = await import('../src/hf/cache.mjs');
  await mkdir(join(root, 'blobs'), { recursive: true });
  for (const [b, t] of [['1'.repeat(40), 'shared'], ['2'.repeat(40), 'only old']]) await writeFile(join(root, 'blobs', b), t);
  await place(root, 'c'.repeat(40), 'x', '1'.repeat(40)); await place(root, 'c'.repeat(40), 'y', '2'.repeat(40)); await place(root, 'd'.repeat(40), 'x', '1'.repeat(40));
  const r = await hub.cache.remove('models--a--b', ['c'.repeat(40)]);
  assert.equal(r.freed, 8);
  assert.equal(await readFile(join(root, 'snapshots', 'd'.repeat(40), 'x'), 'utf8'), 'shared');
  assert.equal((await hub.cache.remove('../x', [])).ok, false);
});

test('a commit sends small files inside it and large ones to storage', async () => {
  await signIn();
  const big = join(dir, 'weights.bin'), huge = join(dir, 'huge.bin'), small = join(dir, 'note.txt');
  await writeFile(big, Buffer.alloc(50_000, 3)); await writeFile(huge, Buffer.alloc(2_500_000, 4)); await writeFile(small, 'hi');
  assert.equal((await hub.commit({ repo: 'tiny/chat-7b', title: 'x', ops: [{ add: 'a', from: big }] })).ok, false);
  hub.allow([big, huge, small]);
  const r = await hub.commit({ key: 'k', repo: 'tiny/chat-7b', title: 'Add files', description: 'why', pr: true, ops: [{ add: 'weights.bin', from: big }, { add: 'huge.bin', from: huge }, { add: 'docs/note.txt', from: small }, { add: 'README.md', text: '# Hi' }, { delete: 'old.txt' }] });
  assert.equal(r.ok, true, r.error);
  assert.match(r.pr, /discussions\/9$/);
  const lines = fake.state.commits.at(-1);
  assert.deepEqual(lines.map((l) => l.key), ['header', 'lfsFile', 'lfsFile', 'file', 'file', 'deletedFile']);
  assert.equal(Buffer.from(lines[3].value.content, 'base64').toString(), 'hi');
  const oid = createHash('sha256').update(await readFile(huge)).digest('hex');
  assert.equal(lines[2].value.oid, oid);
  assert.deepEqual(fake.state.stored.get(oid), await readFile(huge));
  assert.ok(fake.state.requests.filter((q) => q.path.startsWith('/store')).every((q) => q.path.startsWith('/store-done') || !q.auth), 'storage never sees the token');
  assert.ok(seen.some((e) => e.channel === 'upload' && e.value.step === 'done'));
  // Bytes made in the app, such as a picture of a site: small ones go along, large ones to large file storage.
  const made = await hub.commit({ repo: 'tiny/chat-7b', title: 'Put up the site', ops: [{ add: 'assets/a.png', data: new Uint8Array([137, 80, 78, 71, 0, 255]) }, { add: 'assets/b.png', data: new Uint8Array(12_000_000).fill(7) }] });
  assert.equal(made.ok, true, made.error);
  const sent = fake.state.commits.at(-1);
  assert.deepEqual([...Buffer.from(sent.find((l) => l.value.path === 'assets/a.png').value.content, 'base64')], [137, 80, 78, 71, 0, 255]);
  assert.equal(sent.find((l) => l.value.path === 'assets/b.png').key, 'lfsFile');
  assert.equal((await hub.commit({ repo: 'tiny/chat-7b', title: 'x', ops: [{ add: '../x', text: '' }] })).ok, false);
});

test('chat arrives word by word and ends with its numbers', async () => {
  assert.equal(hub.streams.chat({ model: 'tiny/chat-7b', messages: [{ role: 'user', content: 'hi' }] }).needs, 'token');
  await signIn();
  const { id } = hub.streams.chat({ model: 'tiny/chat-7b:fastest', messages: [{ role: 'user', content: 'think about weather' }], params: { temperature: 0.4, tools: [{ type: 'function', function: { name: 'get_weather' } }], stop: [] } });
  const end = await until(() => seen.find((e) => e.channel === 'stream' && e.value.id === id && e.value.type === 'end'));
  const m = end.value.message;
  assert.equal(end.value.ok, true);
  assert.ok(seen.filter((e) => e.value.type === 'delta').length > 5);
  assert.match(m.content, /You said/);
  assert.equal(m.reasoning, 'Let me see. ');
  assert.deepEqual(m.tools, [{ id: 't1', name: 'get_weather', arguments: '{"city":"Hong Kong"}' }]);
  assert.equal(m.usage.total_tokens, 46);
  assert.equal(m.provider, 'together');
  const sent = JSON.parse(fake.state.requests.findLast((q) => q.path.endsWith('/chat/completions')).body);
  assert.equal(sent.model, 'tiny/chat-7b:fastest');
  assert.equal(sent.temperature, 0.4);
  assert.ok(!('stop' in sent));
});

test('chat can be stopped, and its errors are said', async () => {
  await signIn();
  fake.state.slow = 30;
  const { id } = hub.streams.chat({ model: 'm', messages: [{ role: 'user', content: 'hi' }] });
  await until(() => seen.some((e) => e.value.type === 'delta'));
  hub.streams.stop(id);
  const end = await until(() => seen.find((e) => e.value.type === 'end'));
  assert.equal(end.value.stopped, true);
  fake.state.slow = 0; fake.state.chatError = 'The context is too long.'; seen.length = 0;
  hub.streams.chat({ model: 'm', messages: [{ role: 'user', content: 'hi' }] });
  assert.match((await until(() => seen.find((e) => e.value.type === 'end'))).value.error, /too long/);
});

test('a server on this computer needs no account and gets no token', async () => {
  await signIn();
  assert.deepEqual((await hub.serverModels(base)).models, ['local-model']);
  const { id } = hub.streams.chat({ server: base, model: 'local-model', messages: [{ role: 'user', content: 'hi' }] });
  await until(() => seen.find((e) => e.value.id === id && e.value.type === 'end'));
  assert.equal(fake.state.requests.findLast((q) => q.path === '/v1/chat/completions').auth, undefined);
  assert.throws(() => chatTarget({ server: 'http://10.0.0.5:8080' }, hub.config), /https/);
  assert.equal(chatTarget({ server: 'https://x.us-east-1.aws.endpoints.huggingface.cloud' }, hub.config).token, true);
  assert.equal(chatTarget({ server: 'https://example.com' }, hub.config).token, false);
});

test('events split anywhere are put together again', async () => {
  const bytes = Buffer.from('event: a\ndata: {"x":"港"}\n\n: note\ndata: one\ndata: two\n\ndata: last');
  for (const size of [1, 2, 7]) {
    const out = [];
    for await (const e of events((async function* () { for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size); })())) out.push(e);
    assert.deepEqual(out, [{ event: 'a', data: '{"x":"港"}' }, { event: 'message', data: 'one\ntwo' }, { event: 'message', data: 'last' }]);
  }
  const r = createReply(); r.add({ choices: [{ message: { content: 'whole' }, finish_reason: 'stop' }] });
  assert.equal(r.message.content, 'whole');
});

test('logs of a job are followed', async () => {
  await signIn();
  hub.streams.follow({ kind: 'job-logs', id: 'job1' });
  await until(() => seen.find((e) => e.value.type === 'end'));
  assert.equal(seen.filter((e) => e.value.type === 'lines').flatMap((e) => e.value.lines)[1].data, 'Hello from a made-up job');
  assert.equal(hub.streams.follow({ kind: 'job-logs', id: '../x' }).ok, false);
});

test('configuration is checked, kept and written out', async () => {
  assert.match(check('HF_ENDPOINT', 'http://hub.example'), /https/);
  assert.equal(check('HF_ENDPOINT', 'http://127.0.0.1:9'), '');
  assert.equal((await hub.config.set('HF_NOPE', '1')).ok, false);
  assert.equal((await hub.config.set('HF_XET_SHARD_CACHE_SIZE_LIMIT', 'a lot')).ok, false);
  for (const x of ['16gb', '16000000000']) assert.equal(check('HF_XET_SHARD_CACHE_SIZE_LIMIT', x), '');
  await hub.config.set('TRANSFORMERS_OFFLINE', '1'); assert.equal(hub.config.offline(), true);
  await hub.config.set('HF_HUB_OFFLINE', '0'); assert.equal(hub.config.offline(), false);
  await hub.config.reset();
  assert.equal((await hub.config.set('HF_HUB_CACHE', join(dir, "it's here"))).ok, true);
  assert.equal(hub.config.cache(), join(dir, "it's here"));
  assert.match(hub.config.lines('bash'), /^export HF_HUB_CACHE='.*it'\\''s here'$/);
  assert.equal((await make()).config.cache(), join(dir, "it's here"));
  await hub.config.set('HF_HUB_OFFLINE', '1');
  assert.match((await hub.call('models.list')).error, /Offline mode/);
  assert.equal((await hub.config.set('app.parallel', 99)).ok, false);
  await hub.config.reset();
  assert.equal(hub.config.offline(), false);
});

test('every kind of model is asked in the right shape', () => {
  const values = { prompt: 'a cat', text: 'hello', question: 'why?', context: 'because', labels: 'a\nb', sentences: 'x\ny', table: '{"a":["1"]}', image: { data: new Uint8Array(3), type: 'image/png' }, audio: { data: new Uint8Array(3), type: 'audio/wav' }, seed: '4', width: '' };
  for (const t of TASKS) { const [fn, args] = toCall({ task: t.id, model: 'm', values }); assert.match(fn, /^[a-z]+([A-Z][a-z]*)*$/); assert.ok(args.inputs !== undefined, t.id); }
  assert.deepEqual(toCall({ task: 'text-to-image', model: 'm', values })[1].parameters, { seed: 4 });
  assert.throws(() => toCall({ task: 'summarization', model: 'm', values: {} }), /some text/);
});

test('the bundled library has a function for every kind of model', async () => {
  const { InferenceClient } = await import('../src/vendor/inference.mjs');
  const c = new InferenceClient('x');
  const values = { prompt: 'a', text: 'a', question: 'a', context: 'a', labels: 'a', sentences: 'a', table: '{}', image: { data: new Uint8Array(1), type: 'image/png' }, audio: { data: new Uint8Array(1), type: 'audio/wav' } };
  for (const t of TASKS) assert.equal(typeof c[toCall({ task: t.id, model: 'm', values })[0]], 'function', t.id);
});

test('the live list from the Hub can be run, and nothing outside it', async () => {
  const l = await hub.live.list();
  assert.equal(l.ops.length, 2);
  assert.equal((await hub.live.call('live:GET /api/trending', { limit: 5 })).ok, true);
  assert.equal((await hub.live.call('live:GET /api/secret', {})).ok, false);
  assert.equal(fromOpenApi({ paths: { '/x/{a}': { put: { requestBody: { content: { 'application/json': { schema: { properties: { n: { type: 'integer' } }, required: ['n'] } } } } } } } })[0].params[1].type, 'int');
});

test('files of a repository can be read in part', async () => {
  const r = await hub.file({ repo: 'tiny/chat-7b', path: 'model.safetensors', start: 0, max: 100 });
  assert.equal(r.data.length, 100);
  assert.equal((await hub.file({ repo: 'tiny/chat-7b', path: '../x' })).ok, false);
});

test('a job that saves gets the token here, and a page never sees it', async () => {
  await signIn();
  fake.state.requests.length = 0;
  await hub.call('job.run', { namespace: 'tester', dockerImage: 'python:3.12', command: 'python\n-V', flavor: 'cpu-basic', secrets: 'HF_TOKEN=' });
  const sent = fake.state.requests.find((r) => r.method === 'POST' && r.path?.includes('/jobs/'));
  assert.equal(JSON.parse(sent.body).secrets.HF_TOKEN, fake.TOKEN);
});

test('the limits Hugging Face tells are read and explained', async () => {
  const { createClient, readLimit, explain } = await import('../src/hf/client.mjs');
  assert.deepEqual(readLimit('"api";r=499;t=297', '"fixed window";"api";q=500;w=300'), { kind: 'api', left: 499, reset: 297, total: 500, window: 300 });
  assert.equal(readLimit(null, null), undefined);
  assert.match(explain(429, undefined, '', 200).error, /4 minutes/);
  const c = createClient({ hosts: () => ({ hub: 'https://huggingface.co' }), fetch: async () => new Response('{}', { status: 429, headers: { ratelimit: '"api";r=0;t=42', 'ratelimit-policy': '"fixed window";"api";q=500;w=300' } }) });
  const r = await c.request({ url: 'https://huggingface.co/api/x', method: 'POST' });
  assert.equal(r.retryAfter, 42); assert.match(r.error, /42 seconds/);
  assert.equal(c.limits()[0].left, 0); c.forgetLimits(); assert.deepEqual(c.limits(), []);
});

test('kernels and containers go to their own addresses', async () => {
  const { build } = await import('../src/hf/request.mjs'), { opById } = await import('../src/hf/ops.mjs').then((m) => ({ opById: (id) => m.OPS.find((o) => o.id === id) }));
  const hosts = { hub: 'https://huggingface.co' };
  assert.equal(build(opById('repo.info'), { repo_type: 'kernel', repo_id: 'a/b' }, hosts).url, 'https://huggingface.co/api/kernels/a/b');
  const c = build(opById('container.create'), { container_id: 'a/my-app', private: true }, hosts);
  assert.equal(c.url, 'https://huggingface.co/api/containers/a/my-app'); assert.deepEqual(typeof c.body === 'string' ? JSON.parse(c.body) : c.body, { private: true });
});
