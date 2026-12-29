# Landing page

The page people see at <https://ding-ding-projects.github.io/material-hugging-face/>.

| File | What it does |
| --- | --- |
| `src/page.mjs` | The markup of the page |
| `src/ui.js` | Pieces that the build and the browser both draw, such as the list box |
| `src/strings.mjs` | Every word, in English and Cantonese |
| `src/site.css`, `src/plain.css` | The modern look and the plain look |
| `src/site.js` | What moves and answers |
| `src/export.js` | Makes one file of a design, for the browser and for the zip |
| `zip.mjs` | Writes the zip with every design |
| `boards.mjs` | Draws the design boards of this page from the same pieces, so design and page stay one |
| `build.mjs` | Makes the site in `dist/`, with every design of the app from `../design/preview` |
| `check.mjs` | Opens the built page in a browser and tries it |

```sh
node site/icons.mjs && node site/build.mjs
```

It needs Node 22 and no packages. `.github/workflows/site.yml` builds it on each push, tries it in Chromium, WebKit and Firefox, and puts it online. While a file named `site/unfinished` exists, nothing goes online.
