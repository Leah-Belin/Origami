# Fold Along

An app that animates origami folding instructions step by step, in real 3D.

The goal is to take a printed fold pattern and render its folds. Today a
person still has to turn the sheet into a list of folds; the app does the rest.

## Pages

- `index.html` — a traditional **crane**, 31 steps.
- `lily.html` — a traditional **lily**, 59 steps.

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

## Roadmap

- [x] Lily
- [x] Crane, from a list of folds
- [ ] Move the lily to `folder.js` (needs a squash fold and curling)
- [ ] Let people enter their own list of folds
- [ ] Read a list of folds from a picture of an instruction sheet
