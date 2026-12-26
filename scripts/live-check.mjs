// Asks the real Hugging Face for public things, with no account, through the same code the app uses.
// It changes nothing and downloads one very small file.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHub } from '../desktop/src/hf/hub.mjs';
import { OPS } from '../desktop/src/hf/ops.mjs';

const dir = await mkdtemp(join(tmpdir(), 'mhf-live-'));
const hub = await createHub({ dir, home: dir, safeStorage: { isEncryptionAvailable: () => false }, env: { HF_HOME: join(dir, 'hf') }, emit: () => {} });
const model = 'openai-community/gpt2', data = 'stanfordnlp/imdb', space = 'gradio/hello_world';
const has = (x) => (Array.isArray(x) ? x.length > 0 : !!x);
const CALLS = [
  ['models.list', { limit: 3 }, has], ['datasets.list', { limit: 3 }, has], ['spaces.list', { limit: 3 }, has], ['models.tags', {}, has], ['datasets.tags', {}, has],
  ['repo.info', { repo_type: 'model', repo_id: model }, (x) => x.id === model], ['repo.tree', { repo_type: 'model', repo_id: model }, has], ['repo.commits', { repo_type: 'model', repo_id: model }, has], ['repo.refs', { repo_type: 'model', repo_id: model }, (x) => has(x.branches)],
  ['repo.info', { repo_type: 'dataset', repo_id: data }, (x) => x.id === data], ['repo.info', { repo_type: 'space', repo_id: space }, (x) => x.id === space], ['space.runtime', { repo_id: space }, (x) => has(x.stage)],
  ['discussions.list', { repo_type: 'model', repo_id: model }, (x) => Array.isArray(x.discussions)], ['papers.daily', { limit: 3 }, has], ['papers.search', { q: 'attention' }, Array.isArray], ['paper.info', { id: '1706.03762' }, (x) => has(x.title)],
  ['collections.list', { limit: 3 }, has], ['org.members', { organization: 'huggingface' }, has],
  ['viewer.splits', { dataset: data }, (x) => has(x.splits)], ['viewer.first', { dataset: data, config: 'plain_text', split: 'train' }, (x) => has(x.rows)], ['viewer.rows', { dataset: data, config: 'plain_text', split: 'train', offset: 0, length: 3 }, (x) => has(x.rows)], ['viewer.statistics', { dataset: data, config: 'plain_text', split: 'train' }, (x) => has(x.statistics)],
  ['router.models', {}, (x) => has(x.data)],
  ['datasets.list', { filter: 'benchmark:official', limit: 5 }, has], ['dataset.leaderboard', { repo_id: 'cais/hle' }, (x) => has(x) && has(x[0].modelId) && x[0].value !== undefined],
  ['card.check', { repoType: 'model', content: '---\nlicense: mit\n---\n# A\n' }, (x) => !has(x.errors)],
];
// The datasets the training page suggests, with the columns each method needs.
const LEARN = { 'trl-lib/Capybara': ['messages'], 'trl-lib/ultrafeedback_binarized': ['chosen', 'rejected'], 'trl-lib/kto-mix-14k': ['prompt', 'completion', 'label'], 'HuggingFaceH4/Polaris-Dataset-53K': ['prompt', 'solution'], 'trl-lib/ultrafeedback-prompt': ['prompt'] };
let bad = 0;
const say = (ok, name, why = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${why ? `: ${why}` : ''}`); if (!ok) bad++; };
for (const [op, values, right] of CALLS) {
  try { const r = await hub.call(op, values); say(r.ok && right(r.data), `${op} ${values.repo_id ?? values.dataset ?? ''}`, r.ok ? (right(r.data) ? '' : JSON.stringify(r.data).slice(0, 160)) : `${r.status} ${r.error}`); }
  catch (e) { say(false, op, e.message); }
}
for (const [dataset, needs] of Object.entries(LEARN)) {
  try {
    const a = await hub.call('viewer.splits', { dataset }), one = a.data?.splits?.find((x) => x.split === 'train'), r = one ? await hub.call('viewer.first', { dataset, config: one.config, split: 'train' }) : a;
    const columns = r.data?.features?.map((f) => f.name) ?? [];
    say(needs.every((n) => columns.includes(n)), `columns of ${dataset}`, needs.every((n) => columns.includes(n)) ? '' : `${r.error ?? ''} ${columns.join(', ')}`);
  } catch (e) { say(false, dataset, e.message); }
}
// The SQL page reads the Parquet copy piece by piece: the end of the file is where it starts.
try {
  const { data: { parquet_files: [one] } } = await hub.call('viewer.parquet', { dataset: data }), m = /\/resolve\/([^/]+)\/(.+)$/.exec(one.url);
  const r = await hub.file({ type: 'dataset', repo: data, revision: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]), start: one.size - 8, max: 8 });
  say(r.ok && r.data.length === 8 && Buffer.from(r.data.slice(4)).toString() === 'PAR1', 'the end of a Parquet copy', r.error ?? '');
} catch (e) { say(false, 'the end of a Parquet copy', e.message); }
let listed = [];
try { const r = await hub.live.list(true); say(r.ok && r.ops.length > 100, 'the live list of actions', r.ok ? `${r.ops.length} actions` : r.error); listed = r.ops ?? []; } catch (e) { say(false, 'the live list of actions', e.message); }
try { const r = await hub.file({ type: 'model', repo: model, path: 'config.json' }); say(r.ok && r.data.length > 100, 'one small file', r.error ?? ''); } catch (e) { say(false, 'one small file', e.message); }
// Nobody is signed in here, so the pages of an organization can only be held against the list the Hub publishes.
const plain = (o) => `${o.method} ${o.path.replace(/\{[^}]+\}/g, '{}')}`, there = new Set(listed.map(plain));
for (const o of OPS.filter((x) => x.path.startsWith('/api/organizations/{organization}/'))) {
  const same = listed.find((l) => plain(l) === plain(o)), sent = o.params.filter((p) => p.in === 'body' && p.name !== o.whole).map((p) => p.name.split('.')[0]), odd = same ? sent.filter((n) => !same.params.some((p) => p.name === n)) : [];
  if (listed.length) console.log(`${there.has(plain(o)) && !odd.length ? 'ok  ' : 'look'} ${o.id} is ${there.has(plain(o)) ? 'listed' : 'not listed'}${odd.length ? `, without ${odd.join(', ')}` : ''}`);
}
await rm(dir, { recursive: true, force: true });
console.log(bad ? `${bad} did not answer as expected.` : 'Everything answered.');
process.exit(bad ? 1 : 0);
