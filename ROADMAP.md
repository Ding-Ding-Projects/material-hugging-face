# Roadmap

A tick means it is on `main` and passed its checks. Anything not proved for real says so.

## Hugging Face
- [x] Search and read models, datasets, Spaces, papers and collections, proved against the real site without an account
- [x] A form for each of the 170 documented actions, and for the ones the site lists about itself
- [x] Search that understands pasted addresses, misspelt names and plain words, tried with 17 searches on the real site
- [x] Downloads that stay in sight when paused or when the app was closed, and a choice of size and version; pressed through in the published app
- [x] Backups of downloaded models to a public Docker Hub repository, locked with a password first, and brought back with every file compared; tested against a stand-in and against the registry program itself
- [ ] The same with a real Docker Hub account
- [x] An AI plan: a limit of your own for models on this computer, with a 5-hour and a weekly meter for the processor and the graphics card, what a paid API would have charged at published prices, and play credits; tested on a made-up clock and pressed through with a made-up model
- [x] A Codex reset meter: the last reset for everyone, your own two reset times, a community estimate and updates in colour, tested against a made-up source
- [ ] The meter of the graphics card on a real card
- [x] Coding: Codex and OpenCode work in a folder as a chat, with every step and changed line, yes or no, yes credits, full yolo, and copies to take changes back; both real programs driven with a stand-in model on Linux
- [x] Every setting, command, tool server, helper, skill and account of both as forms, read from the makers' own lists
- [x] A live film of a coding session in the app, and the same played again
- [x] The film of Codex and OpenCode sessions started in a terminal of your own, only looked at, off until switched on
- [x] Both on Windows in GitHub Actions: with a stand-in model every step, full yolo and taking back; with a small real model a mended file, which OpenCode did each time and Codex did in one of two tries
- [ ] Both with a larger real model on a computer with a graphics card, and with an account of one's own
- [x] Web control: one press puts up a page in Docker that sees and steers this app from any browser; several computers join it; signing in, the home network, attacks from other websites and a real job of Codex and of OpenCode approved from the page are tried on Linux in GitHub Actions, in the engines of Chrome and Safari
- [ ] The same hosted from Windows with Docker Desktop, on a real iPhone, and on another computer over SSH
- [ ] The live movie of a coding session on that page
  - The page is built on the computer that hosts it, from files of the app, so no image is published anywhere. The app is its only installer: there is no separate wizard, script, ready-made system or cloud form, because each of those would put the page on a machine that nobody at home looks after, and it is made for the home network only
- [x] The llama.cpp build made for NVIDIA cards comes by itself where the card and its driver can use it, and the one before stays when it does not start
- [ ] Its speed on a real NVIDIA card
- [x] Accounts, downloads, uploads, the shared cache and the configuration, tested against a made-up Hub
- [ ] The same with a real account
- [x] Chat with streaming, versions, tools, a waiting line and side-by-side comparison, tested against a made-up Hub
- [x] Chat with a real model on this computer from a fresh start: with no account, one press fetches llama.cpp and a model that fits, starts it and gets an answer; pressed through in the published app on Windows
- [x] A list of what this computer runs reliably and what it can maybe be pushed to run, from its real memory, graphics card and disk and the real sizes of the files
- [x] That list knows models that sit partly on the graphics card and models made of experts, says how fast to expect them and when other programs hold the memory; checked against more than 300 models of the real site
- [x] Models another Hugging Face program put into the shared cache are used, and a small helper file beside a model is never taken for the model
- [ ] The same on a real graphics card
- [ ] Chat with a real provider
- [x] Inference forms, jobs, schedules, endpoints, buckets and webhooks, tested against a made-up Hub
- [x] A form for the facts of a card, a preview and a check by the Hub; several uploads in a line
- [x] Changing the rows of CSV, TSV and JSON Lines files of a dataset, tested against a made-up Hub
- [x] Questions in SQL about a dataset, worked out on this computer from the Parquet copies, tested with every way such files are packed
- [x] Training page for seven methods and evaluation page with leaderboards, a blind comparison and benchmarks; every training command was accepted by the real TRL 1.20 and the benchmark command by lighteval 0.13, no paid run was started
- [x] Pages for an organization: members, resource groups, rules, tokens, log, downloads by day and spending, tested against a made-up Hub
- [ ] The same in a real organization
- [x] A form for each command of hf, run on this computer with the real program; tried with commands that need no account
- [ ] The same with commands that need an account, sandboxes and folder watching among them
- [x] Tests with your own questions, a judge, margins and every answer to read; scores for texts, labels and numbers that match sacreBLEU, rouge_score, jiwer and scikit-learn
- [x] Results on official benchmarks, shown on a model's page and added with a form
- [x] What Hugging Face's scanners found in a file, and which parts of Python a pickle file brings in
- [x] Carbon footprint in the card editor, with a calculator
- [x] Code to put a Space on another page, and how many questions the account may still ask
- [x] Training with ORPO and CPO, eight kinds of adapters and several graphics cards, each tried on a tiny model with TRL 1.20
- [x] Kernel repositories, container repositories with their commands, and every other account action the Hub lists
- [x] Sessions of coding agents read step by step, and skills for coding agents
- [x] Training curves read from Trackio, tried with the real Trackio 0.47 on a computer
- [x] Mixing models and making GGUF files; each way and size was tried on tiny models with the real programs, not yet as a job
- [x] Agents and tool servers (MCP), tested with a small server on the computer and a made-up Hub
- [x] Claude and Codex desktop apps connected to models at Hugging Face or on the computer with one press, and put back exactly; both real apps installed, set up and opened on a real Windows machine by GitHub Actions, with a stand-in model
- [ ] That connection used by a person, with a real account
- [ ] A tool server of a real Space
- [x] The rest of the design boards

## App
- [x] Windows installer and portable app, Linux packages, built and started once on GitHub Actions
- [x] Installed, opened, updated by itself and removed on a real Windows machine by GitHub Actions
- [x] A web app builder; its sites ran in a real Docker
- [ ] A site of the builder in a real Space
- [ ] Used by a person on a Windows computer
- [x] An Android app for the web control page, in [android/](android/README.md): connects after comparing a code and tells about questions of coding agents without an outside service; pressed through on emulators with Android 10, 14 and 16 by GitHub Actions
- [ ] The Android app on a real phone
- [ ] The shared features marked partly or not yet in [docs/FEATURES.md](docs/FEATURES.md)
