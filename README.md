<div align="center">

<img src="ui/public/icon.svg" width="96" alt="">

# Material Hugging Face

**A Material Design 3 desktop app for [Hugging Face](https://huggingface.co): models, datasets, Spaces, a real chat window, downloads, jobs and every setting in one place.**

**[Website](https://ding-ding-projects.github.io/material-hugging-face/)** · [Tools in your browser](https://ding-ding-projects.github.io/material-hugging-face/workshop/) · [The guide as a PDF](https://ding-ding-projects.github.io/material-hugging-face/material-hugging-face-guide.pdf)

[![CI](https://github.com/Ding-Ding-Projects/material-hugging-face/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Ding-Ding-Projects/material-hugging-face/actions/workflows/ci.yml)
[![Desktop release](https://github.com/Ding-Ding-Projects/material-hugging-face/actions/workflows/desktop-release.yml/badge.svg?branch=main)](https://github.com/Ding-Ding-Projects/material-hugging-face/actions/workflows/desktop-release.yml)

</div>

> [!NOTE]
> This project is new. It is an independent client and is not made by Hugging Face.

## Get it

One command asks a few questions with the arrow keys, fetches the newest version, checks it, installs it and starts it.

Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/Ding-Ding-Projects/material-hugging-face/main/setup.ps1 | iex
```

Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/Ding-Ding-Projects/material-hugging-face/main/setup.sh | bash
```

Running it again keeps your answers. Without questions, add `-Yes` on Windows or `-s -- --yes` after `bash` on Linux, with options such as the language and the folder.

Or take the newest release from the [Releases page](https://github.com/Ding-Ding-Projects/material-hugging-face/releases) yourself:

- **Online installer for Windows** (about 0.1 MB): the file whose name ends in `Online-Installer.exe`. One click: it fetches the newest version, checks it and installs it. It needs the internet.
- **Offline installer for Windows** (about 175 MB): the file whose name ends in `Setup.exe`. It works without the internet.
- **Portable for Windows** (about 125 MB): the file whose name ends in `portable.exe`. It installs nothing.
- **Linux:** a `.deb`, an `.AppImage` or a portable `.tar.gz`.

Nothing is signed, so Windows may show an unknown publisher.

### Hand over downloads from the browser

`Material-Hugging-Face-browser-extension.zip` in each release works in Chrome, Edge and other browsers made from Chromium. Unpack it, open the browser's extensions page, turn on developer mode and load the folder. Then right-click a repository or a file on huggingface.co and choose **Download with Material Hugging Face**. The installed app shows the name, the size and the folder, and starts only when you say so.

## What it looks like

Google's Material 3 in the colour you choose: solid, calm tones, with a little glass only on what floats, such as menus and dialogs. Sending a message, finishing a download and deleting something each have their own moment, and all of it stops when your system asks for less motion. A plain look with the controls of your system is one setting away.

<img src="docs/pictures/tour.webp" alt="A recording: the models list, a model, the rows of a dataset, a chat answered word by word, and jobs" width="100%">

Pictures of the real app against the made-up Hub of its tests, so the models, answers and names in them are not real. `scripts/take-pictures.mjs` takes them again.

<details><summary><strong>Chat and Hub</strong></summary>

<img src="docs/pictures/chat.webp" alt="The chat window: two messages from a person in bubbles, answers with a list and code, and the model settings beside them" width="49%">
<img src="docs/pictures/models.webp" alt="The Hub page with models in cards, filters on the left and sorting above" width="49%">
<img src="docs/pictures/model.webp" alt="A model page with its card, facts, code to copy and where it runs" width="49%">
<img src="docs/pictures/files.webp" alt="The files of a model with sizes, scan results and download buttons" width="49%">
<img src="docs/pictures/rows.webp" alt="The rows of a dataset in a table with search and a filter" width="49%">
<img src="docs/pictures/home.webp" alt="The home page with search, recent places, chats and popular models" width="49%">

</details>

<details><summary><strong>Work and settings</strong></summary>

<img src="docs/pictures/jobs.webp" alt="The compute page: ready-made jobs and an empty list of jobs" width="49%">
<img src="docs/pictures/training.webp" alt="The training page with nine ways to teach a model" width="49%">
<img src="docs/pictures/actions.webp" alt="A form for one of the documented actions, here a new repository" width="49%">
<img src="docs/pictures/configuration.webp" alt="Each setting of the Hugging Face tools as a control, with drop targets for folders" width="49%">
<img src="docs/pictures/formatted-text.webp" alt="A comment being written with its formatting: buttons for headings, lists, links and tables above the text" width="49%">
<img src="docs/pictures/web-builder.webp" alt="The web app builder: elements to drag, the page itself and the settings of the chosen heading" width="49%">
<img src="docs/pictures/settings.webp" alt="The appearance settings: look, theme, colours, density, text size and motion" width="49%">
<img src="docs/pictures/converter.webp" alt="The file converter and the kinds of file that work on this computer" width="49%">

</details>

<details><summary><strong>Dark, narrow, Cantonese and plain</strong></summary>

<img src="docs/pictures/home-dark.webp" alt="The home page in the dark theme" width="49%">
<img src="docs/pictures/models-dark.webp" alt="The models page in the dark theme" width="49%">
<img src="docs/pictures/cantonese.webp" alt="The home page in Hong Kong Cantonese" width="49%">
<img src="docs/pictures/plain.webp" alt="The plain look, which uses the ordinary controls of the system and less memory" width="49%">
<img src="docs/pictures/narrow.webp" alt="The models page in a narrow window, with the navigation at the bottom" width="49%">

</details>

## What it does

- **Chat:** bubbles, versions of every message, several chats answering at once, a waiting line for the next message, pictures, tools the model may use, and up to six models side by side. One press fetches a model that fits this computer, with the program that runs it, and it answers with no account. Models can also run at Hugging Face or at your own address.
- **Hub:** search models, datasets, Spaces, papers and collections. Read cards, files, history and discussions. Look through dataset rows with charts.
- **Inference:** a form for each task, from pictures and speech to translation.
- **Local:** downloads that pause, resume and check themselves and stay in sight, a choice of size and version, a list of what this computer runs reliably and what it can maybe be pushed to run, the shared cache, and model servers on this computer.
- **Compute:** jobs, schedules, endpoints, buckets and webhooks, with prices shown first.
- **Publish:** new repositories, uploads, pull requests and collections.
- **Train and evaluate:** training by nine methods, mixing and shrinking models, live training curves, tests with your own questions, benchmarks and scores.
- **Organizations:** members, resource groups, rules, tokens, the log, downloads by day, and spending.
- **Every action:** a form for each of the 170 documented actions, and for newer ones read from Hugging Face's own live description.
- **Commands:** a form for each of the 168 commands of hf, Hugging Face's own program, run here or copied. A folder can be kept up to date with it.
- **Configuration:** each setting the Hugging Face tools read, as a control.
- **Your way:** tabs you can dock, a command palette, English and Hong Kong Cantonese, an appearance editor, sounds, focus aids, and a plain look that saves memory.

Your tokens are encrypted by the operating system and never reach the pages of the app.

## What has been tested

Automatic tests run against a made-up Hub in this repository. A separate check reads public pages of the real one. Actions that need an account, cost money or change something have only run against the made-up Hub so far.

## Build it yourself

```sh
npm ci
npm start
```

On Windows, `build.bat --run` also fetches the right Node first, checks it, and needs no administrator rights. `build-installer.bat --no-publish` makes the installer and the portable app.

## Folders

| Folder | What is in it |
| --- | --- |
| `ui/` | The pages (TypeScript, Lit, Material Web components) |
| `desktop/` | The desktop app. Requests, tokens, downloads and the cache live in `desktop/src/hf/` |
| `design/` | The design boards, colours and icons |
| `docs/` | Help articles, which the app also carries |
| `huggingface/` | Copies of upstream repositories, for reference. The app does not need them to build |

## Questions and answers

<!-- faq:start -->
<details><summary>How do I start?</summary>

Look around without an account: search for a model on the Hub page and open it. To chat, press the suggested model in the chat window: it runs on this computer and needs no account. To use models at Hugging Face, upload or see private repositories, add your account on the Account page.

</details>

<details><summary>Where do I paste my token, and who can read it?</summary>

Press Add your account. A small separate window asks for the token. The operating system encrypts it, and the pages of the app never see it. If this computer cannot encrypt, the token is kept only until you close the app, and the app says so.

</details>

<details><summary>Does chatting cost money?</summary>

Models at Hugging Face run at inference providers. Your account has some free use each month, and use after that can cost money. A model on this computer costs nothing. The app asks before an action that starts paid hardware.

</details>

<details><summary>Can Claude or Codex on my computer use these models?</summary>

Yes. Choose a model on the connect page and press the button. It gets the app and the model if they are missing, asks the model something, writes the other app's settings and opens it. Disconnect puts those settings back exactly. The other app only gets a key to this app, never your token, and it works while this app runs.

</details>

<details><summary>Can I chat with no internet?</summary>

Yes, once a model is on this computer. Press the name above the chat, or "Get it and chat" beside a model: the app fetches the model with the program that runs it and starts it by itself from then on. Your own server, such as LM Studio, works too: choose it under "Runs at" in the chat settings. Turn on offline mode in Configuration when nothing should use the network.

</details>

<details><summary>Why is a button grey?</summary>

The reason is written beside the button or shown when you hold the pointer over it. Most often there is no account yet, or the token may not do that. Tokens can be allowed to read only.

</details>

<details><summary>Where are my downloads?</summary>

In the same cache folder the other Hugging Face tools on this computer use, so nothing is downloaded twice. You can choose a normal folder instead when you start a download.

</details>

<details><summary>When do my Codex limits reset?</summary>

Codex itself shows your own times. Type them into the Codex reset meter and it counts them down, together with the last reset for everyone and a community estimate of the next one. The estimate is a guess, not OpenAI's word, and this app is not tied to OpenAI.

</details>

<details><summary>Can Codex or OpenCode work in the app?</summary>

Yes. Open Coding, choose a folder and a model, and write what should be done. You see every command and every changed line, say yes or no, and can take each change back. The agent is fetched by itself from its maker. It asks before each step unless you give it more trust.

</details>

<details><summary>Can I use the app from my phone or another computer?</summary>

Yes. Open Web control under Local and press Host it. It puts up a page of your own in Docker, with a username and a password, and any browser at home can then chat with your models, watch downloads and answer coding agents. It is closed to everyone else until you open it to your home network, and never open to the internet.

</details>

<details><summary>Can the app keep models from working my computer all day?</summary>

Yes. Open AI plan under Local and choose a limit for 5 hours and for a week. At the limit new work waits until the meter resets, and the app says when that is. It looks like a subscription, but nothing is sold: it is your own limit, and you can change it or switch it off.

</details>

<details><summary>Do play credits cost anything?</summary>

No. They are pretend money that you give to yourself. The amounts come from the prices Hugging Face publishes for its services, so you see what the same answers would have cost there. Nobody is charged, and your real credits are not touched.

</details>

<details><summary>Can I keep a copy of a model somewhere else?</summary>

Yes. Open Backups under Local and press Back up. The model is locked on this computer with a password you pick and then goes to a public repository of yours at Docker Hub. Others can see that something is there, when it was made and about how large it is, but not which model it is.

</details>

<details><summary>I forgot the password of a backup. What now?</summary>

Then that backup is lost. Nobody can open it, the app included, because the password is kept nowhere. Make a new backup with a password you write down.

</details>

<details><summary>A download stopped halfway. Is it lost?</summary>

No. Press Resume and it continues from the last piece it has. Large files are checked against the checksum Hugging Face publishes.

</details>

<details><summary>May I do something else while a download or an answer runs?</summary>

Yes. Downloads, answers, uploads and tests of models carry on while you use other pages. In a chat, a message you send during an answer waits in line and goes out next.

</details>

<details><summary>Who can see my chats?</summary>

Chats are kept on this computer. What you write goes to the provider that runs the model you chose, or nowhere when the model is on this computer.

</details>

<details><summary>Which file do I download, online, offline or portable?</summary>

The online installer is tiny and fetches the newest version with one click. Take the offline one when the computer has a slow connection or none. The portable one runs without being installed. All three hold the same app.

</details>

<details><summary>Is this made by Hugging Face?</summary>

No. It is an independent client that uses the public interfaces of Hugging Face.

</details>
<!-- faq:end -->

## Licence

[MIT with additional terms](LICENSE). The copies in `huggingface/` keep their own licences.
