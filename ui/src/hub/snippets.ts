// Code that uses a repository, ready to copy: the same few lines the libraries' own pages give.
import type { RepoType } from './api';

const q = (s: string) => JSON.stringify(s);
const PIPE: Record<string, string> = {
  transformers: `from transformers import pipeline\n\npipe = pipeline(TASK, model=ID)`,
  diffusers: `import torch\nfrom diffusers import DiffusionPipeline\n\npipe = DiffusionPipeline.from_pretrained(ID, torch_dtype=torch.bfloat16)\npipe.to("cuda")\nimage = pipe("A bowl of noodles in soft morning light").images[0]\nimage.save("picture.png")`,
  'sentence-transformers': `from sentence_transformers import SentenceTransformer\n\nmodel = SentenceTransformer(ID)\nvectors = model.encode(["One sentence", "Another sentence"])\nprint(model.similarity(vectors, vectors))`,
  timm: `import timm\n\nmodel = timm.create_model("hf_hub:" + ID, pretrained=True)`,
  peft: `from peft import AutoPeftModelForCausalLM\n\nmodel = AutoPeftModelForCausalLM.from_pretrained(ID)`,
  gguf: `# In a terminal\nllama-server -hf ID_RAW`,
  mlx: `# In a terminal\npip install mlx-lm\nmlx_lm.generate --model ID_RAW --prompt "Hello"`,
  'transformers.js': `import { pipeline } from '@huggingface/transformers';\n\nconst pipe = await pipeline(TASK, ID);`,
  keras: `import keras_hub\n\nmodel = keras_hub.models.Task.from_preset("hf://" + ID)`,
};

export interface Snippet { title: string; name: string; text: string }
export function snippets(type: RepoType, id: string, info: any = {}): Snippet[] {
  const out: Snippet[] = [];
  const kind = type === 'model' ? '' : ` --repo-type ${type}`;
  if (type === 'model') {
    const lib = info.library_name ?? '';
    const chat = (info.tags ?? []).includes('conversational') || info.pipeline_tag === 'text-generation' || info.pipeline_tag === 'image-text-to-text';
    const code = PIPE[lib];
    if (code) out.push({ title: lib, name: lib === 'transformers.js' ? 'use.js' : lib === 'gguf' || lib === 'mlx' ? 'use.sh' : 'use.py', text: code.replace('TASK', q(info.pipeline_tag ?? 'text-generation')).replace('ID_RAW', id).replace(/\bID\b/g, q(id)) });
    if (lib === 'transformers' && chat) {
      out.push({ title: 'vLLM', name: 'use.sh', text: `pip install vllm\nvllm serve ${q(id)}` });
      out.push({ title: 'Inference Providers', name: 'use.py', text: `import os\nfrom openai import OpenAI\n\nclient = OpenAI(base_url="https://router.huggingface.co/v1", api_key=os.environ["HF_TOKEN"])\nreply = client.chat.completions.create(model=${q(id)}, messages=[{"role": "user", "content": "Hello"}])\nprint(reply.choices[0].message.content)` });
    }
    if (lib === 'gguf' || (info.tags ?? []).includes('gguf')) out.push({ title: 'Ollama', name: 'use.sh', text: `ollama run hf.co/${id}` });
  }
  if (type === 'dataset') {
    out.push({ title: 'datasets', name: 'use.py', text: `from datasets import load_dataset\n\ndata = load_dataset(${q(id)})\nprint(data)` });
    out.push({ title: 'pandas', name: 'use.py', text: `from huggingface_hub import list_repo_files\nimport pandas as pd\n\nfiles = [f for f in list_repo_files(${q(id)}, repo_type="dataset") if f.endswith(".parquet")]\nframe = pd.read_parquet("hf://datasets/${id}/" + files[0])` });
    out.push({ title: 'DuckDB', name: 'use.sql', text: `SELECT * FROM 'hf://datasets/${id}/**/*.parquet' LIMIT 10;` });
  }
  if (type === 'kernel') out.push({ title: 'kernels', name: 'use.py', text: `# pip install kernels\nfrom kernels import get_kernel\n\nkernel = get_kernel("${id}")\nprint(dir(kernel))` });
  if (type === 'space') {
    out.push({ title: 'gradio_client', name: 'use.py', text: `from gradio_client import Client\n\nclient = Client(${q(id)})\nclient.view_api()` });
    if (info.sdk === 'docker') out.push({ title: 'Docker', name: 'use.sh', text: `docker run -it -p 7860:7860 --platform=linux/amd64 registry.hf.space/${id.toLowerCase().replace(/[/._]/g, '-')}:latest` });
  }
  out.push({ title: 'hf', name: 'use.sh', text: `hf download ${id}${kind}` });
  out.push({ title: 'huggingface_hub', name: 'use.py', text: `from huggingface_hub import snapshot_download\n\nfolder = snapshot_download(${q(id)}${type === 'model' ? '' : `, repo_type="${type}"`})\nprint(folder)` });
  out.push({ title: 'git', name: 'use.sh', text: `git lfs install\ngit clone https://huggingface.co/${type === 'model' ? '' : `${type}s/`}${id}` });
  return out;
}
