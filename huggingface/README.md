# Hugging Face upstream code

This folder holds copies of the official repositories from <https://github.com/huggingface> that this app builds on. Each one is a squashed git subtree, so a plain `git clone` brings everything and there is nothing extra to fetch.

The app's own code does not live here. App builds, linters, tests and installers should skip this folder.

## What is here and why

### Hub access

| Repository | Licence | Why it is here |
| --- | --- | --- |
| [huggingface.js](huggingface.js) | MIT | JavaScript clients for the Hub, Inference Providers and Inference Endpoints, plus the task, GGUF, chat-template and MCP packages. The app's main process can call these directly. |
| [huggingface_hub](huggingface_hub) | Apache-2.0 | The `hf` command line tool and Python client. The widest coverage of Hub features: repos, uploads, cache, Spaces, Jobs, Inference Endpoints, webhooks, collections, discussions. |
| [hub-docs](hub-docs) | Apache-2.0 | Hub documentation: every repo setting, model and dataset card field, Spaces config option and API. The reference for the settings screens and in-app help. |
| [xet-core](xet-core) | Apache-2.0 | The storage engine behind current Hub uploads and downloads. `huggingface_hub` depends on it. |
| [hf-mount](hf-mount) | Apache-2.0 | Mounts Hub repos and Buckets as local folders. |

### Chat and agents

| Repository | Licence | Why it is here |
| --- | --- | --- |
| [chat-ui](chat-ui) | Apache-2.0 | The HuggingChat web app. The model for the chat window: streaming, conversations, tools, attachments. |
| [responses.js](responses.js) | MIT | A small local server that offers the Responses API on top of Inference Providers. |
| [hf-mcp-server](hf-mcp-server) | MIT | The Hugging Face MCP server, which lets a chat model search and use the Hub as tools. |
| [smolagents](smolagents) | Apache-2.0 | The agent library, for agent runs with tools and code. |

### Running models locally

| Repository | Licence | Why it is here |
| --- | --- | --- |
| [transformers.js](transformers.js) | Apache-2.0 | Runs models inside the app itself with no Python install. |
| [tokenizers.js](tokenizers.js) | Apache-2.0 | Tokenizers in JavaScript. `transformers.js` depends on it. |
| [diffusers.js](diffusers.js) | Apache-2.0 | Image, video and music generation inside the app with no Python install. |
| [transformers](transformers) | Apache-2.0 | The main model library: local text, vision and audio models, the `Trainer`, and a local chat server. |
| [tokenizers](tokenizers) | Apache-2.0 | The fast tokenizers that `transformers` depends on. |
| [diffusers](diffusers) | Apache-2.0 | Image, video and audio generation pipelines, with every scheduler and pipeline option. |
| [accelerate](accelerate) | Apache-2.0 | Device placement, offloading and multi-GPU runs. Needed by `transformers` training, `diffusers`, `peft` and `trl`. |
| [sentence-transformers](sentence-transformers) | Apache-2.0 | Embeddings, similarity search and reranking. |
| [pytorch-image-models](pytorch-image-models) | Apache-2.0 | The `timm` image models that many Hub vision models load through. |
| [optimum](optimum) | Apache-2.0 | Model export and optimization base package. `optimum-onnx` depends on it. |
| [optimum-onnx](optimum-onnx) | Apache-2.0 | Exports models to ONNX, the format `transformers.js` runs. |

### Training and evaluation

| Repository | Licence | Why it is here |
| --- | --- | --- |
| [peft](peft) | Apache-2.0 | LoRA and the other adapter methods for fine-tuning and for loading adapters. |
| [trl](trl) | Apache-2.0 | SFT, DPO, GRPO and reward training, with a command line for each. |
| [evaluate](evaluate) | Apache-2.0 | Metrics for checking a trained model. |

### Datasets

| Repository | Licence | Why it is here |
| --- | --- | --- |
| [datasets](datasets) | Apache-2.0 | Loads, streams, edits and uploads datasets. |
| [dataset-viewer](dataset-viewer) | Apache-2.0 | The service behind the dataset table on the Hub: rows, search, filter, statistics and Parquet endpoints. |

Each folder keeps its upstream licence file unchanged. The exact upstream commit of each copy is in the git history (`git-subtree-split`), and this command prints it:

```sh
node huggingface/update.mjs list
```

## Getting upstream updates

You need Node.js 18 or newer, git, a full clone (not `--depth`) and no uncommitted changes. Run these from anywhere inside the repository.

See which copies are behind upstream:

```sh
node huggingface/update.mjs check
```

Update everything:

```sh
node huggingface/update.mjs update
```

Update only some:

```sh
node huggingface/update.mjs update transformers chat-ui
```

Each update is an ordinary merge commit. Review it, then push. The script never pushes and never runs anything from the copied repositories.

The script writes ordinary `git subtree --squash` commits, so `git subtree` itself also works on these folders.

### Files that are not copied

`huggingface_hub`, `datasets` and `dataset-viewer` have a few test files with access tokens for a Hugging Face test server written in them. GitHub refuses pushes that contain such tokens, so those files are left out. They are listed under `omit` in `subtrees.json`, and only the upstream projects' own tests use them. 

`transformers` (`src/transformers/testing_utils.py`) and `diffusers` (`tests/others/test_utils.py`) also contain one such test token. Hugging Face publishes it in both projects and it only works on their test server.

If GitHub refuses a push after a later update, look at the line it names first:

- A real token: add that file to `omit`, undo the update and run it again.
- The class name `Mistral3ForConditionalGeneration`: this is a false alarm, because GitHub can mistake that name for a Mistral API key. Whoever owns this repository can allow it through the link GitHub prints.

To add another repository, put an entry in `subtrees.json` and run `node huggingface/update.mjs update <name>`. Before adding one, check that it has a licence file, that no file name contains `: | ? * < > "` (Windows cannot check those out), and that it has no Git LFS files (their contents would be missing here and would break cloning).

## Left out on purpose

| Repository | Reason |
| --- | --- |
| lighteval | Some file names contain `:` and `\|`, which makes a Windows checkout of this whole repository fail. It also uses Git LFS. `evaluate` is here instead. |
| text-embeddings-inference | Uses Git LFS, which would break cloning. `sentence-transformers` covers embeddings. |
| hf-endpoints-documentation, chat-template-playground | No licence file, so they cannot be republished here. `huggingface_hub` covers managing Inference Endpoints. |
| text-generation-inference, inference-playground, aisheets | Archived upstream. |
| autotrain-advanced | Its README says it is no longer maintained and recommends TRL, which is here. |
| candle, hf-hub, swift-transformers and other Rust or Swift libraries | They repeat what the JavaScript and Python libraries here already do. |
| optimum-intel, optimum-nvidia, optimum-neuron and other hardware packages | Each needs specific hardware. The app can install one when a user has that hardware. |
| course, cookbook, notebooks, blog | Learning material, not code the app runs. |
| lerobot and the robotics repositories | They need robot hardware. |
| safetensors, gradio, llama.cpp | Useful, but they are not in the huggingface organization. |
