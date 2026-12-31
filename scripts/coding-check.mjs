// Drives the real Codex and OpenCode through the app's own layer, on a throwaway computer: fetched
// and checked, a small job with a yes, a no, a change taken back, a stop, full trust, a restart.
// The model is a stand-in unless MODEL names one of Ollama. Run: node scripts/coding-check.mjs [codex|opencode]
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createAgents } from '../desktop/src/coding/get.mjs';
import { createSessions } from '../desktop/src/coding/sessions.mjs';
import { closeTrees } from '../desktop/src/coding/tree.mjs';
import { createLinks } from '../desktop/src/local/links.mjs';
import { fakeCoder } from '../desktop/test/fake-coder.mjs';

const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'coding-'))), root = process.env.AGENTS_ROOT ?? join(base, 'programs'), home = join(base, 'home'), windows = process.platform === 'win32';
mkdirSync(home, { recursive: true }); const env = { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: join(home, '.codex'), XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'), XDG_STATE_HOME: join(home, 'state'), XDG_CACHE_HOME: join(home, 'cache') }; mkdirSync(env.CODEX_HOME, { recursive: true });
let bad = 0; const ok = (name, right, more = '') => { if (!right) bad++; console.log(`${right ? 'ok  ' : 'NOT OK'} ${name}${more ? ` ${more}` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const agents = createAgents({ root, env }), coder = await fakeCoder(), links = createLinks({ dir: () => join(base, 'links'), port: 48_211 });
const make = () => createSessions({ dir: join(base, 'coding'), agents, env, version: 'check', prepare: async (m) => [{ source: 'server', model: 'tea-coder', url: coder.url, label: 'Tea coder', context: 32_000 }], lend: links.lend, unlend: links.unlend });
let api = make(); const events = []; api.on((e) => events.push(e));

for (const tool of process.argv[2] ? [process.argv[2]] : ['codex', 'opencode']) {
  console.log(`\n${tool}`);
  let step = ''; const v = await agents.install(tool, { tell: (t) => { step = t.step; } }), l = await agents.look(tool);
  ok(`${l.name} ${v} was fetched, its signature and sum are right, and it starts`, !!l.program && l.running === v, step);
  const folder = join(base, `work-${tool}`), at = (n) => join(folder, n), has = (n) => (existsSync(at(n)) ? readFileSync(at(n), 'utf8').trim() : undefined); mkdirSync(folder); writeFileSync(at('menu.txt'), 'har gow\n');
  const see = async (id) => api.read(id), until = async (id, what, f, ms = 90_000) => { const end = Date.now() + ms; let r; do { r = await see(id); if (f(r)) return r; await wait(80); } while (Date.now() < end); ok(what, false, JSON.stringify({ s: r.session, last: r.items.slice(-3) }).slice(0, 1800)); throw new Error(what); };
  const asks = (r) => r.items.find((i) => i.kind === 'ask' && i.open), idle = (r) => ['idle', 'failed'].includes(r.session.state) && !r.session.step;
  const model = { what: { kind: 'server', url: coder.url, model: 'tea-coder' }, label: 'Tea coder', context: 32_000 };
  try {
    // With a space before the arrow, because PowerShell takes siu-mai>made.txt for one plain word.
    const { id } = await api.start({ tool, folder, model, text: 'Make a file, then try another.\nrun: echo siu-mai > made.txt\nrun: echo no > refused.txt\nsay: Both steps are over.' });
    let r = await until(id, 'it asks before it runs something', asks), a = asks(r); ok('it asks before it runs something', a.what === 'run' && /echo siu-mai/.test(a.line) && has('made.txt') === undefined, a.line);
    ok('from outside the same can be seen', (await api.list()).some((s) => s.id === id && s.state === 'asking'));
    await api.answer(id, a.id, 'once'); r = await until(id, 'it asks again for the second one', (x) => asks(x) && asks(x).id !== a.id); a = asks(r);
    // Where the system does not let Codex make its sandbox, it asks once more, to run the same command without one.
    if (a.beyond && a.about === r.items.find((i) => i.kind === 'run')?.id) { console.log(`--   it asks to go on without its sandbox: ${a.text}`); await api.answer(id, a.id, 'once'); const b = a.id; r = await until(id, 'it asks for the second one after that', (x) => asks(x) && asks(x).id !== b); a = asks(r); } await api.answer(id, a.id, 'no');
    r = await until(id, 'the turn ends', idle); const runs = r.items.filter((i) => i.kind === 'run');
    ok('the allowed command ran and the refused one did not', has('made.txt') === 'siu-mai' && has('refused.txt') === undefined && runs[0].state === 'done' && runs[1].state === 'refused', JSON.stringify({ runs: runs.map((x) => [x.line, x.state, x.code, x.folder, x.output]), made: has('made.txt'), there: readdirSync(folder), left: r.session.left, turn: r.turns[0] }));
    // The film of the same session: only scenes of steps that were really there, in their order.
    const film = join(import.meta.dirname, '..', 'ui', 'src', 'coding', 'movie', 'scenes.ts');
    if (existsSync(film)) { const { cut } = await import(pathToFileURL(film).href), l = cut(r.items, r.session), real = new Set(r.items.map((i) => i.id)), kinds = l.map((x) => x.kind + (x.refused ? ' refused' : '')); ok('the film shows the task, the two commands and what it said', kinds[0] === 'task' && kinds.indexOf('run') > 0 && kinds.indexOf('run refused') > kinds.indexOf('run') && (kinds.at(-1) === 'say') === (r.items.at(-1).kind === 'text') && l.every((x) => x.ids.every((i) => real.has(i))), kinds.join(', ')); }
    ok('its answer is there', r.items.some((i) => i.kind === 'text' && /Both steps are over/.test(i.text)) || r.session.state === 'idle', r.items.at(-1)?.text);
    const c = await api.changes(id); ok('the change of the turn is listed', c.turns[0].files.length === 1 && c.turns[0].files[0].path === 'made.txt' && c.turns[0].files[0].how === 'add', JSON.stringify(c.turns[0].files));
    await api.takeBack(id, 1); ok('the turn was taken back', has('made.txt') === undefined && has('menu.txt') === 'har gow'); const n = (await api.changes(id)).turns.at(-1).n; await api.takeBack(id, n); ok('and the taking back too', has('made.txt') === 'siu-mai');

    await api.rights(id, 'edit'); await api.say(id, 'write: new.txt = cheung fun'); r = await until(id, 'the second turn ends or asks', (x) => idle(x) && x.turns.length > 3 || asks(x)); if (asks(r)) { ok('a change inside the folder needs no yes at this level', false, JSON.stringify(asks(r)).slice(0, 700)); await api.answer(id, asks(r).id, 'once'); r = await until(id, 'the turn ends', idle); } else ok('a change inside the folder needs no yes at this level', true);
    ok('the file is there, with what changed in it', has('new.txt') === 'cheung fun' && r.items.some((i) => i.kind === 'change' && i.files.some((f) => f.path.endsWith('new.txt') && f.add === 1)), JSON.stringify(r.items.filter((i) => i.kind === 'change')).slice(0, 500));
    ok('tokens are counted', r.session.tokens?.in > 0 && r.session.tokens.window > 0, JSON.stringify(r.session.tokens));

    await api.say(id, 'slow'); await until(id, 'it answers slowly', (x) => x.session.state === 'working' && x.items.some((i) => i.kind === 'text' && /tea tea/.test(i.text))); const t = Date.now(); await api.stop(id); r = await see(id); ok('stop ends the answer', idle(r) && r.items.some((i) => i.what === 'stopped'), `${Date.now() - t} ms`);

    // Full trust reaches the whole computer, so it is only tried on one of GitHub Actions, which is thrown away.
    if (process.env.GITHUB_ACTIONS === 'true') {
    let refused = ''; try { await api.rights(id, 'yolo'); } catch (e) { refused = e.needs; } ok('full yolo needs a yes of its own', refused === 'yolo');
    await api.rights(id, 'yolo', { sure: true }); const outside = join(base, `outside-${tool}.txt`), later = join(base, `late-${tool}.txt`);
    // What it starts in the background must end with it.
    await api.say(id, `run: echo free > "${outside}"\nrun: ${windows ? `start "" /b cmd /c "ping -n 9 127.0.0.1 >nul & echo late>${later}"` : `(sleep 6; echo late > "${later}") >/dev/null 2>&1 & echo begun`}\nslow`.replace('start "" /b cmd', process.env.SHELL_KIND === 'cmd' ? 'start "" /b cmd' : 'Start-Process -NoNewWindow cmd').replace(/Start-Process -NoNewWindow cmd \/c "(.*)"$/m, (_m, x) => `Start-Process -WindowStyle Hidden cmd -ArgumentList '/c','${x}'`));
    r = await until(id, 'it works alone', (x) => x.items.some((i) => i.kind === 'text' && /tea tea/.test(i.text) && i.at > t)); ok('in full yolo it asks nothing and may write outside the folder', existsSync(outside) && !r.items.some((i) => i.kind === 'ask' && i.at > t), JSON.stringify(r.items.filter((i) => i.kind === 'run').slice(-2).map((x) => [x.line, x.state, x.output])));
    await api.stop(id, { all: true }); r = await see(id); ok('stop everything ends the agent', idle(r) && !r.session.live); await wait(11_000); ok('and what it had started', !existsSync(later));

    } else console.log('--   full yolo is only tried on a throwaway computer');

    await api.rights(id, 'ask'); await api.close(); api = make(); r = await api.read(id); ok('after a restart the session is there with all its steps', r.items.filter((i) => i.kind === 'run').length >= 2 && r.session.state === 'idle', `${r.items.length} items`);
    await api.say(id, 'say: Still here.'); r = await until(id, 'it goes on after the restart', (x) => idle(x) && x.items.some((i) => i.kind === 'text' && /Still here/.test(i.text))); ok('and goes on where it was', r.session.state === 'idle');
    const { id: two } = await api.copy(id); await api.say(two, 'say: A second way.'); await until(two, 'the copy goes its own way', (x) => idle(x) && x.items.some((i) => /A second way/.test(i.text ?? ''))); ok('a copy goes its own way', !(await api.read(id)).items.some((i) => /A second way/.test(i.text ?? '')));
    if (tool === 'opencode') { await api.say(id, 'ask: Which tea?\nsay: Good choice.'); r = await until(id, 'it asks a question', asks); a = asks(r); ok('a question comes with its answers to choose', a.what === 'question' && a.questions[0].options.length === 2); await api.answer(id, a.id, 'once', { 0: ['Jasmine'] }); await until(id, 'it goes on after the answer', idle); ok('the answer reached the model', coder.heard.some((h) => h.done.some((x) => /Jasmine/.test(x)))); }
    ok('the model only ever saw a key of this app', coder.heard.every((h) => !h.key));
  } catch (e) { bad++; console.log(`NOT OK ${e.stack}`); }
}
await api.close(); await links.stop(); coder.close(); closeTrees(); console.log(bad ? `\n${bad} did not hold` : '\nAll held'); process.exit(bad ? 1 : 0);
