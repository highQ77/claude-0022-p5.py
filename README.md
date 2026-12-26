# p5.py

**English** | [繁體中文](README.zh-TW.md)

Write p5.js sketches and web programs in Python, in the browser: code on the left, the result on the right at once, and an ordinary web page to publish when you are done.
There is no back end and no server; everything runs in the browser.

- **Editor**: laid out like VS Code, with code completion, a file explorer, an English and Chinese interface, and seven color themes.
- **py2js, the compiler**: turns Python into readable JavaScript that can use the browser's DOM/BOM APIs, p5.js and p5.sound directly.
  It is written in Rust, parses with Ruff's `ruff_python_parser`, and is built into a single `web/py2js.wasm`. It also works from the command line.

## Getting started

Open `index.html`: a two-second animation leads to the editor; a click or any key skips it. You can also open `web/index.html` directly.

To put only the editor somewhere, you need three files from `web/`: `index.html`, `editor.css` and `editor.js`.

## The editor

The interface starts in English. At the bottom left, the "文A" button switches between English and Chinese, and the palette button picks a theme: Graphite, Daylight, Abyss, Jade, Dusk, Rice Paper or High Contrast.
Both choices are remembered. Until you pick a theme, it follows the system's light or dark setting.

| Key | Action |
|---|---|
| F1, Ctrl+P | Command palette: open files, and every command |
| Ctrl+Enter | Run again (edits also run by themselves) |
| Ctrl+Shift+Enter | Full-screen preview; Esc leaves it |
| Ctrl+S | Download the current file |
| Ctrl+B / Ctrl+J | Toggle the explorer / the panel |
| Ctrl+F | Find and replace |

On macOS, use ⌘ instead of Ctrl.

### Files

Files are kept in the browser's localStorage. **Clearing the site's data deletes them**, so download a copy of anything important. There is room for about 5 MB; the editor tells you when it is full.
The open file is the one that runs, and it can `import` the other files in the explorer.

The buttons below are at the top of the explorer. Right-clicking a file, a folder, the empty space or a tab offers related actions.

| To | Do this |
|---|---|
| Load the samples | **Load Samples** puts the built-in samples in `samples/`. Files already there are not overwritten; press it again to bring back deleted ones |
| Add files and folders | **New File**, **New Folder** |
| Import | **Import Files** (several at once), **Import Folder**, or drag them into the window; folders cannot be dropped on the preview |
| Move | Drag onto a folder, or right-click and choose **Move to Folder**. `import` lines in other files are not rewritten |
| Select several | Ctrl-click or Shift-click, then download, move or delete them together |
| Delete | The × next to the name, or select and press Delete. **Undo** in the notification brings files back, until the page is reloaded |
| Download | The download button next to a file or folder; the one at the top takes everything. Several files become a `.zip` that keeps the folders |

Importing reads only `.py` files in UTF-8 and skips folders such as `.git`, `venv`, `node_modules` and `__pycache__`.
What you import is a copy: changes are not written back to the original files.

### Full screen

Use the button at the right of the preview's title bar. The background is black, the canvas becomes as large as fits in its own proportions, and controls such as sliders stay below it.
A canvas of fixed size is simply enlarged. To fill the whole screen sharply, let the program follow the window:

```python
def setup():
    createCanvas(windowWidth, windowHeight)

def windowResized():
    resizeCanvas(windowWidth, windowHeight)
```

### Publishing as a web page

Use the upload button in the preview's title bar, or right-click a file or tab and choose **Publish as a Web Page**.
`game.py` gives you `game.zip`, which unzips to:

```
game/
├── index.html
├── style.css          background and text colors of the theme in use
├── game.js            the program, with the files it imports
└── lib/
    ├── runtime.js     Python's rules for JavaScript
    ├── fullscreen.js  the full-screen button at the top right, when there is a canvas
    ├── p5.js          only if p5 is used
    └── p5.sound.js    only if sound is used
```

Open its `index.html` to run it, or put the whole folder on any static web host.

- Add images, sound files and the like to the folder yourself. Browsers may refuse to read them from a page opened from disk; if so, put the folder on a web host.
- Two files that import names from each other with `from … import …` cannot be published. Change one of them to `import module`.

## Browser APIs

```python
from browser import document, window, WebSocket

async def load(e):
    res = await window.fetch("/api", method="POST")       # keyword arguments become an options object
    data = await res.json()
    document.querySelector("#out").textContent = data["name"]

document.querySelector("#btn").addEventListener("click", load, once=True)
ws = WebSocket("wss://example.com")                        # capitalized globals get `new` automatically
```

- Importing a name that `browser` does not have is a compile error that suggests similar names. Libraries that the page loads itself are reached through `window`, as in `window.Chart`.
- `must_query("#name", HTMLInputElement)` gets an element and raises an exception if it is missing or of another type, so there is no `None` to check for.
- `self.method` used as a callback is bound automatically, and is the same function every time, so it works with `removeEventListener`.
- `to_js` and `from_js` (imported from `browser`) convert between dicts and JS objects. Dict literals passed to native functions are converted automatically.

## p5.js

```python
from p5 import *

def setup():
    createCanvas(400, 300)

def draw():
    background(220)
    circle(mouseX, mouseY, 40)
```

- `setup`, `draw`, `mousePressed`, `keyPressed` and so on are connected when the main program defines them, under the same names as in p5.js.
- This is p5 2.x: there is no `preload()`. Use `async def setup():` and `img = await loadImage("a.png")`.
- `from p5 import *` does not replace Python's own `print`, `max`, `round`, `filter`, `set` and so on. For p5's versions, `import p5` and write `p5.filter(BLUR)`.
  `map` works both ways: with five or more arguments it is p5's, otherwise Python's.
- Vectors support `+`, `-`, `*` and `/`, which give new vectors. Classes such as `p5.Vector` are available after `import p5`.
- Sound (p5.sound 0.4) needs no import of its own: `Oscillator`, `Envelope`, `Noise`, `FFT`, `Reverb`, `loadSound` and the rest are in `p5`, and are loaded only when a program uses them.
  Browsers allow sound only after the user has clicked the page, so start with `await userStartAudio()` in `mousePressed`.
  Load sound files with `sound = await loadSound("a.mp3")`; a missing file raises an exception. The microphone, `AudioIn`, does not work in the editor's preview, only on your own page (https or localhost).
  `MonoSynth`, `PolySynth`, `Part`, `SoundLoop` and others from older versions have been removed from p5.sound.
- `web/p5.min.js` and `web/p5.sound.min.js` are unmodified copies of p5.js and p5.sound, under the LGPL-2.1 (https://p5js.org). `editor.js` and published pages contain them too, so please say so when you distribute them.

## Code completion

The types are generated from TypeScript's `lib.dom.d.ts` by `tools/gen-dom.mjs`. After upgrading `typescript`, run `npm run gen` to update them.

- **VS Code**: install the Python and Pylance extensions and open this folder (the settings are in `pyrightconfig.json`).
  For another project, copy `typings/` and `pyrightconfig.json`.
- **Web editor**: completes members, event names, tag names and option keywords, adds `from browser import` for you, and shows documentation on hover.
  It infers types only lightly and does not report type errors; for full checking, use VS Code or `npm run check`.
- Members whose names are Python keywords, such as `from`, are not suggested. Use `getattr(obj, "from")`.

## Command line

```sh
node cli.mjs main.py -o dist
```

This compiles `main.py` and the files it imports into `dist/`, along with the runtime (and p5.js and p5.sound if needed) and source maps.
The output is ES modules, to be loaded by your own page with `<script type="module">`, and that needs a web server.
For a page that opens from disk, use **Publish as a Web Page** in the editor. See `examples/todo/` and `examples/p5/`.

## Development

```sh
npm install
npm run build           # rebuild everything: type data, wasm, editor
npm run build:editor    # rebuild only web/editor.js
npm test                # needs python3 and Playwright's Chromium; also tests in Chrome if it is installed
npm run check           # type-check with Pyright (test/types/bad.py is wrong on purpose)
npm run serve           # http://127.0.0.1:8022/ has the editor, /examples/todo/ a to-do list; for development only
```

Rebuilding the wasm needs Rust's `wasm32-unknown-unknown` target. If linking stops at a message about the Xcode license,
accept the license, or use the Command Line Tools instead: `export DEVELOPER_DIR=/Library/Developer/CommandLineTools`.

`web/editor.js` is a bundle; do not edit it. After changing any `*.js`, `publish/` or `samples/` in `web/`, or the type data, run `npm run build:editor`.
Changes to `web/index.html` and `web/editor.css` take effect directly.

| Location | Contents |
|---|---|
| `index.html` | The opening animation. Its theme colors are copied from `web/editor.css`; a test checks that they match |
| `web/index.html`, `web/editor.css` | The editor's layout (fixed texts are in `data-en` and `data-zh`) and looks (theme colors come first) |
| `web/editor.src.js` | The editor's code; its texts are written as `T(English, Chinese)` |
| `web/complete.js` | Type inference for code completion |
| `web/publish/` | Publishing as a web page; its full-screen code is shared with the preview |
| `web/samples/` | The built-in samples |
| `web/runtime.js` | Python's rules for JavaScript |
| `web/p5.js`, `web/p5.sound.js` | Connect p5.js and p5.sound to Python programs |
| `web/py2js.js` | Loads the wasm |
| `src/compiler.rs`, `src/scope.rs`, `src/lib.rs` | Syntax tree to JS, scopes and type inference, wasm interface |
| `vendor/p5.sound/` | The original files of p5.sound 0.4.2; `tools/p5-sound.mjs` has hand-written types, checked against them when generating |
| `test/cases/` | Each program runs under both CPython and JS, and must print the same |

These are generated; do not edit them: `typings/browser/__init__.pyi`, `web/dom.json` and `src/browser_names.txt` (by `tools/gen-dom.mjs`),
and `typings/p5/__init__.pyi`, `web/p5.json` and `src/p5_names.txt` (by `tools/gen-p5.mjs`).

## Differences from Python

- JS does not tell `2.0` from `2`: `print(4 / 2)` prints `2`, and `isinstance(2.0, int)` is true.
- Integers are exact only within 2**53; addition, subtraction and multiplication beyond that raise no error.
- Reading an attribute that does not exist gives `undefined` (treated as `None`) instead of raising `AttributeError`.
- Leaving out a required argument is not an error.
- String lengths and indexes count UTF-16 units, so an emoji counts as 2.
- Type annotations are trusted and used to produce simpler code; a wrong one can give wrong results.
- Calling an `async` function starts it at once; `asyncio.run` only returns a Promise.
- The wording of runtime exceptions may differ from CPython's.

## Not supported (compile errors)

Multiple inheritance, metaclasses, inheriting from built-in types (`list`, `dict` and so on), `bytes`, complex numbers, `except*`, `import *` other than `from p5`,
custom decorators on methods, `super()` in nested functions, and standard library modules not listed here.

Parts of these modules are available: `math`, `json`, `random`, `time`, `asyncio`, `functools`, `collections`, `dataclasses` and `typing`.
