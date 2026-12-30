# Questions and answers

## How do I start? {#start}
Look around without an account: search for a model on the Hub page and open it. To chat, press the suggested model in the chat window: it runs on this computer and needs no account. To use models at Hugging Face, upload or see private repositories, add your account on the Account page.
[Open the Account page](#/account)

## Where do I paste my token, and who can read it? {#token}
Press Add your account. A small separate window asks for the token. The operating system encrypts it, and the pages of the app never see it. If this computer cannot encrypt, the token is kept only until you close the app, and the app says so.
[Open the Account page](#/account)

## Does chatting cost money? {#cost}
Models at Hugging Face run at inference providers. Your account has some free use each month, and use after that can cost money. A model on this computer costs nothing. The app asks before an action that starts paid hardware.
[Look at jobs, endpoints and prices](#/compute)

## Can Claude or Codex on my computer use these models? {#connect}
Yes. Choose a model on the connect page and press the button. It gets the app and the model if they are missing, asks the model something, writes the other app's settings and opens it. Disconnect puts those settings back exactly. The other app only gets a key to this app, never your token, and it works while this app runs.
[Open the connect page](#/tools/connect)

## Can I chat with no internet? {#offline}
Yes, once a model is on this computer. Press the name above the chat, or "Get it and chat" beside a model: the app fetches the model with the program that runs it and starts it by itself from then on. Your own server, such as LM Studio, works too: choose it under "Runs at" in the chat settings. Turn on offline mode in Configuration when nothing should use the network.
[Open the chat](#/chat)

## Why is a button grey? {#grey-buttons}
The reason is written beside the button or shown when you hold the pointer over it. Most often there is no account yet, or the token may not do that. Tokens can be allowed to read only.
[Open the Account page](#/account)

## Where are my downloads? {#downloads}
In the same cache folder the other Hugging Face tools on this computer use, so nothing is downloaded twice. You can choose a normal folder instead when you start a download.
[Open Local](#/local)

## When do my Codex limits reset? {#codex-resets}
Codex itself shows your own times. Type them into the Codex reset meter and it counts them down, together with the last reset for everyone and a community estimate of the next one. The estimate is a guess, not OpenAI's word, and this app is not tied to OpenAI.
[Open the Codex reset meter](#/resets)

## Can Codex or OpenCode work in the app? {#coding}
Yes. Open Coding, choose a folder and a model, and write what should be done. You see every command and every changed line, say yes or no, and can take each change back. The agent is fetched by itself from its maker. It asks before each step unless you give it more trust.
[Open Coding](#/code)

## Can I use the app from my phone or another computer? {#web-control}
Yes. Open Web control under Local and press Host it. It puts up a page of your own in Docker, with a username and a password, and any browser at home can then chat with your models, watch downloads and answer coding agents. It is closed to everyone else until you open it to your home network, and never open to the internet.
[Open Web control](#/local/web)

## Can the app keep models from working my computer all day? {#ai-plan}
Yes. Open AI plan under Local and choose a limit for 5 hours and for a week. At the limit new work waits until the meter resets, and the app says when that is. It looks like a subscription, but nothing is sold: it is your own limit, and you can change it or switch it off.
[Open AI plan](#/local/plan)

## Do play credits cost anything? {#play-credits}
No. They are pretend money that you give to yourself. The amounts come from the prices Hugging Face publishes for its services, so you see what the same answers would have cost there. Nobody is charged, and your real credits are not touched.
[Open AI plan](#/local/plan)

## Can I keep a copy of a model somewhere else? {#backup}
Yes. Open Backups under Local and press Back up. The model is locked on this computer with a password you pick and then goes to a public repository of yours at Docker Hub. Others can see that something is there, when it was made and about how large it is, but not which model it is.
[Open Backups](#/local/backups)

## I forgot the password of a backup. What now? {#backup-password}
Then that backup is lost. Nobody can open it, the app included, because the password is kept nowhere. Make a new backup with a password you write down.
[Open Backups](#/local/backups)

## A download stopped halfway. Is it lost? {#resume}
No. Press Resume and it continues from the last piece it has. Large files are checked against the checksum Hugging Face publishes.
[Open Local](#/local)

## May I do something else while a download or an answer runs? {#meanwhile}
Yes. Downloads, answers, uploads and tests of models carry on while you use other pages. In a chat, a message you send during an answer waits in line and goes out next.
[Open the chat](#/chat)

## Who can see my chats? {#privacy}
Chats are kept on this computer. What you write goes to the provider that runs the model you chose, or nowhere when the model is on this computer.
[Open Configuration](#/config)

## Which file do I download, online, offline or portable? {#which-file}
The online installer is tiny and fetches the newest version with one click. Take the offline one when the computer has a slow connection or none. The portable one runs without being installed. All three hold the same app.
[Open Updates](#/updates)

## Is this made by Hugging Face? {#independent}
No. It is an independent client that uses the public interfaces of Hugging Face.
[Open Help](#/help)
