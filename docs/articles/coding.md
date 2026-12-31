# Let Codex or OpenCode work in a folder

![A coding session: the wish, the changed lines, a test that went well, and beside it the plan and the changes](../pictures/coding.webp)

**Coding** has a place in the bar on the left. Codex is made by OpenAI and OpenCode by Anomaly; both are open source. This app is not made or endorsed by either.

## Start a session

Choose who works, a folder, a model, and how much it may do alone. Then write what should be done and press **Start**. What is missing is fetched by itself: the agent from its maker's place on npm, checked by its signature and its sum, the model, and the program that runs it. A Codex or OpenCode that is on this computer already is left alone, and can be used instead.

Small models on this computer often do better with OpenCode, which has tools of its own to edit files; Codex lets them edit only through commands. When a turn changed no file, the chat says so, whatever the model claims.

A model on this computer counts in your AI plan. A model at Hugging Face needs your account and uses its credits. The key of your account stays in the app: the agent gets a key of its own that ends with the session. You can also use the agent's own account.

## What it may do alone

| Choice | What happens |
| --- | --- |
| Only looks | It reads and answers |
| Asks first | It asks before each change and each command. This is the start setting |
| Edits alone | Files in the folder change without asking, commands ask |
| Works alone in the folder | Codex is held in by its sandbox and asks for more. OpenCode has no sandbox |
| Full yolo | It never asks, on this whole computer |

When it asks, you see the command or the changed lines first. You can say yes once, yes for the session, no, or no with words.

**Yes credits** answer the next asks for you: choose 5, 10, 25 or a number of your own. One ask uses one credit, the number left is always in view, and one press takes them back. They end when the session stops. What goes beyond the rights of the session still asks, unless you switch that on for the credits too.

**Full yolo** starts only after a screen that says what can happen. Then a red sign stays in sight, and **Stop everything** ends the agent and all it started.

The other parts of this page are in [Set up Codex and OpenCode without a terminal](coding-settings.md).

**Watch** shows the session [as a film](coding-film.md), live or played again.

## Taking changes back

Before every turn the app keeps a copy of the folder, without parts such as `node_modules`. Under **Changes** you can take back one file, one turn, or everything, and take that back again. Nothing outside the folder can be taken back.

## While it works

Go anywhere in the app or start more sessions. A bar at the foot shows what runs, and you are told when a session asks or is done. After the app was closed, a session goes on where it was.
