// The commands that the training and evaluation pages write, and the ranking of the blind comparison.
import { describe, expect, it } from 'vitest';
import { asLine, METHODS, PLAN, problems, trainArgs, trainCommand } from '../src/hub/train';
import { MIX, mixPlan, mixProblems, SHRINK, shrinkProblems, shrinkScript } from '../src/hub/shape-model';
import { evalArgs, ratings } from '../src/hub/evaluate';

const plan = (x = {}) => ({ ...PLAN(), name: 'my-chat', ...x });

describe('the training command', () => {
  it('names the script, the model, the data and a private result', () => {
    const c = trainCommand(plan());
    expect(c.slice(0, 3)).toEqual(['uv', 'run', 'https://raw.githubusercontent.com/huggingface/trl/refs/heads/main/trl/scripts/sft.py']);
    expect(c.join(' ')).toContain('--model_name_or_path Qwen/Qwen2.5-0.5B --dataset_name trl-lib/Capybara --num_train_epochs 1 --use_peft --lora_r 16 --lora_alpha 32 --output_dir my-chat --push_to_hub --hub_private_repo true');
  });
  it('writes only what belongs to the chosen method', () => {
    expect(trainArgs(plan({ method: 'grpo', rewards: ['accuracy_reward', 'think_format_reward'], tries: '4', length: '256', packing: true }))).toEqual(expect.arrayContaining(['--reward_funcs', 'accuracy_reward', 'think_format_reward', '--num_generations', '4', '--max_completion_length', '256']));
    expect(trainCommand(plan({ method: 'grpo' })).slice(2, 4)).toEqual(['--with', 'math-verify>=0.8.0']);
    expect(trainCommand(plan({ method: 'grpo', rewards: ['think_format_reward'] }))).not.toContain('--with');
    expect(trainArgs(plan({ method: 'grpo', packing: true }))).not.toContain('--packing');
    expect(trainArgs(plan())).not.toContain('--teacher_model_name_or_path');
    expect(trainArgs(plan({ method: 'distillation' }))).toContain('--teacher_model_name_or_path');
    expect(trainArgs(plan({ steps: '100' }))).not.toContain('--num_train_epochs');
  });
  it('brings the library for fewer bits only when it is needed', () => {
    expect(trainCommand(plan({ bits: '4' })).slice(0, 4)).toEqual(['uv', 'run', '--with', 'bitsandbytes']);
    expect(trainCommand(plan({ bits: '4' }))).toContain('--load_in_4bit');
  });
  it('quotes what a terminal would read as something else', () => {
    expect(asLine(plan({ more: "--run_name\nit's; rm x" }))).toContain(`--run_name 'it'\\''s; rm x'`);
  });
  it('says what is missing', () => {
    expect(problems(plan())).toEqual([]);
    expect(problems(plan({ name: 'a b', model: 'x', hours: '0' }))).toHaveLength(3);
    expect(METHODS.every((m) => /^[\w.-]+\/[\w.-]+$/.test(m.data))).toBe(true);
  });
});

describe('mixing and shrinking', () => {
  const mix = (x = {}) => ({ ...MIX(), name: 'm', parts: [{ model: 'a/a', weight: '1' }, { model: 'b/b', weight: '0.5' }], ...x });
  it('writes a plan for each way with only what it takes', () => {
    expect(mixPlan(mix())).toBe('merge_method: linear\nmodels:\n  - model: a/a\n    parameters:\n      weight: 1\n  - model: b/b\n    parameters:\n      weight: 0.5\ndtype: bfloat16\n');
    expect(mixPlan(mix({ method: 'slerp', t: '0.3' }))).toContain('base_model: a/a\nmodels:\n  - model: a/a\n  - model: b/b\nparameters:\n  t: 0.3');
    expect(mixPlan(mix({ method: 'ties', base: 'c/c' }))).toContain('density: 0.5');
  });
  it('lets no name break out of the script', () => {
    expect(mixProblems(mix())).toEqual([]);
    expect(mixProblems(mix({ name: 'x; rm -rf /' }))).toHaveLength(1);
    expect(mixProblems(mix({ parts: [{ model: 'a/a\nEND', weight: '1' }, { model: 'b/b', weight: '1' }] }))).toHaveLength(1);
    expect(mixProblems(mix({ parts: [{ model: 'a/a+c/adapter', weight: '1' }, { model: 'b/b', weight: '1' }] }))).toEqual([]);
    expect(mixProblems(mix({ method: 'model_stock' }))).toHaveLength(2);
    expect(shrinkProblems({ ...SHRINK(), model: '$(x)/y' })).toHaveLength(1);
  });
  it('names the small files after the model and says where they come from', () => {
    const s = shrinkScript({ ...SHRINK(), model: 'a/Chat-1B', sizes: ['Q4_K_M', 'Q8_0'] });
    expect(s).toContain('for size in Q4_K_M Q8_0; do');
    expect(s).toContain('base_model: a/Chat-1B\nbase_model_relation: quantized');
    expect(s).toMatch(/hf upload [\w-]+\/Chat-1B-GGUF \/tmp\/out \. --private$/);
  });
});

describe('measuring', () => {
  it('writes the lighteval command', () => {
    expect(evalArgs({ model: 'tiny/chat-7b', tasks: ['gsm8k|0'], more: 'ifeval|0\n', samples: '10', dtype: 'bfloat16', flavor: 'a10g-small', hours: '1', share: false }))
      .toEqual(['uvx', '--from', 'lighteval[extended_tasks]==0.13.0', '--with', 'huggingface_hub<2', 'lighteval', 'accelerate', 'model_name=tiny/chat-7b,dtype=bfloat16', 'gsm8k|0,ifeval|0', '--output-dir', 'results', '--max-samples', '10']);
  });
  it('ranks from every vote and leaves out the ones without a winner', () => {
    const v = (a: string, b: string, won: any) => ({ a, b, won, at: 1 });
    expect(ratings([v('x', 'y', 'a'), v('x', 'y', 'none')])).toEqual([{ model: 'x', score: 1016, games: 1, wins: 1 }, { model: 'y', score: 984, games: 1, wins: 0 }]);
    expect(ratings([v('x', 'y', 'tie')]).map((r) => r.score)).toEqual([1000, 1000]);
  });
  it('uses the launcher of TRL for several graphics cards', () => {
    const c = trainCommand(plan({ cards: '4', split_model: true })); expect(c.slice(0, 5).join(' ')).toMatch(/^uv tool run --from trl\[peft\]==/); expect(c.join(' ')).toContain('trl sft --nproc_per_node 4 --fsdp full_shard --model_name_or_path');
  });
  it('uses its own program for other adapters and methods, on one line', () => {
    const c = trainCommand(plan({ kind: 'lokr', r: '8' })), at = c.indexOf('-c'); expect(c[at + 1]).not.toContain('\n'); expect(c.slice(at + 2, at + 5)).toEqual(['sft', 'lokr', '8']); expect(c).not.toContain('--use_peft');
    expect(trainCommand(plan({ method: 'orpo', peft: false })).slice(-30).join(' ')).toContain('orpo none 16');
    expect(asLine(plan({ method: 'cpo' }))).toContain('cpo lora 16 \\\n  --model_name_or_path');
    expect(problems(plan({ name: 'x', kind: 'oft', method: 'grpo' })).join()).toMatch(/LoRA only/); expect(problems(plan({ name: 'x', kind: 'oft', cards: '2' })).join()).toMatch(/Several graphics cards/);
  });
});
