// Deploying a model on a machine of one's own: what is asked for, and the same thing as a command.
import { describe, expect, it } from 'vitest';
import { asCommand, fresh, machines, nameFor, request } from '../src/hub/deploy';

const m = { accelerator: 'gpu', instanceType: 'nvidia-l4', instanceSize: 'x1', pricePerHour: 0.8 };
describe('deploying a model', () => {
  it('makes a name the service takes', () => { expect(nameFor('Qwen/Qwen3-VL_8B.Instruct-GGUF-with-a-very-long-tail')).toBe('qwen3-vl-8b-instruct-gguf-wi'); expect(nameFor('a/--')).toBe(''); });
  it('leaves the engine to Hugging Face unless one is chosen, and never asks for a kind that is gone', () => {
    const r = request({ ...fresh('tiny/chat-7b') }, m, 'me');
    expect(r).toMatchObject({ namespace: 'me', name: 'chat-7b', type: 'authenticated', 'model.framework': 'pytorch', 'model.image': '{"huggingface":{}}', 'compute.scaling.minReplica': '0', 'compute.scaling.maxReplica': '1', 'compute.scaling.scaleToZeroTimeout': '15' });
    expect(Object.keys(r).some((k) => /provider|measure|privateService|secrets/.test(k))).toBe(false);
  });
  it('writes an engine, its arguments and its limits', () => {
    const p = { ...fresh('tiny/chat-7b'), engine: 'vllm', url: 'vllm/vllm-openai:v1', port: '8000', health: '/health', tensor: 2, args: '--max-model-len 32768 --name "two words"', region: 'eu', measure: 'pendingRequests', threshold: '1.5', secrets: 'KEY=hush', vars: 'A=b c' }, r = request(p, m, 'me');
    expect(JSON.parse(r['model.image'] as string)).toEqual({ vLLM: { url: 'vllm/vllm-openai:v1', port: 8000, healthRoute: '/health', tensorParallelSize: 2 } });
    expect(r).toMatchObject({ 'model.framework': 'custom', 'model.args': '--max-model-len\n32768\n--name\ntwo words', 'compute.geoRegion': 'eu', 'compute.scaling.measure.pendingRequests': '1.5', 'model.secrets': 'KEY=hush' });
    const c = asCommand(p, m, 'me');
    expect(c).toContain('--engine vllm'); expect(c).toContain('--tensor-parallel-size 2'); expect(c).toContain("--env 'A=b c'"); expect(c).toContain('--secrets KEY'); expect(c).not.toContain('hush');
  });
  it('finds each machine once in either shape of the answer', () => {
    expect(machines({ computes: [m, m] })).toHaveLength(1);
    expect(machines({ vendors: [{ regions: [{ computes: [{ instanceType: 'nvidia-a10g', instanceSize: 'x1', pricePerHour: 1 }, { instanceType: 'intel-icl', instanceSize: 'x2', pricePerHour: 0.06 }] }] }] }).map((x) => x.accelerator)).toEqual(['gpu', 'cpu']);
  });
});
