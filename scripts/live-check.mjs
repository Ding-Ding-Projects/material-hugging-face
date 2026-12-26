// Asks the real Hugging Face for public things, with no account, through the same code the app uses.
// It changes nothing and downloads one very small file.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHub } from '../desktop/src/hf/hub.mjs';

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
];
let bad = 0;
const say = (ok, name, why = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${why ? `: ${why}` : ''}`); if (!ok) bad++; };
for (const [op, values, right] of CALLS) {
  try { const r = await hub.call(op, values); say(r.ok && right(r.data), `${op} ${values.repo_id ?? values.dataset ?? ''}`, r.ok ? (right(r.data) ? '' : JSON.stringify(r.data).slice(0, 160)) : `${r.status} ${r.error}`); }
  catch (e) { say(false, op, e.message); }
}
try { const r = await hub.live.list(true); say(r.ok && r.ops.length > 100, 'the live list of actions', r.ok ? `${r.ops.length} actions` : r.error); } catch (e) { say(false, 'the live list of actions', e.message); }
try { const r = await hub.file({ type: 'model', repo: model, path: 'config.json' }); say(r.ok && r.data.length > 100, 'one small file', r.error ?? ''); } catch (e) { say(false, 'one small file', e.message); }
await rm(dir, { recursive: true, force: true });
console.log(bad ? `${bad} did not answer as expected.` : 'Everything answered.');
process.exit(bad ? 1 : 0);
