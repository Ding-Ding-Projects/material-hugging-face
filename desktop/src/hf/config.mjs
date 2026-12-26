// The Hugging Face configuration of this computer: every environment variable the official tools
// read, with what it does. The app follows the values set here, and can write them out for a
// terminal. Values already set in the environment win unless the person overrides them.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const v = (name, type, group, en, yue, o = {}) => ({ name, type, group, en, yue, ...o });
export const VARIABLES = [
  v('HF_HOME', 'folder', 'folders', 'Main folder of Hugging Face on this computer. The cache and the token file live in it.', 'Hugging Face 喺呢部電腦嘅主資料夾，快取同 token 檔都喺入面。', { default: '~/.cache/huggingface' }),
  v('HF_HUB_CACHE', 'folder', 'folders', 'Where downloaded models, datasets and Spaces are kept.', '下載咗嘅模型、數據集同 Space 放喺邊。', { default: '$HF_HOME/hub' }),
  v('HF_XET_CACHE', 'folder', 'folders', 'Where pieces of large files are kept between transfers.', '大檔案分塊放喺邊。', { default: '$HF_HOME/xet' }),
  v('HF_ASSETS_CACHE', 'folder', 'folders', 'Where libraries keep files they made themselves.', '函式庫自己整嘅檔案放喺邊。', { default: '$HF_HOME/assets' }),
  v('HF_DATASETS_CACHE', 'folder', 'folders', 'Where the datasets library keeps prepared data.', 'datasets 函式庫放整好嘅數據嘅位。', { default: '$HF_HOME/datasets' }),
  v('HF_TOKEN_PATH', 'file', 'folders', 'File other Hugging Face programs read the token from.', '其他 Hugging Face 程式喺邊個檔讀 token。', { default: '$HF_HOME/token' }),
  v('HF_ENDPOINT', 'url', 'network', 'Address of the Hub. Change it only for a private Hub or a mirror. Your token is sent there.', 'Hub 嘅地址，淨係用私人 Hub 或者鏡像先要改。你個 token 會送去嗰度。', { default: 'https://huggingface.co' }),
  v('HF_INFERENCE_ENDPOINT', 'url', 'network', 'Address used for model calls instead of the default one.', '呼叫模型用嘅地址。', { default: 'https://router.huggingface.co' }),
  v('HF_HUB_OFFLINE', 'bool', 'network', 'Ask nothing over the network. Only what is already downloaded works.', '唔用網絡，淨係用已經下載咗嘅嘢。'),
  v('HF_HUB_DOWNLOAD_TIMEOUT', 'int', 'network', 'Seconds to wait for an answer while downloading.', '下載時等回應幾多秒。', { default: '10', min: 1, max: 3600 }),
  v('HF_HUB_ETAG_TIMEOUT', 'int', 'network', 'Seconds to wait when asking whether a file changed.', '問檔案有冇變嗰陣等幾多秒。', { default: '10', min: 1, max: 3600 }),
  v('HF_HUB_DISABLE_XET', 'bool', 'transfer', 'Download large files the older way instead of through Xet.', '大檔案用舊方法下載，唔經 Xet。'),
  v('HF_XET_HIGH_PERFORMANCE', 'bool', 'transfer', 'Use all the bandwidth and processor for transfers.', '傳送時用盡頻寬同處理器。'),
  v('HF_HUB_DISABLE_SHARED_BLOBS', 'bool', 'transfer', 'Do not share identical pieces between repositories in the cache.', '唔好喺快取入面共用相同分塊。'),
  v('HF_HUB_DISABLE_SYMLINKS', 'bool', 'transfer', 'Copy files in the cache instead of linking them. Uses more space.', '快取用複製，唔用連結，會用多啲空間。'),
  v('HF_HUB_DISABLE_SYMLINKS_WARNING', 'bool', 'messages', 'Hide the message about links on Windows.', '收埋 Windows 連結嘅提示。'),
  v('HF_HUB_DISABLE_PROGRESS_BARS', 'bool', 'messages', 'Hide progress bars in other Hugging Face programs.', '其他程式唔顯示進度條。'),
  v('HF_HUB_DISABLE_TELEMETRY', 'bool', 'messages', 'Do not send usage numbers from other Hugging Face programs.', '其他程式唔好送使用數據。'),
  v('HF_HUB_DISABLE_EXPERIMENTAL_WARNING', 'bool', 'messages', 'Hide the message about features that may change.', '收埋實驗功能嘅提示。'),
  v('HF_HUB_DISABLE_UPDATE_CHECK', 'bool', 'messages', 'Do not look for a newer version of the hf command.', '唔好檢查 hf 指令有冇新版。'),
  v('HF_HUB_DISABLE_IMPLICIT_TOKEN', 'bool', 'messages', 'Send the token only when a program asks for it.', '程式要求先好送 token。'),
  v('HF_HUB_VERBOSITY', 'choice', 'messages', 'How much other Hugging Face programs say.', '其他程式講幾多嘢。', { options: ['debug', 'info', 'warning', 'error', 'critical'], default: 'warning' }),
  v('HF_DEBUG', 'bool', 'messages', 'Write every request of other Hugging Face programs to the screen.', '其他程式將每個請求印出嚟。'),
  v('HF_XET_SHARD_CACHE_SIZE_LIMIT', 'size', 'transfer', 'Most space for the notes about pieces already uploaded, in bytes or like 16gb. More makes repeated uploads faster.', '記住上載過邊啲分塊最多用幾多空間，用位元組或者好似 16gb 咁寫。多啲，重複上載會快啲。', { default: '16gb' }),
  v('DO_NOT_TRACK', 'bool', 'messages', 'Ask every program that follows this sign, not only those of Hugging Face, to send no usage numbers.', '叫所有睇呢個記號嘅程式唔好送使用數據，唔止 Hugging Face 嘅。'),
  v('NO_COLOR', 'bool', 'messages', 'Print without colours in a terminal.', '終端機唔用顏色。'),
  v('HF_MODULES_CACHE', 'folder', 'libraries', 'Where code that comes with a model or a metric is kept.', '跟模型或者指標一齊嚟嘅程式碼放喺邊。', { default: '$HF_HOME/modules' }),
  v('HF_EVALUATE_CACHE', 'folder', 'libraries', 'Where the evaluate library keeps its files.', 'evaluate 函式庫嘅檔案放喺邊。', { default: '$HF_HOME/evaluate' }),
  v('HF_METRICS_CACHE', 'folder', 'libraries', 'Where the evaluate library keeps results it is working on.', 'evaluate 函式庫計緊嘅結果放喺邊。', { default: '$HF_HOME/metrics' }),
  v('TRANSFORMERS_OFFLINE', 'bool', 'libraries', 'The older way to keep the libraries off the network. It works like HF_HUB_OFFLINE.', '叫函式庫唔用網絡嘅舊寫法，同 HF_HUB_OFFLINE 一樣。'),
  v('HF_DATASETS_OFFLINE', 'bool', 'libraries', 'The datasets library uses only what is already here.', 'datasets 函式庫淨係用已經有嘅嘢。'),
  v('HF_EVALUATE_OFFLINE', 'bool', 'libraries', 'The evaluate library uses only what is already here.', 'evaluate 函式庫淨係用已經有嘅嘢。'),
  v('HF_DATASETS_IN_MEMORY_MAX_SIZE', 'int', 'libraries', 'Datasets smaller than this many bytes are kept in memory. 0 switches it off.', '細過呢個位元組數嘅數據集會放喺記憶體，0 即係唔用。', { default: '0', min: 0, max: 1e15 }),
  v('HF_DATASETS_DISABLE_PROGRESS_BARS', 'bool', 'libraries', 'Hide the progress bars of the datasets library.', 'datasets 函式庫唔顯示進度條。'),
  v('HF_ENABLE_PARALLEL_LOADING', 'bool', 'libraries', 'Diffusers loads the parts of a model at the same time.', 'Diffusers 同時載入模型嘅各部分。'),
  v('TRANSFORMERS_NO_ADVISORY_WARNINGS', 'bool', 'libraries', 'Hide the advice of Transformers that is not about a problem.', '收埋 Transformers 啲唔係問題嘅建議。'),
  v('TRANSFORMERS_VERBOSITY', 'choice', 'libraries', 'How much Transformers says.', 'Transformers 講幾多嘢。', { options: ['debug', 'info', 'warning', 'error', 'critical'], default: 'warning' }),
  v('DATASETS_VERBOSITY', 'choice', 'libraries', 'How much the datasets library says.', 'datasets 函式庫講幾多嘢。', { options: ['debug', 'info', 'warning', 'error', 'critical'], default: 'warning' }),
  v('DIFFUSERS_VERBOSITY', 'choice', 'libraries', 'How much Diffusers says.', 'Diffusers 講幾多嘢。', { options: ['debug', 'info', 'warning', 'error', 'critical'], default: 'warning' }),
  v('ACCELERATE_LOG_LEVEL', 'choice', 'libraries', 'How much Accelerate says.', 'Accelerate 講幾多嘢。', { options: ['DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL'] }),
  v('HF_XET_NUM_CONCURRENT_RANGE_GETS', 'int', 'older', 'How many pieces of one file are fetched at once. hf_xet 1.3 and later choose this themselves.', '一個檔案同時攞幾多塊。hf_xet 1.3 之後自己決定。', { default: '16', min: 1, max: 256 }),
  v('HF_XET_RECONSTRUCT_WRITE_SEQUENTIALLY', 'bool', 'older', 'Write files from start to end, for hard disks. hf_xet 1.3 and later always do.', '由頭寫到尾，啱用喺硬碟。hf_xet 1.3 之後一定係咁。'),
  v('HF_XET_CHUNK_CACHE_SIZE_BYTES', 'int', 'older', 'Space for pieces kept between downloads. New versions of hf_xet no longer keep them.', '下載之間留低分塊用幾多空間。新版 hf_xet 已經唔留。', { min: 0, max: 1e15 }),
  v('HF_HUB_ENABLE_HF_TRANSFER', 'bool', 'older', 'The former fast transfer. New versions use HF_XET_HIGH_PERFORMANCE instead.', '以前嘅快速傳送。新版改用 HF_XET_HIGH_PERFORMANCE。'),
];

export const HOSTS = { hub: 'https://huggingface.co', router: 'https://router.huggingface.co', endpoints: 'https://api.endpoints.huggingface.cloud/v2', catalog: 'https://endpoints.huggingface.co/api/v1/catalog', viewer: 'https://datasets-server.huggingface.co' };
const APP = { parallel: { min: 1, max: 16, default: 4 }, billTo: { max: 200, default: '' } };

const truthy = (s) => /^(1|on|yes|true)$/i.test(String(s ?? ''));

export function check(name, value) {
  const d = VARIABLES.find((x) => x.name === name);
  if (!d) return 'That setting is not known.';
  if (value === null || value === '') return '';
  const s = String(value);
  if (s.length > 1000 || /[\0\r\n]/.test(s)) return 'That value has characters that cannot be used here.';
  if (d.type === 'bool' && !/^(0|1)$/.test(s)) return 'This is either on or off.';
  if (d.type === 'int') { const n = Number(s); if (!Number.isInteger(n) || n < d.min || n > d.max) return `Use a whole number from ${d.min} to ${d.max}.`; }
  if (d.type === 'size' && !/^\d{1,15}([kmgt]b)?$/i.test(s)) return 'Write a number of bytes, or a size like 16gb.';
  if (d.type === 'choice' && !d.options.includes(s)) return `Choose one of ${d.options.join(', ')}.`;
  if (d.type === 'url') {
    let u; try { u = new URL(s); } catch { return 'Type a whole address, starting with https://.'; }
    if (u.username || u.password) return 'An address may not hold a name or password.';
    if (u.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return 'The address must start with https://, because your token is sent there.';
  }
  return '';
}

export async function createConfig({ file, home, env = process.env }) {
  let saved = { variables: {}, app: {} };
  try { const s = JSON.parse(await readFile(file, 'utf8')); saved = { variables: s?.variables ?? {}, app: s?.app ?? {} }; } catch { /* first run */ }
  for (const k of Object.keys(saved.variables)) if (check(k, saved.variables[k])) delete saved.variables[k];
  let queue = Promise.resolve();
  const write = () => (queue = queue.catch(() => {}).then(async () => { await mkdir(dirname(file), { recursive: true }); await writeFile(`${file}.new`, JSON.stringify(saved, null, 2)); await rename(`${file}.new`, file); }));

  const raw = (name) => saved.variables[name] ?? env[name] ?? '';
  const expand = (p) => resolve(String(p).replace(/^~(?=$|[\\/])/, home).replace(/\$HF_HOME/g, () => hfHome()));
  const hfHome = () => expand(saved.variables.HF_HOME || env.HF_HOME || (env.XDG_CACHE_HOME ? join(env.XDG_CACHE_HOME, 'huggingface') : join(home, '.cache', 'huggingface')));
  const app = (k) => saved.app[k] ?? APP[k].default;
  const api = {
    home: hfHome,
    cache: () => expand(raw('HF_HUB_CACHE') || env.HUGGINGFACE_HUB_CACHE || join(hfHome(), 'hub')),
    offline: () => truthy(raw('HF_HUB_OFFLINE') || raw('TRANSFORMERS_OFFLINE')),
    symlinks: () => !truthy(raw('HF_HUB_DISABLE_SYMLINKS')),
    timeout: () => Math.max(10, Number(raw('HF_HUB_DOWNLOAD_TIMEOUT')) || 0) * 1000 + 20_000,
    parallel: () => app('parallel'), billTo: () => app('billTo'),
    hosts: () => ({
      ...HOSTS,
      ...(raw('HF_ENDPOINT') && !check('HF_ENDPOINT', raw('HF_ENDPOINT')) ? { hub: raw('HF_ENDPOINT') } : {}),
      ...(raw('HF_INFERENCE_ENDPOINT') && !check('HF_INFERENCE_ENDPOINT', raw('HF_INFERENCE_ENDPOINT')) ? { router: raw('HF_INFERENCE_ENDPOINT') } : {}),
      // Used by the app's own tests, which run against a stand-in on this computer.
      ...(env.HF_TEST_HOST && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.HF_TEST_HOST) ? { hub: env.HF_TEST_HOST, router: `${env.HF_TEST_HOST}/router`, endpoints: `${env.HF_TEST_HOST}/endpoints`, catalog: `${env.HF_TEST_HOST}/catalog`, viewer: `${env.HF_TEST_HOST}/viewer` } : {}),
    }),
    get: () => ({
      variables: VARIABLES.map((d) => ({ ...d, value: saved.variables[d.name] ?? '', fromEnv: env[d.name] ?? '', used: raw(d.name) || d.default || '' })),
      app: Object.fromEntries(Object.keys(APP).map((k) => [k, app(k)])), paths: { home: hfHome(), cache: api.cache() }, hosts: api.hosts(),
    }),
    async set(name, value) {
      if (name.startsWith('app.')) {
        const k = name.slice(4), d = APP[k];
        if (!d) return { ok: false, error: 'That setting is not known.' };
        if (d.min !== undefined && !(Number.isInteger(value) && value >= d.min && value <= d.max)) return { ok: false, error: `Use a whole number from ${d.min} to ${d.max}.` };
        if (typeof d.default === 'boolean' && typeof value !== 'boolean') return { ok: false, error: 'This is either on or off.' };
        if (typeof d.default === 'string' && (typeof value !== 'string' || value.length > d.max || /[^\w.-]/.test(value))) return { ok: false, error: 'Use the name of an organization, or leave it empty.' };
        saved.app[k] = value;
      } else {
        const error = check(name, value);
        if (error) return { ok: false, error };
        if (value === null || value === '') delete saved.variables[name]; else saved.variables[name] = String(value);
      }
      await write();
      return { ok: true };
    },
    async reset() { saved = { variables: {}, app: {} }; await write(); return { ok: true }; },
    /** Only what was changed here, for programs this app starts. */
    changed: () => ({ ...saved.variables }),
    /** The changed values as lines for a terminal or a file. */
    lines(kind) {
      const list = Object.entries(saved.variables);
      const sh = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
      const by = { bash: ([k, x]) => `export ${k}=${sh(x)}`, powershell: ([k, x]) => `$env:${k} = '${x.replace(/'/g, "''")}'`, cmd: ([k, x]) => `set "${k}=${x}"`, dotenv: ([k, x]) => `${k}=${JSON.stringify(x)}`, docker: ([k, x]) => `ENV ${k}=${JSON.stringify(x)}` }[kind];
      return by ? list.map(by).join('\n') : '';
    },
  };
  return api;
}
