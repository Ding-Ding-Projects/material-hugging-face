# Train a model

New to this? Press **Step by step**. It asks one thing at a time: what to learn, the starting model, your data, where to run and what it can cost at most. Every choice is in the full settings too.

![The step that asks where to run, with the price of the hardware and the most it can cost](../pictures/training-guide.webp)

![The start of a training run, with the kinds of training to choose from](../pictures/training.webp)

**Train** writes a command for the TRL library and runs it as a job at Hugging Face, or gives it to you for a computer of your own.

1. Choose how the model learns. Learning from examples is the place to start.
2. Choose the model and the dataset. The app looks at the columns and says whether the dataset fits.
3. Name the new model. It is private unless you change that.
4. Choose the machine and when it has to stop at the latest. You pay for each minute it runs, and the app asks before it starts.

Nine methods are there. Two of them, ORPO and CPO, are still being tried out by TRL. Besides LoRA there are seven other kinds of adapters, such as LoHa, LoKr, OFT and IA3. Under **More choices** you can use several graphics cards at once, and split a model that is too large for one over them.

The job runs in the background. You can start the next one, chat, or close the app while it runs.

**Mix models** puts several finished models into one, in six ways. They must have the same shape.

**Make small** turns a model into GGUF files for llama.cpp, Ollama and LM Studio on a home computer. Q4_K_M is the usual size. The licence of the first model still applies.

Both show the whole script before anything runs.

See [Find out how good a model is](evaluation.md) for tests, scores and training curves.
