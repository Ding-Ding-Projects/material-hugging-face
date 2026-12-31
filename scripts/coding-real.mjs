// A small coding job for real, on a throwaway computer: the agent, Ollama and the model are fetched by
// the app itself, and the model works on the processor. Run: node scripts/coding-real.mjs codex qwen3:4b
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [tool = 'codex', name = 'qwen3:4b'] = process.argv.slice(2), base = realpathSync.native(mkdtempSync(join(tmpdir(), 'coding-real-'))), folder = join(base, 'tea-shop');
process.env.MHF_DATA = join(base, 'data'); mkdirSync(folder);
writeFileSync(join(folder, 'price.mjs'), 'export function total(prices) {\n  let sum = 1;\n  for (const p of prices) sum += p;\n  return sum;\n}\n');
writeFileSync(join(folder, 'test.mjs'), "import assert from 'node:assert/strict';\nimport { total } from './price.mjs';\nassert.equal(total([2, 3]), 5);\nconsole.log('good');\n");
const { startCoding, runAction } = await import('../desktop/src/local/actions.mjs');
const coding = startCoding({ dir: join(base, 'coding'), version: 'check' }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), test = () => { try { return execFileSync(process.execPath, ['test.mjs'], { cwd: folder, stdio: 'pipe' }).toString().trim(); } catch { return 'fails'; } };
const op = async (o, more) => { const r = await coding.run({ op: o, ...more }); if (!r.ok) throw new Error(`${o}: ${r.error}`); return JSON.parse(r.output); };
let bad = 0; const ok = (what, right, more = '') => { if (!right) bad++; console.log(`${right ? 'ok  ' : 'NOT OK'} ${what} ${more}`); };
const from = Date.now(), at = () => `${Math.round((Date.now() - from) / 1000)} s`;
ok('the test fails before', test() === 'fails');
try {
  const { id } = await op('code-start', { tool, folder, model: { what: { kind: 'ollama', model: name }, label: name, context: 32_768 }, rights: 'ask', text: 'Read price.mjs. Its function total gives a result that is 1 too high, because of the line "let sum = 1;". Make it "let sum = 0;". Change nothing else. Then stop.' });
  let step = '', refused = false, asked = 0, tries = 1;
  for (;;) {
    const r = await op('code-read', { id }), s = r.session, now = `${s.state} ${s.step?.step ?? (typeof s.step === 'string' ? s.step : '')}`; if (now !== step) console.log(at(), (step = now));
    const a = r.items.find((i) => i.kind === 'ask' && i.open);
    if (a) { asked++; console.log(at(), 'it asks:', a.what, String(a.line ?? a.files?.map((f) => f.path) ?? '').slice(0, 300));
      // The first command is refused, to see that it does not run. After that everything in the folder is allowed.
      if (a.what === 'run' && !refused) { refused = true; await op('code-answer', { id, item: a.id, choice: 'no', next: 'Not that way. Do it in another way, and change only that line of price.mjs.' }).catch((e) => console.log(e.message)); } else await op('code-answer', { id, item: a.id, choice: 'once' }).catch((e) => console.log(e.message)); }
    if (['idle', 'failed'].includes(s.state) && !s.step && r.items.some((i) => i.kind !== 'you')) { if (s.error) console.log('error:', s.error); console.log(r.items.map((i) => `  ${i.kind} ${i.state ?? ''} ${(i.text ?? i.line ?? i.name ?? i.files?.map((f) => `${f.path} +${f.add} -${f.del}`) ?? '').toString().slice(0, 300)}`).join('\n')); console.log('tokens', JSON.stringify(s.tokens));
      // A small model may say it did something and did not. The app then says that no file changed, and a person would ask once more.
      if (s.state === 'idle' && test() !== 'good' && tries < 3) { console.log(at(), 'told by the app that nothing changed:', r.items.at(-1).what === 'same'); tries++; await op('code-say', { id, text: 'price.mjs has not changed yet. The line "let sum = 1;" is still there. Change it to "let sum = 0;" now.' }); await wait(1500); continue; } break; }
    if (Date.now() - from > 35 * 60_000) { console.log('It took too long.', r.items.map((i) => `  ${i.kind} ${i.state ?? ''} ${(i.text ?? i.line ?? i.name ?? '').toString().slice(0, 300)}`).join('\n')); await op('code-stop', { id }).catch((e) => console.log(e.message)); await wait(5000); break; }
    await wait(500);
  }
  ok('it asked before it changed something', asked > 0, `${asked} asks`); ok(`${name} mended the file, and the test holds now`, test() === 'good', `${at()}, asked ${tries} times\n${readFileSync(join(folder, 'price.mjs'), 'utf8')}`);
  await op('code-back', { id, turn: 0 }); ok('everything taken back', test() === 'fails' && /sum = 1/.test(readFileSync(join(folder, 'price.mjs'), 'utf8')));
} catch (e) { bad++; console.log(`NOT OK ${e.stack}`); }
await coding.close(); await runAction({ op: 'ollama-stop' }); process.exit(bad ? 1 : 0);
