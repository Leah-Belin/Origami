# Fold Along

An app that animates origami folding instructions step by step, in real 3D.

The goal is to take a printed fold pattern and render its folds.

## Pages

- `index.html` — a traditional **crane**, 31 steps.
- `lily.html` — a traditional **lily**, 59 steps.
- `upload.html` — **your own sheet**: upload a picture of an instruction sheet,
  Claude reads it, and the folds play in 3D.

Open either file in a browser, or serve the repo. There is no build step.
Three.js is loaded from a CDN.

## How the crane works

- `crane.js` is the model: a list of folds such as "bring this point to that
  point", with the text shown for each step.
- `folder.js` works out everything else: where the crease goes, which layers
  move, how the layers stack afterwards, and where the paper is at every moment.
- `viewer.js` draws it and runs the buttons.
- `crane-puff.js` is the shape of the last step, where the paper curves instead
  of folding flat. `node tools/puff.js` makes it (about a minute).
- `style.css` is shared by both pages.

Moves `folder.js` knows: `fold`, `unfold`, `turnOver`, `squareBase` (corners
inside), `liftPoint` (petal fold), `pull` (swing a point out to the side),
`tuck` (inside reverse fold) and `bend` (curved paper, from a prepared file). `fold`, `unfold` and `turnOver` work on any flat
model. The others were written for the crane and have only been tested on it.

A new model made of these moves is a new list and a small page. A model that
needs another kind of move needs that move added to `folder.js` first.

The lily was built earlier, with its own code inside `lily.html`, and does not
use `folder.js` yet. `PAPER_MODEL.md` has notes from that work.

## How reading a sheet works

- `sheet-reader.js` sends the picture to Claude with a description of the moves
  above. Claude writes the list of folds and tests it in `folder.js`, which
  answers with where the paper ended up, or which fold can't be made.
- `upload.js` runs the page. "Check and fix" sends the sheet again next to
  pictures of the folded steps.

The reading only works where the page can ask Claude, which is when it is
published on claude.ai (it uses the viewer's own account). There, `upload.html`
is the first page, with the `sample` capability and images turned on. Anywhere
else the page says that Claude isn't available.

Squash folds, reverse folds and blowing air in can't be shown yet. The reader
marks those steps instead of guessing.

## Roadmap

- [x] Lily
- [x] Crane, from a list of folds
- [ ] Move the lily to `folder.js` (needs a squash fold and curling)
- [x] Upload a picture of a sheet and have it read
- [ ] More moves for uploaded sheets: squash fold, reverse fold, blowing up
