# Commands of hf

![The form for hf upload beside the searchable list of all 168 commands](../pictures/commands.webp)

**Commands** has a form for every command of **hf**, Hugging Face's own program: sandboxes, buckets, copying between places, skills for coding agents, extensions and the rest.

1. Find the command and fill in what it needs. Press an example to see how one is written.
2. Read the line it makes. You can copy it to a terminal.
3. Press **Run it here**. A command that only looks runs at once. For anything else your computer asks first, in a window of its own that shows the whole line.

The account in use in the app is passed on by itself. A token in what the program writes is hidden.

The first time, the app uses hf if you have it. If not, it fetches **uv** from the Python package index, checks it, and keeps it in its own folder. uv then brings hf along. Nothing is installed anywhere else.

Commands that wait for typing, such as a shell in a job, only work in a terminal.

**Publish** uses the same program to keep a folder up to date, and **Train** and **Evaluate** use uv to run on your own computer.
