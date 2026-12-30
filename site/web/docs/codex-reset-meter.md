---
title: Codex reset meter
title_yue: Codex 重置計
---
Codex, the coding helper of OpenAI, gives each person a limit that fills up again after a while. Now and then OpenAI gives everyone's limit back early. The [Codex reset meter](#/reset) shows both.

**What it shows**

- How long ago everyone was last reset, counted live, with the exact time.
- The chance of another one within 24 and within 48 hours. It is an estimate by a community site with a word for how sure it is. It is not a promise and not OpenAI's word.
- Your own 5 hours and your own week, from the times you type.
- The newest updates, each kind with its own colour, shape and name. You can search them, filter them by kind and export them.

**Your own times**

- The page cannot see your account. Type `/status` in Codex, or open Usage in its settings, and copy the time from there.
- Write it like `3 h 20 min`, `tomorrow 9:00`, `fri 2:30 pm` or `31 Dec 14:30`, or pick it. The line below repeats what was understood.
- **My 5 hours start now** starts that clock without typing.
- The times stay in this browser and are sent nowhere. **Forget my times** removes them.
- When everyone is reset after you typed a time, the meter asks you to check it. It never moves your time by itself.

**Where the numbers come from**

- [codex-reset.com](https://codex-reset.com/), a free community site with no tie to OpenAI or to this project. It allows reuse when it is named beside the numbers.
- Its own front page can show a higher chance, because that one also counts saved resets. The meter shows the chance of a reset for everyone.
- It is read at most every five minutes while the meter is on screen, and never more than once a minute. That site then sees your internet address, as any site you open does. The switch under **What it may do** stops all reading, and your own times keep working.

**When something is missing**

- The site cannot be reached: the last known reset stays with its date, and **Try again** asks once more. An estimate older than a day is hidden.
- A reset that is only promised shows as a note. The count starts again when it has happened.
