# Design

Design source for Material Hugging Face, in Material Design 3.

- `boards/`: one file per screen, from the design canvas. Each has working controls.
- `preview/`: the same screens drawn as SVG, so they open right here on GitHub.
- `canvas.json`: one page for each screen, with a note for each. The pages are split over three canvases, because one holds 40 pages at most.
- `tokens.json`: colour roles for dark, light and the four accents.
- `material.css`: the shared look: tokens, controls and motion.
- `icons.json`: the icon set and the expressive shapes.
- `coverage.json`: every Hugging Face feature and the screen that holds it.

A screen here is a design, not finished app behaviour. Names, prices and numbers inside the screens are examples, apart from command names, settings names and hardware names, which come from the Hugging Face documentation.
