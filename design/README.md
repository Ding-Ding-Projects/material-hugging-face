# Design

Design source for Material Hugging Face: Google's Material Design 3 with a little glass. The page, navigation, cards, lists and buttons are solid tones made from one colour, and depth is tone before shadow. Only what floats for a while lets a little of the page through: menus, lists of choices, tooltips, dialogs and running work, one layer at a time. With the glass off, every screen still looks finished. Type is Google Sans Flex. Icons are Material Symbols. One strong button marks the thing to press first.

- `boards/`: one file per screen, from the design canvas. Each has working controls.
- `preview/`: the same screens drawn as SVG, so they open right here on GitHub.
- `canvas.json`: one page for each screen, with a note for each. The pages are split over four canvases, because one holds 40 pages at most.
- `tokens.json`: colour roles for dark and light in the shipped blue. Any other colour gives a full set of its own, worked out in `ui/src/roles.ts`.
- `material.css`: the shared look: tokens, controls and motion.
- `icons.json`: the icon set and the expressive shapes.
- `coverage.json`: every Hugging Face feature and the screen that holds it.

A screen here is a design, not finished app behaviour. Names, prices and numbers inside the screens are examples, apart from command names, settings names and hardware names, which come from the Hugging Face documentation.
