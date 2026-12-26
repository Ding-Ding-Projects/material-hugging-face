// Puts Hugging Face's inference library into one file inside the app, so the packaged app needs no
// node_modules folder.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
await build({
  stdin: { contents: "export { InferenceClient } from '@huggingface/inference';", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
  outfile: fileURLToPath(new URL('../src/vendor/inference.mjs', import.meta.url)),
  bundle: true, platform: 'node', format: 'esm', target: 'node22', legalComments: 'inline', logLevel: 'warning',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
console.log('The inference library is ready.');
