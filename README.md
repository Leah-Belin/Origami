# Fold Along

An app that animates origami folding instructions step by step, in real 3D.

It is for someone with paper in their hands. The goal is to take a fold sheet,
and one day a crease pattern, and turn it into instructions you can fold along
with.

## The app

Everything is one page, `index.html`, with four views:

- **The wall**: every model as a picture. It remembers how far you got.
- **Folding**: the paper, one instruction, and Back, Show again and Next. Play
  all goes through every fold, and the slider moves through them by hand.
- **Add a sheet**: a photo of an instruction sheet becomes a new model. Claude
  reads it, you say whether it folds like the sheet, and it stays on the wall.
- **Folds it already knows**: bases and other runs of folds many models share.

Open it in a browser, or serve the repo. There is no build step. Three.js is
loaded from a CDN.

- `app.js` runs the views; `style.css` is their look.
- `stage.js` is the 3D table: light, paper colors, turning, and the pictures.
- `viewer.js` draws any list of folds on it, and `lily.js` draws the lily. Both
  give `app.js` the same few things, mainly `plan` and `draw(step, progress)`.

## How the crane works

- `crane.js` is the model: a list of folds such as "bring this point to that
  point", with the text shown for each step.
- `folder.js` works out everything else: where the crease goes, which layers
  move, how the layers stack afterwards, and where the paper is at every moment.
- `crane-puff.js` is the shape of the last step, where the paper curves instead
  of folding flat. `node tools/puff.js` makes it (about a minute).

Moves `folder.js` knows: `fold`, `unfold`, `turnOver`, `squash`, `reverse`, `squareBase` (corners
inside), `liftPoint` (petal fold), `pull` (swing a point out to the side),
`tuck` (inside reverse fold) and `bend` (curved paper, from a prepared file). `fold`, `unfold`, `turnOver`, `squash`
and `reverse` work on any flat model. The others were written for the crane and
have only been tested on it.

`clashes` finds places where flat paper would have to pass through itself. It
decides how a squash or reverse fold stacks its layers and which pocket a tuck
goes into, and it warns the reader about a fold real paper couldn't make.

A new model made of these moves is a new list, and an entry in `OWN` in `app.js`. A model that
needs another kind of move needs that move added to `folder.js` first.

The lily was built earlier, with its own code in `lily.js`, and does not use
`folder.js` yet. `PAPER_MODEL.md` has notes from that work.

## How reading a sheet works

- `sheet-reader.js` sends the picture to Claude with a description of the moves
  above. Claude writes the list of folds and tests it in `folder.js`, which
  answers with where the paper ended up, or which fold can't be made.
- "Something's off" sends the sheet again next to pictures of the folded steps.

The reading only works where the page can ask Claude, which is when it is an
artifact on claude.ai with the `sample` capability and images turned on (it uses
the viewer's own account). Anywhere else the page links to that copy. The
browser keeps the latest sheet, so a reading can be fixed or finished later.

Sinks, rabbit ears and petal folds anywhere but on the front of a square base
can't be shown yet. The reader marks those steps instead of guessing.

## The fold dictionary

- `fold-dictionary.js` holds the entries as finished lists of folds. The reader
  writes an entry as 1 step, and the app fills in its folds.
- An entry for a flap is placed by where its first fold goes from and to. It is
  turned, mirrored and resized to fit, and only used if every fold would move
  paper of the same shape as in the original.
- "Folds it already knows" also looks for runs that repeat within checked models
  or between them. `suggest` does this by comparing shapes, without Claude. The
  person names the ones worth keeping.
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
  and as not finished if it stopped before the last picture. "Yes, keep it" marks it as checked. A later unchecked reading never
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
- [x] One simple app: the wall, the folding screen and adding a sheet
- [x] Squash and reverse folds for uploaded sheets
- [ ] More moves for uploaded sheets: petal fold on any flap, sink, rabbit ear
- [ ] Read a crease pattern, not only a step-by-step sheet
- [ ] Share it with other people, and later an app store
