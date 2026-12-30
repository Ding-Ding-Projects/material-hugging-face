// A stand-in for Hugging Face on this computer, for tests: a few made-up repositories, a chat model
// that answers word by word, storage for large files and the odd failure.
import http from 'node:http';
import { createHash } from 'node:crypto';
import { ROWS } from './rows-parquet.mjs';

const git = (b) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const sha = (b) => createHash('sha256').update(b).digest('hex');
export const SHA = 'a'.repeat(40);
const TOKEN = 'hf_testtokentesttokentest';

const README = `---\nlicense: apache-2.0\nlanguage: [en]\ntags: [demo]\npipeline_tag: text-generation\n---\n# Tiny model\n\nA **made-up** model for tests. It has a table:\n\n| Task | Score |\n| --- | --- |\n| One | 0.9 |\n\n## Limitations\n\nNone of it is real.\n`;
const files = {
  'README.md': Buffer.from(README), 'config.json': Buffer.from(JSON.stringify({ architectures: ['TinyForCausalLM'], hidden_size: 16, vocab_size: 100, rope_scaling: null, model_type: 'tiny' }, null, 2)),
  'old/weights.bin': Buffer.from('made-up'), 'sub/session.jsonl': Buffer.from(['{"type":"session","harness":"my-agent","id":"a","name":"What time is it"}', '{"type":"message","message":{"role":"user","content":"what time is it?"}}', '{"type":"message","message":{"role":"assistant","content":"","toolCalls":[{"id":"t1","function":{"name":"get_time","arguments":"{}"}}]}}', '{"type":"message","message":{"role":"tool","toolCallId":"t1","content":"15:00"}}', '{"type":"message","message":{"role":"assistant","content":"It is **15:00**."}}'].join('\n')), 'eval.yaml': Buffer.from('name: Questions\ntasks:\n  - id: default\n  - id: hard\n'),
  'generation_config.json': Buffer.from('{"temperature":0.7,"top_p":0.9,"max_new_tokens":256}'), 'model.safetensors': Buffer.alloc(300_000, 7), 'sub/notes.txt': Buffer.from('hello'), 'data.csv': Buffer.from('question,answer,score\nWhat is one?,1,0.9\n"Two, or more?",2,0.4\n'),
};
const SCANS = { 'old/weights.bin': { status: 'unsafe', avScan: { virusFound: false }, pickleImportScan: { status: 'unsafe', highestSafetyLevel: 'dangerous', pickleImports: [{ module: 'torch._utils', name: '_rebuild_tensor_v2', safety: 'innocuous' }, { module: 'os', name: 'system', safety: 'dangerous' }] }, jFrogScan: { status: 'unscanned', message: 'Not scanned yet' } } };
const EXTRA = new Set(['old/weights.bin', 'sub/session.jsonl', 'eval.yaml']); // only in the dataset
// One model packed in three ways, only in the repository of packed files.
const PACKED = ['chat-7b-Q2_K.gguf', 'chat-7b-Q4_K_M.gguf', 'chat-7b-Q8_0-00001-of-00002.gguf', 'chat-7b-Q8_0-00002-of-00002.gguf'];
PACKED.forEach((p, i) => { files[p] = Buffer.concat([Buffer.from('GGUF'), Buffer.alloc(120_000 + i * 40_000, i + 1)]); });
const inRepo = (id, p) => (/GGUF$/.test(id) ? PACKED.includes(p) || p === 'README.md' : !PACKED.includes(p) && (id === 'tiny/questions' || !EXTRA.has(p)));
const LARGE = new Set(['model.safetensors', ...PACKED]);
const entry = (p) => ({ type: 'file', path: p, size: files[p].length, oid: git(files[p]), ...(LARGE.has(p) ? { lfs: { oid: sha(files[p]), size: files[p].length, pointerSize: 130 } } : {}), lastCommit: { id: SHA, title: 'First files', date: '2026-12-01T10:00:00.000Z' }, securityFileStatus: SCANS[p] ?? { status: 'safe', avScan: { virusFound: false } } });

const model = (id, o = {}) => ({ _id: id, id, modelId: id, author: id.split('/')[0], likes: 1200, downloads: 345678, trendingScore: 55, private: false, gated: false, tags: ['transformers', 'safetensors', 'text-generation', 'license:apache-2.0', 'en', 'arxiv:2401.00001'], pipeline_tag: 'text-generation', library_name: 'transformers', createdAt: '2026-10-01T10:00:00.000Z', lastModified: '2026-12-20T10:00:00.000Z', sha: SHA, safetensors: { parameters: { BF16: 7_000_000_000 }, total: 7_000_000_000 }, ...o });
const MODELS = [model('tiny/chat-7b'), model('tiny/painter', { pipeline_tag: 'text-to-image', library_name: 'diffusers', tags: ['diffusers', 'text-to-image'], safetensors: undefined, likes: 900 }), model('tiny/chat-13b', { likes: 300 }), model('tiny/gated-13b', { gated: 'manual', likes: 4100 }), model('tiny/chat-1b-GGUF', { library_name: 'gguf', downloads: 5000, tags: ['gguf'], safetensors: undefined, gguf: { total: 1e9, architecture: 'tiny', chat_template: 'x' } }), model('tiny/chat-900b-GGUF', { library_name: 'gguf', tags: ['gguf'], safetensors: undefined, gguf: { total: 9e11, architecture: 'tiny', chat_template: 'x' } }), model('tiny/chat-7b-GGUF', { library_name: 'gguf', safetensors: undefined, gguf: { total: 7e9, architecture: 'tiny', context_length: 4096, chat_template: 'x' }, tags: ['gguf', 'base_model:tiny/chat-7b', 'base_model:quantized:tiny/chat-7b'], likes: 87 }), ...Array.from({ length: 40 }, (_x, i) => model(`many/model-${i + 1}`, { likes: 100 - i, downloads: 1000 * (40 - i) }))];
const DATASETS = [{ _id: 'd1', id: 'tiny/questions', author: 'tiny', likes: 321, downloads: 9876, private: false, gated: false, tags: ['task_categories:question-answering', 'size_categories:1K<n<10K', 'format:parquet', 'modality:text', 'license:mit'], createdAt: '2026-09-01T10:00:00.000Z', lastModified: '2026-12-10T10:00:00.000Z', sha: SHA, description: 'Made-up questions with made-up answers.' }];
const SPACES = [{ _id: 's1', id: 'tiny/demo-space', author: 'tiny', likes: 77, private: false, sdk: 'gradio', tags: ['gradio', 'region:us'], createdAt: '2026-11-01T10:00:00.000Z', lastModified: '2026-12-21T10:00:00.000Z', sha: SHA, cardData: { title: 'Demo Space', emoji: '🧪', colorFrom: 'yellow', colorTo: 'pink', short_description: 'Tries a made-up model' }, runtime: { stage: 'RUNNING', hardware: { current: 'cpu-basic', requested: 'cpu-basic' }, storage: null, gcTimeout: 172800, replicas: { current: 1, requested: 1 } } }];
for (const [i, [name, title, emoji, colorFrom, colorTo, likes, sdk, stage, short_description]] of [['paint-lab', 'Paint Lab', '🎨', 'indigo', 'purple', 640, 'gradio', 'RUNNING', 'Draws from a sentence, in many made-up styles'], ['voice-box', 'Voice Box', '🎙️', 'green', 'blue', 310, 'docker', 'SLEEPING', 'Reads a text aloud'], ['page-one', 'Page One', '📄', 'gray', 'gray', 12, 'static', 'RUNNING', 'A plain page with nothing to run'], ['red-ink', 'Red Ink', '🖍️', 'red', 'red', 90, 'gradio', 'RUNTIME_ERROR', 'Marks what is wrong in an essay']].entries())
  SPACES.push({ ...SPACES[0], _id: `s${i + 2}`, id: `tiny/${name}`, likes, sdk, tags: [sdk, 'region:us'], cardData: { title, emoji, colorFrom, colorTo, short_description }, runtime: { ...SPACES[0].runtime, stage } });

export function createFakeHub() {
  const state = { made: new Set(), noCopy: false, results: [{ filename: '.eval_results/questions.yaml', verified: true, data: { dataset: { id: 'tiny/questions', task_id: 'default' }, value: 87.5, date: '2026-12-01' } }, { filename: 'bad.yaml', error: 'made-up mistake' }], roles: [], moves: [], network: { restrictToIpRanges: false, ipRanges: ['203.0.113.0/24'] }, groupRules: { allowExternalInvites: false, minRoleToCreate: 'admin' }, groups: [{ id: 'g1', name: 'Research', description: 'Made-up work', spendLimits: { total: 50000, jobs: 10000 }, users: [{ user: 'ana', role: 'write' }], resources: [{ type: 'model', name: 'tiny/chat-7b' }] }, { id: 'g2', name: 'Public', users: [], resources: [] }], requests: [], commits: [], stored: new Map(), secrets: {}, variables: { MODE: { value: 'demo' } }, collections: [], discussions: [{ num: 1, title: 'Does it work?', status: 'open', isPullRequest: false, author: { name: 'ana' }, createdAt: '2026-12-18T10:00:00.000Z', numComments: 2 }, { num: 2, title: 'Fix a typo', status: 'open', isPullRequest: true, author: { name: 'bo' }, createdAt: '2026-12-19T10:00:00.000Z', numComments: 1 }], jobs: [], slow: 0, cut: 0, reply: null, chatError: null, private: false };
  let base = '';

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = decodeURIComponent(url.pathname);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const auth = req.headers.authorization === `Bearer ${TOKEN}`;
    state.requests.push({ method: req.method, path, query: url.search, auth: req.headers.authorization, headers: req.headers, body: raw.length < 2_000_000 ? raw.toString('utf8') : `<${raw.length}>` });
    const json = (value, status = 200, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'x-request-id': 'req-1', ...headers }); res.end(JSON.stringify(value)); };
    const no = (status, error, code) => json({ error }, status, { ...(code ? { 'x-error-code': code } : {}), 'x-error-message': error });
    const body = () => { try { return JSON.parse(raw.toString('utf8')); } catch { return {}; } };
    const list = (all) => {
      // As the real one does: every word has to be in the name, in any order, and an address is only letters to it.
      const q = (url.searchParams.get('search') ?? '').toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean), expand = url.searchParams.getAll('expand').length ? url.searchParams.getAll('expand') : url.searchParams.getAll('expand[]'), limit = Number(url.searchParams.get('limit') ?? 30), from = Number(url.searchParams.get('cursor') ?? 0);
      const author = url.searchParams.get('author'), tag = url.searchParams.get('pipeline_tag'), filters = url.searchParams.getAll('filter');
      let found = all.filter((x) => q.every((w) => x.id.toLowerCase().includes(w)) && (!author || x.author === author) && (!tag || x.pipeline_tag === tag) && filters.every((f) => x.tags.includes(f)));
      const sort = url.searchParams.get('sort');
      if (sort) found = [...found].sort((a, b) => (b[sort] > a[sort] ? 1 : b[sort] < a[sort] ? -1 : 0));
      const next = from + limit < found.length ? new URL(req.url, base) : null;
      if (next) next.searchParams.set('cursor', String(from + limit));
      // The size of a model is only told to those who ask for it by name.
      const told = (x) => { const { safetensors, gguf, ...rest } = x; return { ...rest, ...(safetensors && expand.includes('safetensors') ? { safetensors } : {}), ...(gguf && expand.includes('gguf') ? { gguf } : {}) }; };
      json(found.slice(from, from + limit).map(told), 200, next ? { link: `<${next}>; rel="next"` } : {});
    };

    if (path === '/api/whoami-v2') return auth ? json({ type: 'user', id: 'u1', name: 'tester', fullname: 'Test Person', email: 'x', isPro: true, avatarUrl: '', orgs: [{ type: 'org', name: 'tiny', fullname: 'Tiny', roleInOrg: 'admin' }], auth: { type: 'access_token', accessToken: { displayName: 'laptop', role: 'write', createdAt: '2026-12-01' } } }) : no(401, 'Invalid username or password.');
    if (path === '/api/models') return list(MODELS);
    if (path === '/api/datasets') return list(DATASETS);
    if (path === '/api/spaces') return list(SPACES);
    if (path === '/api/spaces/semantic-search') return json(SPACES.map((s) => ({ ...s, title: 'Demo Space', ai_short_description: 'Tries a made-up model', semanticRelevancyScore: 0.8 })));
    if (path === '/api/models-tags-by-type') return json({ library: [{ id: 'transformers', label: 'Transformers', type: 'library' }, { id: 'diffusers', label: 'Diffusers', type: 'library' }, { id: 'gguf', label: 'GGUF', type: 'library' }], language: [{ id: 'en', label: 'English', type: 'language' }, { id: 'yue', label: 'Cantonese', type: 'language' }], license: [{ id: 'license:apache-2.0', label: 'apache-2.0', type: 'license' }], pipeline_tag: [{ id: 'text-generation', label: 'Text Generation', type: 'pipeline_tag', subType: 'nlp' }, { id: 'text-to-image', label: 'Text-to-Image', type: 'pipeline_tag', subType: 'cv' }] });
    if (path === '/api/datasets-tags-by-type') return json({ task_categories: [{ id: 'task_categories:question-answering', label: 'question-answering', type: 'task_categories' }], license: [{ id: 'license:mit', label: 'mit', type: 'license' }] });
    if (path === '/api/daily_papers' || path === '/api/papers/search') return json([{ paper: { id: '2401.00001', title: 'A made-up paper about tiny models', summary: 'Nothing in it is real.', upvotes: 42, publishedAt: '2026-12-24T00:00:00.000Z', authors: [{ name: 'A. Person' }] }, title: 'A made-up paper about tiny models', numComments: 3, publishedAt: '2026-12-24T00:00:00.000Z' }]);
    if (path.startsWith('/api/papers/')) return json({ id: '2401.00001', title: 'A made-up paper about tiny models', summary: 'Nothing in it is real.', upvotes: 42, publishedAt: '2026-12-24T00:00:00.000Z', authors: [{ name: 'A. Person' }] });
    if (path.startsWith('/papers/')) { res.writeHead(200, { 'content-type': 'text/markdown' }); return res.end('# A made-up paper\n\nNothing in it is real.'); }
    if (path === '/api/collections' && req.method === 'GET') return json([{ slug: 'tiny/favourites-1', title: 'Favourites', description: 'Made-up picks', owner: { name: 'tiny' }, items: [{ _id: 'i1', type: 'model', id: 'tiny/chat-7b', likes: 1200, position: 0 }], upvotes: 5, private: false, theme: 'orange', lastUpdated: '2026-12-20T10:00:00.000Z' }, ...state.collections]);
    if (path === '/api/collections') { if (!auth) return no(401, 'Sign in'); const c = { slug: `tester/${body().title}-1`, items: [], owner: { name: 'tester' }, upvotes: 0, lastUpdated: new Date().toISOString(), ...body() }; state.collections.push(c); return json(c); }
    if (path.startsWith('/api/collections/')) return json({ slug: path.slice(17), title: 'Favourites', description: 'Made-up picks', owner: { name: 'tiny' }, items: [{ _id: 'i1', type: 'model', id: 'tiny/chat-7b', likes: 1200, position: 0 }], upvotes: 5, private: false, theme: 'orange' });
    if (/^\/api\/users\/[^/]+\/overview$/.test(path)) return json({ user: path.split('/')[3], fullname: 'Test Person', numModels: 3, numDatasets: 1, numSpaces: 2, numFollowers: 10, numFollowing: 4, numLikes: 6, details: 'Makes made-up models', isPro: true, orgs: [{ name: 'tiny', fullname: 'Tiny' }] });
    if (/^\/api\/organizations\/[^/]+\/overview$/.test(path)) return json({ name: path.split('/')[3], fullname: 'Tiny', numModels: 4, numDatasets: 1, numSpaces: 1, numFollowers: 99, numUsers: 2, details: 'A made-up organization', isVerified: true });
    if (/^\/api\/(users|organizations)\/[^/]+\/(followers|following|members)$/.test(path)) return json([{ user: 'ana', fullname: 'Ana' }, { user: 'bo', fullname: 'Bo' }]);
    const inOrg = /^\/api\/organizations\/tiny\/(.+)$/.exec(path)?.[1];
    if (inOrg) {
      if (!auth) return no(401, 'Sign in');
      const G = state.groups, one = /^resource-groups\/([^/]+)(?:\/(.*))?$/.exec(inOrg), g = one && G.find((x) => x.id === one[1]);
      if (inOrg === 'resource-groups/settings') { if (req.method === 'POST') Object.assign(state.groupRules, body()); return json(state.groupRules); }
      if (inOrg === 'resource-groups') { if (req.method === 'POST') { const n = { id: `g${G.length + 1}`, users: [], resources: [], ...body() }; G.push(n); return json(n); } return json(G); }
      if (one && !g) return no(404, 'No such resource group');
      if (g && !one[2]) { if (req.method === 'PATCH') { const b = body(); g.spendLimits = Object.fromEntries(Object.entries({ ...g.spendLimits, ...b.spendLimits }).filter(([, v]) => v !== null)); if (b.name) g.name = b.name; } if (req.method === 'DELETE') G.splice(G.indexOf(g), 1); return json(g); }
      if (g && one[2] === 'users') { g.users.push(...body().users); return json(g); }
      if (g && one[2] === 'settings') { Object.assign(g, body()); return json(g); }
      if (g && one[2] === 'invitations') return json(g.invited ?? []);
      if (g && one[2] === 'invite') { (g.invited ??= []).push({ id: 'i1', ...body() }); return json({}); }
      const m = /^members\/([^/]+)\/(role|account-type)$/.exec(inOrg);
      if (m) { state.roles.push({ user: m[1], ...body() }); return json({ success: true }); }
      if (inOrg === 'settings/tokens') return json([{ id: 't1', displayName: 'Nightly build', owner: { user: 'ana' }, role: 'fineGrained', status: 'approved', lastUsedAt: '2026-12-20T10:00:00.000Z' }]);
      if (inOrg === 'settings/network-security') { if (req.method === 'PATCH') Object.assign(state.network, body()); return json(state.network); }
      if (inOrg === 'audit-log/export') return json([{ _id: 'l1', type: 'repo.create', message: 'Made tiny/chat-7b', author: { user: 'ana' }, createdAt: '2026-12-20T10:00:00.000Z' }, { _id: 'l2', type: 'org.change_role', message: 'Made bo a writer', author: { user: 'ana' }, createdAt: '2026-12-21T10:00:00.000Z' }]);
      if (inOrg === 'settings/publisher/analytics/export') { res.writeHead(200, { 'content-type': 'text/csv' }); return res.end(`repoType,repoName,total,timestamp,downloads\n${Array.from({ length: 40 }, (_, i) => { const d = new Date(Date.UTC(2026, 10, 15 + i)).toISOString(); return `model,tiny/chat-7b,90000,${d},${2000 + i * 60 + (i % 7) * 90}\nmodel,tiny/painter,20000,${d},${900 + i * 12}\ndataset,tiny/questions,7000,${d},${300 + (i % 5) * 40}`; }).join('\n')}\n`); }
      if (inOrg === 'settings/publisher/blog-analytics/export') { res.writeHead(200, { 'content-type': 'text/csv' }); return res.end('blogTitle,blogUrl,publishedAt,date,humanViews,humanVisitors,agentViews\n"Small, and kind",https://example.com,2026-12-01,2026-12-02,87,71,23\n'); }
      if (inOrg === 'settings/repositories') return json([{ type: 'model', name: 'tiny/chat-7b', storage: 14e9 }, { type: 'dataset', name: 'tiny/questions', storage: 2e8 }]);
      if (inOrg === 'billing/credits') return json({ balanceUsd: 40, billingMode: 'postpaid', balances: [] });
      if (inOrg === 'billing/usage-by-resource-group') return json([{ name: 'Research', totalUsd: 12.4 }, { name: 'Interns', totalUsd: 3.1 }]);
      if (inOrg === 'billing/usage/inference') return json(Array.from({ length: 24 }, (_x, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, model: ['tiny/chat-7b', 'tiny/painter', 'tiny/quick-1b'][i % 3], costUsd: Math.round((0.4 + ((i * 37) % 11) * 0.21) * 100) / 100 })));
      if (/^service-accounts\/[^/]+\/trusted-publishers/.test(inOrg)) return json([{ id: 'p1', provider: 'github', claims: { repository: 'tiny/build' } }]);
    }
    if (/^\/api\/models\/[^/]+\/[^/]+\/resource-group$/.test(path)) { state.moves.push({ path, ...body() }); return json({}); }
    if (path === '/api/settings/billing/credits') return auth ? json({ balanceUsd: 12.5, credits: [{ type: 'included', amountUsd: 12.5 }] }) : no(401, 'Sign in');
    if (path === '/api/settings/webhooks') return auth ? json([{ id: 'w1', url: 'https://example.com/hook', watched: [{ type: 'user', name: 'tester' }], domains: ['repo'], disabled: false }]) : no(401, 'Sign in');
    if (path === '/api/validate-yaml') { const b = body(); return /^---\n[\s\S]*\n---/.test(b.content) ? json({ errors: [], warnings: /license/.test(b.content) ? [] : [{ message: 'no license' }] }) : json({ error: 'No header', errors: [{ message: 'No header' }] }, 400); }
    if (path === '/api/repos/create') { if (auth) state.made.add(`${body().organization ?? 'tester'}/${body().name}`); return auth ? json({ url: `${base}/tester/${body().name}`, name: `tester/${body().name}` }) : no(401, 'Sign in'); }
    if (path === '/api/repos/delete') return auth ? json({}) : no(401, 'Sign in');
    if (/^\/api\/jobs\/(tester|tiny)$/.test(path) && req.method === "GET" && state.jobs) return auth ? json(state.jobs) : no(401, "Sign in");
    if (path === '/api/jobs/hardware' || path === '/api/spaces/hardware') return json([{ name: 'cpu-basic', prettyName: 'CPU Basic', cpu: '2 vCPU', ram: '16 GB', accelerator: null, unitCostUSD: 0, unitLabel: 'minute' }, { name: 'a10g-small', prettyName: 'Nvidia A10G small', cpu: '4 vCPU', ram: '15 GB', accelerator: { type: 'gpu', model: 'A10G', quantity: '1', vram: '24 GB' }, unitCostUSD: 0.0167, unitLabel: 'minute' }]);
    if (/^\/api\/jobs\/[^/]+$/.test(path)) {
      if (!auth) return no(401, 'Sign in');
      if (req.method === 'POST') { const j = { id: `job${state.jobs.length + 1}`, createdAt: new Date().toISOString(), owner: { name: 'tester' }, status: { stage: 'RUNNING', message: null }, ...body() }; state.jobs.unshift(j); return json(j); }
      return json(state.jobs);
    }
    if (/^\/api\/jobs\/[^/]+\/[^/]+\/metrics$/.test(path)) {
      res.writeHead(200, { 'content-type': 'text/event-stream' }); let n = 0;
      const say = () => { n++; res.write(`event: metric\ndata: ${JSON.stringify({ cpu_usage_pct: 40 + ((n * 7) % 20), cpu_millicores: 3500, memory_used_bytes: 4e9 + n * 5e7, memory_total_bytes: 15e9, rx_bps: 0, tx_bps: 0, gpus: { a1: { utilization: 80 + ((n * 5) % 17), memory_used_bytes: 12e9 + n * 1e8, memory_total_bytes: 22.8e9 } }, replica: 'x' })}\n\n`); };
      say(); const t = setInterval(say, state.beat ?? 1000); req.on('close', () => clearInterval(t)); return undefined;
    }
    if (/^\/api\/jobs\/[^/]+\/[^/]+$/.test(path) && req.method === 'GET' && state.jobs) { const j = state.jobs.find((x) => x.id === path.split('/').pop()); return j ? json(j) : no(404, 'Not found'); }
    if (/^\/api\/jobs\/[^/]+\/[^/]+\/logs$/.test(path)) { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: {"data":"===== Job started","timestamp":"2026-12-26T00:00:00Z"}\n\n'); res.write('data: {"data":"Hello from a made-up job","timestamp":"2026-12-26T00:00:01Z"}\n\n'); return res.end(); }
    if (/^\/api\/jobs\/[^/]+\/[^/]+(\/cancel)?$/.test(path)) return json(state.jobs[0] ?? {});
    if (/^\/api\/scheduled-jobs\/[^/]+$/.test(path)) return json(state.schedules ?? []);
    if (path === '/api/buckets/tester/store') return auth ? json({ id: 'tester/store', private: true, description: 'Made-up store', size: 123456, totalFiles: 3 }) : no(401, 'Sign in');
    if (path.startsWith('/api/buckets/tester/store/tree')) return auth ? json([{ type: 'directory', path: 'run-1' }, { type: 'file', path: 'notes.txt', size: 456 }]) : no(401, 'Sign in');
    if (/^\/api\/buckets\/[^/]+$/.test(path)) return auth ? json([{ id: 'tester/store', private: true, createdAt: '2026-12-01T00:00:00.000Z', size: 123456, totalFiles: 3 }]) : no(401, 'Sign in');
    if (path === '/.well-known/openapi.json') return json({ openapi: '3.1.0', paths: { '/api/trending': { get: { summary: 'Get trending repositories', tags: ['repos'], parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer' } }, { name: 'type', in: 'query', schema: { type: 'string', enum: ['all', 'model'] } }] } }, '/api/things/{id}': { delete: { summary: 'Delete a thing', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] } } } });
    if (path === '/api/trending') return json({ recentlyTrending: [{ repoType: 'model', repoData: MODELS[0] }] });

    // Repositories
    const repo = /^\/api\/(models|datasets|spaces)\/([^/]+\/[^/]+)(?:\/(.*))?$/.exec(path);
    if (repo) {
      const [, kind, id, rest = ''] = repo;
      const info = [...MODELS, ...DATASETS, ...SPACES].find((x) => x.id === id) ?? (state.made.has(id) ? { id, tags: [] } : undefined);
      if (!info) return no(404, 'Repository not found', 'RepoNotFound');
      if (url.searchParams.getAll('expand[]').concat(url.searchParams.getAll('expand')).includes('inferenceProviderMapping') && id === 'tiny/painter') return json({ _id: 'p1', id, inference: 'warm', inferenceProviderMapping: { 'hf-inference': { status: 'live', providerId: id, task: 'text-to-image' } } });
      if (rest.startsWith('paths-info/')) return json([].concat(body().paths ?? []).filter((x) => x in files).map((x) => ({ type: 'file', path: x, size: 10, oid: SHA })));
      if (rest === '' || rest.startsWith('revision/')) return json({ ...info, cardData: info.cardData ?? { license: 'apache-2.0', language: ['en'], tags: ['demo'] }, siblings: Object.keys(files).filter((p) => inRepo(id, p)).map((f) => ({ rfilename: f })), config: { architectures: ['TinyForCausalLM'] }, inferenceProviderMapping: { together: { status: 'live', providerId: id, task: 'conversational' } }, ...(url.searchParams.getAll('expand').includes('evalResults') || url.searchParams.getAll('expand[]').includes('evalResults') ? { evalResults: state.results } : {}) });
      if (rest === 'duplicate') return state.noCopy ? no(400, 'This repository cannot be duplicated') : auth ? json({ url: `${base}/${body().repository}` }) : no(401, 'Sign in');
      if (rest === 'lfs-files') return auth ? json([{ fileOid: 'f1', filename: 'model.safetensors', oid: 'c'.repeat(64), size: 300000, pushedAt: '2026-12-02T10:00:00.000Z', ref: 'main', pusher: { user: 'ana' } }]) : no(401, 'Sign in first');
      if (rest.startsWith('user-access-request/')) return auth ? json([{ status: rest.split('/')[1], timestamp: '2026-12-20T10:00:00.000Z', user: { _id: 'u9', user: 'ana', fullname: 'Ana' } }]) : no(401, 'Sign in first');
      if (rest.startsWith('tree/')) {
        const folder = rest.split('/').slice(2).join('/');
        const all = Object.keys(files).filter((p) => inRepo(id, p)).filter((p) => !folder || p.startsWith(`${folder}/`));
        if (url.searchParams.get('recursive') === 'true') return json(all.map(entry));
        const out = [], seen = new Set();
        for (const p of all) { const r = folder ? p.slice(folder.length + 1) : p; if (r.includes('/')) { const d = [folder, r.split('/')[0]].filter(Boolean).join('/'); if (!seen.has(d)) { seen.add(d); out.push({ type: 'directory', path: d, oid: SHA, size: 0 }); } } else out.push(entry(p)); }
        return json(out);
      }
      if (rest === 'leaderboard') return json([{ rank: 1, modelId: 'tiny/chat-7b', value: 87.5, filename: '.eval_results/questions.yaml', verified: true, source: null, author: { type: 'org', name: 'tiny' } }, { rank: 2, modelId: 'tiny/other', value: 61, filename: '.eval_results/questions.yaml', verified: false, source: null, author: { type: 'user', name: 'tester' }, notes: 'without tools' }]);
      if (rest.startsWith('commits/')) return json([{ id: SHA, title: 'First files', message: '', authors: [{ user: 'ana', avatar: '' }], date: '2026-12-01T10:00:00.000Z' }]);
      if (rest === 'refs') return json({ branches: [{ name: 'main', ref: 'refs/heads/main', targetCommit: SHA }], tags: [{ name: 'v1', ref: 'refs/tags/v1', targetCommit: SHA }], converts: [], pullRequests: [] });
      if (rest === 'discussions' && req.method === 'GET') return json({ discussions: state.discussions, count: state.discussions.length, start: 0 });
      if (rest === 'discussions') { if (!auth) return no(401, 'Sign in'); const d = { num: state.discussions.length + 1, title: body().title, status: 'open', isPullRequest: !!body().pullRequest, author: { name: 'tester' }, createdAt: new Date().toISOString() }; state.discussions.push(d); return json(d); }
      if (/^discussions\/\d+$/.test(rest)) { const d = state.discussions.find((x) => x.num === Number(rest.split('/')[1])); return json({ ...d, repo: { name: id, type: kind.slice(0, -1) }, events: [{ id: 'e1', type: 'comment', author: d.author, createdAt: d.createdAt, data: { latest: { raw: 'Has anyone **run** this?', html: '' }, hidden: false } }, { id: 'e2', type: 'status-change', author: { name: 'bo' }, createdAt: d.createdAt, data: { status: 'open' } }], filesWithConflicts: [], changes: { base: 'refs/heads/main' }, diffUrl: null }); }
      if (/^discussions\/\d+\/comment$/.test(rest)) return auth ? json({ newMessage: { id: 'e9' } }) : no(401, 'Sign in');
      if (rest === 'likers') return json([{ user: 'ana', fullname: 'Ana' }]);
      if (rest === 'runtime') return json(SPACES[0].runtime);
      if (rest === 'variables') { if (req.method === 'POST') state.variables[body().key] = { value: body().value }; return json(state.variables); }
      if (rest === 'secrets') { if (req.method === 'POST') state.secrets[body().key] = {}; return json(state.secrets); }
      if (rest === 'settings') return auth ? json(body()) : no(401, 'Sign in');
      if (rest.startsWith('preupload/')) return json({ files: body().files.map((f) => ({ path: f.path, uploadMode: f.size > 1000 || f.path.endsWith('.bin') ? 'lfs' : 'regular', shouldIgnore: f.path === 'ignored.txt' })) });
      if (rest.startsWith('commit/')) { if (!auth) return no(401, 'Sign in'); state.commits.push(raw.toString('utf8').split('\n').map((l) => JSON.parse(l))); return json({ success: true, commitOid: 'b'.repeat(40), commitUrl: `${base}/${id}/commit/${'b'.repeat(40)}`, ...(url.searchParams.get('create_pr') ? { pullRequestUrl: `${base}/${id}/discussions/9` } : {}) }); }
      return no(404, 'Not found');
    }
    if (path.endsWith('.git/info/lfs/objects/batch')) return json({ transfer: 'basic', objects: body().objects.map((o) => (state.stored.has(o.oid) ? { oid: o.oid, size: o.size } : o.size > 2_000_000 ? { oid: o.oid, size: o.size, actions: { upload: { href: `${base}/store-done/${o.oid}`, header: Object.fromEntries([['chunk_size', '1000000'], ...Array.from({ length: Math.ceil(o.size / 1_000_000) }, (_x, i) => [String(i + 1), `${base}/store/${o.oid}/${i + 1}`])]) } } } : { oid: o.oid, size: o.size, actions: { upload: { href: `${base}/store/${o.oid}` }, verify: { href: `${base}/verify`, header: {} } } })) });
    if (path.startsWith('/store/')) { const [, , oid, part] = path.split('/'); if (part) state.stored.set(`${oid}/${part}`, raw); else state.stored.set(oid, raw); res.writeHead(200, { etag: `"p${part ?? 0}"` }); return res.end(); }
    if (path.startsWith('/store-done/')) { const oid = path.split('/')[2]; state.stored.set(oid, Buffer.concat(body().parts.map((p) => state.stored.get(`${oid}/${p.partNumber}`)))); return json({}); }
    if (path === '/verify') return json({});
    if (path === '/datasets/tiny/questions/resolve/refs/convert/parquet/default/train/0000.parquet' || path.endsWith('/resolve/refs%2Fconvert%2Fparquet/default/train/0000.parquet')) { const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? ''); const part = m ? ROWS.subarray(Number(m[1]), Number(m[2]) + 1) : ROWS; res.writeHead(m ? 206 : 200, { 'content-length': part.length }); return res.end(part); }
    const file = /^\/(?:datasets\/|spaces\/)?([^/]+\/[^/]+)\/(resolve|raw)\/([^/]+)\/(.+)$/.exec(path);
    if (file) {
      if (file[1] === 'tiny/gated-13b') return no(403, 'Access to model tiny/gated-13b is restricted.', 'GatedRepo');
      const data = files[file[4]];
      if (!data) return no(404, 'Entry not found', 'EntryNotFound');
      const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      const from = m ? Number(m[1]) : 0, to = m?.[2] ? Math.min(data.length, Number(m[2]) + 1) : data.length;
      res.writeHead(m ? 206 : 200, { 'content-type': 'application/octet-stream', 'content-length': to - from, ...(m ? { 'content-range': `bytes ${from}-${to - 1}/${data.length}` } : {}) });
      if (state.cut > 0 && data.length > 100_000) { state.cut--; res.write(data.subarray(from, from + 100_000)); setTimeout(() => res.destroy(), 20); return; }
      if (state.slow && data.length > 100_000) { for (let i = from; i < to; i += 20_000) { if (res.destroyed) return; res.write(data.subarray(i, Math.min(to, i + 20_000))); await new Promise((r) => setTimeout(r, state.slow)); } return res.end(); }
      return res.end(data.subarray(from, to));
    }

    // Chat
    if (path.startsWith('/router/hf-inference/models/')) {
      if (!auth) return no(401, 'Invalid token');
      const say = JSON.parse(raw.toString() || '{}'), n = [...String(say.inputs ?? '') + JSON.stringify(say.parameters ?? {}) + (state.pictures = (state.pictures ?? 0) + 1)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), w = say.parameters?.width ?? 512, h = say.parameters?.height ?? 512;
      res.writeHead(200, { 'content-type': 'image/svg+xml' });
      return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><rect width="100" height="100" fill="hsl(${n % 360} 45% 24%)"/><circle cx="${30 + (n % 40)}" cy="30" r="13" fill="#ffc53d"/><path d="M0 74q25-9 50 0t50 0v26H0z" fill="hsl(${(n + 40) % 360} 45% 38%)"/></svg>`);
    }
    if (path === '/router/v1/models') return json({ object: 'list', data: [{ id: 'tiny/chat-7b', object: 'model', owned_by: 'tiny', architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] }, reasoning: { supported_efforts: ['high', 'low', 'none'] }, providers: [{ provider: 'together', provider_name: 'Together', status: 'live', context_length: 131072, pricing: { input: 0.3, output: 1.2 }, supports_tools: true, supports_structured_output: true, first_token_latency_ms: 240, throughput: 210 }, { provider: 'groq', provider_name: 'Groq', status: 'live', context_length: 65536, pricing: { input: 0.5, output: 0.9 }, supports_tools: false, throughput: 800 }] }, { id: 'tiny/quick-1b', object: 'model', owned_by: 'tiny', architecture: { input_modalities: ['text'], output_modalities: ['text'] }, providers: [{ provider: 'groq', status: 'live', context_length: 8192, pricing: { input: 0, output: 0 }, is_free: true }] }] });
    if (path === '/router/v1/chat/completions' || path === '/v1/chat/completions') {
      if (path.startsWith('/router') && !auth) return no(401, 'Invalid token');
      if (state.chatError) return json({ error: { message: state.chatError } }, 422);
      const b = body();
      res.writeHead(200, { 'content-type': 'text/event-stream', 'x-inference-provider': 'together' });
      const say = (delta, o = {}) => res.write(`data: ${JSON.stringify({ id: 'c1', model: b.model, choices: [{ index: 0, delta, finish_reason: null, ...o }] })}\n\n`);
      const last = b.messages.at(-1);
      const asked = typeof last.content === 'string' ? last.content : (last.content ?? []).map((p) => p.text ?? '[picture]').join(' ');
      say({ role: 'assistant', content: '' });
      if (/think/i.test(asked)) say({ reasoning_content: 'Let me see. ' });
      if (/weather/i.test(asked) && b.tools) { say({ tool_calls: [{ index: 0, id: 't1', type: 'function', function: { name: 'get_weather', arguments: '{"city":' } }] }); say({ tool_calls: [{ index: 0, function: { arguments: '"Hong Kong"}' } }] }); }
      const helper = b.tools?.find((t) => t.function.name.startsWith('helper_'))?.function.name;
      if (/get help/i.test(asked) && helper) { say({ tool_calls: [{ index: 0, id: 't3', type: 'function', function: { name: helper, arguments: '{"task":"Count the dumplings"}' } }] }); say({}, { finish_reason: 'tool_calls' }); res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 9, completion_tokens: 5, total_tokens: 14 } })}\n\n`); res.write('data: [DONE]\n\n'); return res.end(); }
      const adder = b.tools?.find((t) => t.function.name.endsWith('__add'))?.function.name;
      if (/add up/i.test(asked) && adder) { say({ tool_calls: [{ index: 0, id: 't2', type: 'function', function: { name: adder, arguments: '{"a":2,"b":40}' } }] }); say({}, { finish_reason: 'tool_calls' }); res.write('data: [DONE]\n\n'); return res.end(); }
      const text = state.reply ?? `You said: "${asked}". This is a **stand-in** answer from a test server, with a list:\n\n- one\n- two\n\n\`\`\`python\nprint("hello")\n\`\`\`\n`;
      for (const word of text.split(/(?<= )/)) { if (res.destroyed) return; say({ content: word }); await new Promise((r) => setTimeout(r, state.slow || 2)); }
      say({}, { finish_reason: 'stop' });
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 34, total_tokens: 46 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    if (path === '/v1/models') return json({ data: [{ id: 'local-model' }] });
    // The source of the Codex reset meter, with made-up events of every kind.
    if (path === '/resets/api/forecast') return state.resetsDown ? no(503, 'away') : json({ probabilities: { rounded_24h: 24, rounded_48h: 41 }, confidence: 'low', last_reset_at: new Date(Date.now() - 31 * 3.6e6).toISOString(), updated_at: new Date(Date.now() - 12 * 6e4).toISOString() });
    if (path === '/resets/api/timeline') { const e = (id, h, group, summary, o = {}) => ({ id, announced_at: new Date(Date.now() - h * 3.6e6).toISOString(), type: group, group, announcement_state: 'announced', summary, url: `https://example.com/post/${id}`, ...o });
      return state.resetsDown ? no(503, 'away') : json({ events: [...(state.resetsNew ? [e('n1', 0.05, 'reset', 'Limits are back to full for every plan')] : []), e('h1', 5, 'reset', 'Another one may come this week', { announcement_state: 'hinted' }), e('c1', 20, 'credits', 'Extra credits for the holidays'), e('r1', 31, 'reset', 'Reset for everyone after the slow morning'), e('b1', 52, 'reset', 'One reset to keep for later', { banked_grant: true }), e('o1', 75, 'boost', 'Double room until Sunday'), e('u1', 98, 'unlock', 'The large model is open to every plan')] }); }

    // Trackio, with two made-up runs
    if (path.startsWith('/api/get_')) {
      const what = path.slice(5), runs = [{ id: 'r1', name: 'sft-small', created_at: '2026-12-25T10:00:00Z' }, { id: 'r2', name: 'sft-large', created_at: '2026-12-26T01:00:00Z' }];
      if (what === 'get_all_projects') return json({ data: ['dim-sum'] });
      if (what === 'get_runs_for_project') return json({ data: runs });
      if (what === 'get_run_configs') return json({ data: { r1: { learning_rate: 0.0002, model: 'tiny/chat-7b', _Created: 'x' }, r2: { learning_rate: 0.00005, model: 'tiny/chat-7b' } } });
      if (what === 'get_logs_batch') return json({ data: body().runs.map((r, k) => ({ run: r.run, run_id: r.run_id, logs: Array.from({ length: 40 }, (_, i) => ({ step: i, timestamp: 'x', loss: 2 * Math.exp(-i / (10 + k * 8)) + 0.4, ...(i % 5 ? {} : { 'eval/accuracy': 1 - Math.exp(-i / 20) }) })) })) });
      return json({ error: 'Unknown API' }, 404);
    }

    // Dataset viewer
    if (path === '/viewer/splits') return json({ splits: [{ dataset: 'tiny/questions', config: 'default', split: 'train' }, { dataset: 'tiny/questions', config: 'default', split: 'test' }] });
    if (path === '/viewer/is-valid') return json({ preview: true, viewer: true, search: true, filter: true, statistics: true });
    if (['/viewer/rows', '/viewer/search', '/viewer/filter', '/viewer/first-rows'].includes(path)) { const from = Number(url.searchParams.get('offset') ?? 0), n = Number(url.searchParams.get('length') ?? 100); return json({ features: [{ feature_idx: 0, name: 'question', type: { dtype: 'string', _type: 'Value' } }, { feature_idx: 1, name: 'answer', type: { dtype: 'string', _type: 'Value' } }, { feature_idx: 2, name: 'score', type: { dtype: 'float32', _type: 'Value' } }], rows: Array.from({ length: Math.min(n, 250 - from) }, (_x, i) => ({ row_idx: from + i, row: { question: `Made-up question ${from + i + 1}?`, answer: `Answer ${from + i + 1}`, score: ((from + i) % 10) / 10 }, truncated_cells: [] })), num_rows_total: 250, num_rows_per_page: 100, partial: false }); }
    if (path === '/viewer/size') return json({ size: { dataset: { num_rows: 250, num_bytes_original_files: 4096, num_bytes_parquet_files: 2048 }, splits: [] } });
    if (path === '/viewer/statistics') return json({ num_examples: 250, statistics: [{ column_name: 'score', column_type: 'float', column_statistics: { nan_count: 0, min: 0, max: 0.9, mean: 0.45, median: 0.45, std: 0.28, histogram: { hist: [50, 50, 50, 50, 50], bin_edges: [0, 0.2, 0.4, 0.6, 0.8, 0.9] } } }, { column_name: 'question', column_type: 'string_text', column_statistics: { nan_count: 0, min: 19, max: 22, mean: 21, histogram: { hist: [10, 90, 150], bin_edges: [19, 20, 21, 22] } } }] });
    if (path === '/viewer/parquet') return json({ parquet_files: [{ dataset: 'tiny/questions', config: 'default', split: 'train', url: `${base}/datasets/tiny/questions/resolve/refs%2Fconvert%2Fparquet/default/train/0000.parquet`, filename: '0000.parquet', size: ROWS.length }] });

    // Endpoints
    if (/^\/endpoints\/endpoint\/[^/]+(\/[^/]+)?$/.test(path) && req.method === 'GET') {
      const one = { name: 'my-endpoint', type: 'authenticated', status: { state: 'paused', url: null, message: '' }, model: { repository: 'tiny/chat-7b', task: 'text-generation' }, compute: { accelerator: 'gpu', instanceType: 'nvidia-a10g', instanceSize: 'x1', scaling: { minReplica: 0, maxReplica: 1 } }, provider: { vendor: 'aws', region: 'us-east-1' } }, items = [one, { ...one, name: 'reader', status: { state: 'running', url: 'https://reader.example.test', readyReplica: 1, message: '' }, compute: { ...one.compute, instanceType: 'nvidia-t4' } }, { ...one, name: 'night-shift', status: { state: 'scaledToZero', url: 'https://night.example.test', readyReplica: 0, message: '' } }];
      const name = path.split('/')[4]; return !auth ? no(401, 'Sign in') : !name ? json({ items }) : items.some((x) => x.name === name) ? json(items.find((x) => x.name === name)) : no(404, 'Not found');
    }
    if (/^\/endpoints\/compute\//.test(path)) { const c = (accelerator, instanceType, instanceSize, architecture, gpuMemoryGb, pricePerHour, eu = 'available') => ({ accelerator, instanceType, instanceSize, architecture, numAccelerators: 1, numCpus: 4, memoryGb: 16, gpuMemoryGb, pricePerHour, deprecated: false, reserved: false, geoRegions: [{ geoRegionName: 'us', computeStatus: 'available' }, { geoRegionName: 'eu', computeStatus: eu }], quota: { maxAccelerators: 4, usedAccelerators: 1 } });
      return json({ computes: [c('gpu', 'nvidia-t4', 'x1', 'Nvidia T4', 16, 0.5), c('gpu', 'nvidia-l4', 'x1', 'Nvidia L4', 24, 0.8, 'low_availability'), c('gpu', 'nvidia-a10g', 'x1', 'Nvidia A10G', 24, 1), c('gpu', 'nvidia-a100', 'x1', 'Nvidia A100', 80, 2.5, 'not_available'), c('cpu', 'intel-icl', 'x1', 'Intel Ice Lake', undefined, 0.032), { ...c('gpu', 'nvidia-old', 'x1', 'Nvidia old', 8, 0.1), deprecated: true }] }); }
    if (/^\/catalog(\/api)?\/list$/.test(path)) return json({ items: [{ repoId: 'tiny/chat-7b', modelName: 'chat-7b', authorName: 'tiny', license: 'MIT', task: 'text-generation', createdAt: '2026-12-01T00:00:00.000Z', recipes: [{ publicId: 'made-up-noodles', accelerator: 'gpu', engineType: 'vllm', defaultInstance: 'nvidia-a10g-x1' }] }] });
    if (/\/recipe\/[\w-]+\/deploy$/.test(path)) { if (!auth) return no(401, 'Sign in'); return json({ endpoint: { name: body().config?.name ?? 'ready-1' } }); }
    return no(404, `The stand-in does not know ${req.method} ${path}`);
  });
  return {
    state, files, TOKEN,
    listen: (port = 0) => new Promise((ok) => server.listen(port, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; ok(base); })),
    close: () => { server.closeAllConnections(); return new Promise((ok) => server.close(ok)); },
  };
}

if (process.argv[1]?.endsWith('fake-hub.mjs')) { const hub = createFakeHub(); console.log(await hub.listen(Number(process.env.PORT ?? 0))); }
