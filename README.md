# Fold Along

An app that animates origami folding instructions step by step, in real 3D.

The goal is to take a printed fold pattern and render its folds.

## Pages

- `index.html` — a traditional **crane**, 31 steps.
- `lily.html` — a traditional **lily**, 59 steps.
- `upload.html` — **your own sheet**: upload a picture of an instruction sheet,
  Claude reads it, and the folds play in 3D.
- `dictionary.html` — the **fold dictionary**: bases and other runs of folds
  that many models share.
- `library.html` — the **library**: every sheet that has been read, by name.

Open any of them in a browser, or serve the repo. There is no build step.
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

Squash folds and reverse folds can't be shown yet. The reader
marks those steps instead of guessing.

## The fold dictionary

- `fold-dictionary.js` holds the entries as finished lists of folds. The reader
  writes an entry as 1 step, and the app fills in its folds.
- An entry for a flap is placed by where its first fold goes from and to. It is
  turned, mirrored and resized to fit, and only used if every fold would move
  paper of the same shape as in the original.
- "This is right" on the sheet page saves the model's folds and looks for runs
  that repeat, or that match a saved model. `suggest` does this by comparing
  shapes, without Claude. The person names the ones worth keeping.
- `fold-store.js` keeps added patterns and saved models with the page on
  claude.ai (the `db` capability). Only the owner and editors can add.

## Blowing air in

`blow.js` finds the closed space between the layers, treats the paper around it
as a skin that the other layers lie against, and fills it: the paper keeps its
size, flat parts stay flat and creases turn. It knows nothing about any one
model. A pointed end is creased across, as it would be in real paper. The end
shape has no stretch; the moments on the way are approximate, because the paper
curves. It takes a few seconds, so the viewer works on it in the background.
Afterwards the model can be turned, but not folded. Saved models with a
"can't be shown yet" step about blowing get the real one when opened.

## The library

- A reading is kept by itself in the page's own storage, marked as not checked,
  and as not finished if it stopped before the last picture. "This is right" marks it as checked. A later unchecked reading never
  replaces a checked one. One that got stuck isn't kept.
- `models/<id>` is the short entry for the list and `folds/<id>` holds the folds,
  written out in full, so changing the dictionary never changes a saved model.
- The sheet itself isn't stored, only a 24 by 24 gray thumbnail that lets the app
  recognize the same picture and open the saved folds without using Claude. A
  different photo of the same sheet, or a tighter crop, may not be recognized.

## Roadmap

- [x] Lily
- [x] Crane, from a list of folds
- [ ] Move the lily to `folder.js` (needs a squash fold and curling)
- [x] Upload a picture of a sheet and have it read
- [x] Fold dictionary
- [ ] Compare a small and a large model on the same sheet, to make reading cheaper
- [x] Library of finished models
- [x] Blow air into a finished model
- [ ] More moves for uploaded sheets: squash fold, reverse fold
