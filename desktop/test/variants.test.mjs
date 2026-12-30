import test from 'node:test';
import assert from 'node:assert/strict';
import { pick, quantOf, siblings, variants } from '../src/hf/variants.mjs';

test('the packing is read from the names people really publish', () => {
  for (const [name, q] of [['Qwen3-8B-Q4_K_M.gguf', 'Q4_K_M'], ['Meta-Llama-3.1-8B-Instruct-IQ3_XS.gguf', 'IQ3_XS'], ['gemma-3-4b-it-q4_0.gguf', 'Q4_0'], ['BF16/big-BF16-00001-of-00002.gguf', 'BF16'], ['Qwen3-UD-Q4_K_XL.gguf', 'UD-Q4_K_XL'], ['model.Q8_0.gguf', 'Q8_0'], ['thing-f16.gguf', 'F16'], ['plain.gguf', '']]) assert.equal(quantOf(name), q, name);
});
const G = 1e9;
test('a repository of GGUF files is a choice of versions, with parts kept together', () => {
  const l = variants([{ path: 'README.md', size: 9 }, { path: 'm-Q4_K_M.gguf', size: 5 * G }, { path: 'm-Q8_0-00001-of-00002.gguf', size: 5 * G }, { path: 'm-Q8_0-00002-of-00002.gguf', size: 4 * G }, { path: 'm-Q2_K.gguf', size: 3 * G }, { path: 'mmproj-m-f16.gguf', size: G }]);
  assert.deepEqual(l.map((v) => [v.quant, v.size / G, v.files.length]), [['Q2_K', 3, 1], ['Q4_K_M', 5, 1], ['Q8_0', 9, 2]]);
  assert.equal(l[0].near[0].path, 'mmproj-m-f16.gguf');
  assert.equal(pick(l).quant, 'Q4_K_M'); assert.equal(pick(l, 4 * G).quant, 'Q2_K'); assert.equal(pick(l, G).quant, 'Q2_K');
});
test('a small helper beside the model is never taken for the model itself', () => {
  const big = [{ path: 'Q8/q-35B-A3B-Q8_0-00001-of-00002.gguf', size: 38 * G }, { path: 'Q8/q-35B-A3B-Q8_0-00002-of-00002.gguf', size: 22 * G }, { path: 'q-35B-A3B-UD-Q4_K_M.gguf', size: 35 * G }, { path: 'q-35B-A3B-UD-IQ2_M.gguf', size: 26 * G }];
  const small = [{ path: 'MTP/mtp-q-35B-A3B-Q8_0.gguf', size: 2 * G }, { path: 'MTP/dflash-q-35B-A3B-Q4_K_M.gguf', size: 0.24 * G }, { path: 'dspark-q-Q8_0.gguf', size: 0.5 * G }, { path: 'q-35B-A3B-assistant-Q8_0.gguf', size: 0.46 * G }];
  const l = variants([...small, ...big]); assert.deepEqual(l.filter((v) => v.helper).map((v) => v.first).sort(), small.map((f) => f.path).sort()); assert.ok(l.slice(0, 3).every((v) => !v.helper), 'the versions come first');
  assert.equal(pick(l).quant, 'UD-Q4_K_M'); assert.equal(pick(l, 9 * G).quant, 'UD-IQ2_M', 'the smallest version, not a helper');
  // A model that is called that way itself, and two sizes of one in the same place, stay models.
  assert.ok(variants([{ path: 'draft-writer-7B-Q4_K_M.gguf', size: 4 * G }]).every((v) => !v.helper)); assert.ok(variants([{ path: 'm-1B-Q4_K_M.gguf', size: 0.7 * G }, { path: 'm-7B-Q4_K_M.gguf', size: 4.2 * G }]).every((v) => !v.helper));
});
test('a small model is kept near to how it was made, and half a file is never offered', () => {
  assert.equal(pick(variants([{ path: 'a-Q4_K_M.gguf', size: 0.4 * G }, { path: 'a-Q8_0.gguf', size: 0.6 * G }])).quant, 'Q8_0');
  assert.equal(pick(variants([{ path: 'a-Q4_K_M-00001-of-00002.gguf', size: G }])), undefined);
});
test('the same weights in two forms are two versions, each with the small files it needs', () => {
  const l = variants([{ path: 'config.json', size: 1 }, { path: 'tokenizer.json', size: 9 }, { path: 'model-00001-of-00001.safetensors', size: 100 }, { path: 'model.safetensors.index.json', size: 1 }, { path: 'pytorch_model.bin', size: 120 }, { path: 'original/consolidated.00.pth', size: 130 }, { path: 'original/params.json', size: 1 }, { path: 'onnx/model.onnx', size: 90 }]);
  assert.deepEqual(l.map((v) => v.id).sort(), ['onnx/onnx', 'original/pytorch', 'pytorch', 'safetensors']);
  const s = l.find((v) => v.id === 'safetensors');
  assert.ok(s.files.includes('config.json') && s.files.includes('tokenizer.json') && !s.files.includes('pytorch_model.bin'));
  assert.ok(l.find((v) => v.id === 'original/pytorch').files.includes('original/params.json'));
});
test('sizes of one family are found, and other models are not mixed in', () => {
  assert.deepEqual(siblings('Qwen/Qwen3-8B', ['Qwen/Qwen3-0.6B', 'Qwen/Qwen3-14B', 'Qwen/Qwen3-8B-GGUF', 'Qwen/Qwen3-VL-8B', 'other/Qwen3-4B', 'Qwen/Qwen3-8B']).map((x) => x.size), ['0.6B', '8B', '14B']);
  assert.deepEqual(siblings('openai/whisper-large-v3', ['openai/whisper-small']), []);
});
