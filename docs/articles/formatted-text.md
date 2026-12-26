# Formatted text

![A comment being written with its formatting: buttons for headings, lists, links and tables above the text](../pictures/formatted-text.webp)

Comments, discussions, the words of a card, the note of an upload and formatted text in the web app builder can be written with their formatting. **Formatted** and **Markdown** above the box switch between the two, and the app remembers which one you like. The plain look starts with Markdown, which needs less memory.

What is stored and sent is always Markdown, because that is what the Hub keeps.

Some texts hold things that only Markdown can: HTML, formulas, tick lists, notes at the foot. The app checks this first. Such a text stays in Markdown, so nothing in it is lost.

## The editor inside

The editor is TinyMCE 6.8.6. It is the last version under the MIT licence, and it no longer gets mended. Five ways to slip a script through it are known (GHSA-5359-pvf2-pw78, GHSA-mh5m-5hw4-5c69, GHSA-q742-qvgc-gc2f, GHSA-vg35-5wq7-3x7w and GHSA-v98h-vmpc-fpqv). The app does not rely on the editor to stop them:

- The editor runs in a frame with an address of its own. It cannot reach the app's page, the bridge to the computer or your accounts.
- The policy of that frame runs no script that is written in a text, and lets it send nothing to any server. Pictures with a web address are shown, so their server sees that they were opened.
- Text is cleaned before the editor gets it, when you paste, whenever the editor puts something into itself, and again when it comes back. Only what Markdown can hold goes through.
- The parts with known holes that can be left out are left out: the media plugin and the protection of raw code. Embedded objects never get in.

`scripts/editor-check.mjs` tries attacks of these kinds on the running app after every change on `main`.
