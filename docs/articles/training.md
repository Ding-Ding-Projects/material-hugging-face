# Train and evaluate

**Train** writes a command for the TRL library and runs it as a job at Hugging Face, or gives it to you for a computer of your own.

1. Choose how the model learns. Learning from examples is the place to start.
2. Choose the model and the dataset. The app looks at the columns and says whether the dataset fits.
3. Name the new model. It is private unless you change that.
4. Choose the machine and when it has to stop at the latest. You pay for each minute it runs, and the app asks before it starts.

The job runs in the background. You can start the next one, chat, or close the app while it runs.

**Mix models** puts several finished models into one, in six ways. They must have the same shape.

**Make small** turns a model into GGUF files for llama.cpp, Ollama and LM Studio on a home computer. Q4_K_M is the usual size. The licence of the first model still applies.

Both show the whole script before anything runs.

**Evaluate** has three parts.

- **Leaderboards** shows the results gathered for official benchmarks.
- **Blind comparison** asks two models the same question and hides their names until you choose. Your ranking stays on this computer.
- **Run tests** starts the benchmarks of lighteval as a job.
