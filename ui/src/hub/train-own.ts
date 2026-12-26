// A small training program of our own, for what the ready scripts of TRL do not offer from the
// command line: its experimental methods, and other kinds of adapters than LoRA. It takes the same
// options as those scripts. It is one line, because the form of a job writes one part on each line.
export const TRL = '1.20.0';
export const OWN_METHODS = ['orpo', 'cpo'];
export const ADAPTERS: [string, string, string][] = [
  ['lora', 'LoRA', 'Fits most work'], ['adalora', 'AdaLoRA', 'Gives more room to the parts that matter'], ['loha', 'LoHa', 'Smaller, for styles'], ['lokr', 'LoKr', 'Very small'], ['oft', 'OFT', 'Keeps more of what the model knew'],
  ['vera', 'VeRA', 'Hardly any numbers to learn'], ['ia3', 'IA3', 'Only turns parts up and down'], ['prompt', 'Prompt', 'Learns a hidden beginning'],
];
const LINES = [
  'import sys, importlib',
  'method, kind, size = sys.argv[1:4]',
  'del sys.argv[1:4]',
  'from datasets import load_dataset',
  'from transformers import AutoModelForCausalLM, AutoModelForSequenceClassification, AutoTokenizer',
  'import trl, peft',
  'from trl import ModelConfig, ScriptArguments, TrlParser, get_peft_config, get_quantization_config',
  'home = importlib.import_module("trl.experimental." + method) if method in ("orpo", "cpo") else trl',
  'name = {"reward": "Reward"}.get(method, method.upper())',
  'Config, Trainer = getattr(home, name + "Config"), getattr(home, name + "Trainer")',
  'script, training, model_args = TrlParser((ScriptArguments, Config, ModelConfig)).parse_args_and_config()',
  'data = load_dataset(script.dataset_name, name=script.dataset_config)',
  'train = data[script.dataset_train_split]',
  'tokenizer = AutoTokenizer.from_pretrained(model_args.model_name_or_path)',
  'tokenizer.pad_token = tokenizer.pad_token or tokenizer.eos_token',
  'loader, more = (AutoModelForSequenceClassification, {"num_labels": 1}) if method == "reward" else (AutoModelForCausalLM, {})',
  'bits = get_quantization_config(model_args)',
  'model = loader.from_pretrained(model_args.model_name_or_path, dtype=model_args.dtype, **more, **({"quantization_config": bits} if bits else {}))',
  'if method == "reward": model.config.pad_token_id = tokenizer.pad_token_id',
  'task, r = ("SEQ_CLS" if method == "reward" else "CAUSAL_LM"), int(size)',
  'steps = training.max_steps if training.max_steps > 0 else max(1, int(len(train) / training.per_device_train_batch_size / training.gradient_accumulation_steps * training.num_train_epochs))',
  'where = model_args.lora_target_modules or "all-linear"',
  'layers = ["q_proj", "v_proj"] if where == "all-linear" else where',
  'made = {"adalora": lambda: peft.AdaLoraConfig(task_type=task, init_r=r * 2, target_r=r, total_step=steps, target_modules=layers), "loha": lambda: peft.LoHaConfig(task_type=task, r=r, target_modules=layers), "lokr": lambda: peft.LoKrConfig(task_type=task, r=r, target_modules=layers), "oft": lambda: peft.OFTConfig(task_type=task, r=0, oft_block_size=r, target_modules=layers), "vera": lambda: peft.VeraConfig(task_type=task, r=r * 16, target_modules=layers), "ia3": lambda: peft.IA3Config(task_type=task), "prompt": lambda: peft.PromptTuningConfig(task_type=task, num_virtual_tokens=r)}',
  'adapter = None if kind == "none" else get_peft_config(model_args) if kind == "lora" else made[kind]()',
  'trainer = Trainer(model=model, args=training, train_dataset=train, processing_class=tokenizer, peft_config=adapter)',
  'trainer.train()',
  'trainer.save_model(training.output_dir)',
  'if training.push_to_hub: trainer.push_to_hub(dataset_name=script.dataset_name)',
];
export const OWN_PROGRAM = LINES.join('\n');
/** The program as one line that Python opens up again. */
export const ownLine = (): string => `exec(${JSON.stringify(OWN_PROGRAM)})`;
