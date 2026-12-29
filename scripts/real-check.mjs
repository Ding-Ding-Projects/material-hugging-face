// Run by the "Real use check" workflow: node scripts/real-check.mjs search|chat
const part = process.argv[2];
const get = async (path) => { const r = await fetch(`https://huggingface.co${path}`); if (!r.ok) return { bad: `${r.status} ${(await r.text()).slice(0, 200)}` }; return { data: await r.json(), link: !!r.headers.get('link') }; };
if (part === 'search') {
  const words = ['qwen', 'llama 3.1 8b', 'llama3', 'qwen3 8b gguf', 'deepseek r1', 'meta llama 3', 'Qwen/Qwen3-8B', 'https://huggingface.co/Qwen/Qwen3-8B', 'gpt oss', 'gemma 3 4b it', 'small chat model', 'whisper large', 'quen 3', 'stable diffusion xl', '8b llama', 'mistral 7b instruct', 'qwen3-8b gguf'];
  for (const w of words) {
    console.log(`\n== ${w}`);
    for (const [k, p] of [['trending', '&sort=trendingScore'], ['downloads', '&sort=downloads'], ['none', '']]) {
      const r = await get(`/api/models?search=${encodeURIComponent(w)}&limit=6${p}`);
      console.log(` ${k}: ${r.bad ?? (r.data.map((m) => `${m.id} (${m.downloads})`).join(' | ') || 'NOTHING')}`);
    }
    const q = await get(`/api/quicksearch?q=${encodeURIComponent(w)}&type=model&limit=6`);
    console.log(` quick: ${q.bad ?? (q.data.models ?? []).map((m) => m.id).join(' | ')} ${q.data ? Object.entries(q.data).filter(([x]) => /count/i.test(x)).join(' ') : ''}`);
  }
  const f = await get('/api/models?search=qwen3&limit=2&full=true&sort=trendingScore');
  console.log('\nfull', JSON.stringify(f.data?.[0] ?? f.bad).slice(0, 1800));
  const e = await get('/api/models?search=qwen3&limit=3&sort=downloads&expand[]=safetensors&expand[]=gguf&expand[]=pipeline_tag&expand[]=downloads&expand[]=likes&expand[]=lastModified&expand[]=gated&expand[]=tags&expand[]=library_name&expand[]=inferenceProviderMapping');
  console.log('\nexpand', JSON.stringify(e.data?.map((m) => ({ ...m, tags: undefined })) ?? e.bad).slice(0, 2500));
  const g = await get('/api/models?filter=gguf,base_model:quantized:Qwen/Qwen3-4B&sort=downloads&limit=5&expand[]=gguf&expand[]=downloads');
  console.log('\ngguf of', JSON.stringify(g.data ?? g.bad).slice(0, 2500));
  const t = await get('/api/models/Qwen/Qwen3-4B-GGUF?expand[]=gguf&expand[]=siblings');
  console.log('\none', JSON.stringify(t.data ?? t.bad).slice(0, 1800));
} else console.log('Nothing to try yet.');
