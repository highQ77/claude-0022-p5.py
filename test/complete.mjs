// Completion in the web editor, tested without a browser. `|` marks the cursor.
import { readFileSync } from "node:fs";
import { parser } from "@lezer/python";
import { completeAt, createAnalyzer } from "../web/complete.js";

const analyze = createAnalyzer(...["dom", "p5"].map(n => JSON.parse(readFileSync(new URL(`../web/${n}.json`, import.meta.url), "utf8"))));
const at = code => { const pos = code.lastIndexOf("|"), text = code.slice(0, pos) + code.slice(pos + 1); return { pos, text, a: analyze(parser.parse(text), text) }; };
const B = "from browser import document, window, fetch, must_query, HTMLInputElement, KeyboardEvent, WebSocket, URL, localStorage\n";
// [name, code, must offer, must not offer]
const cases = [
  ["global members", B + "document.|", ["querySelector", "body", "title", "addEventListener"], ["value"]],
  ["partial word", B + "document.quer|", ["querySelectorAll"], []],
  ["code after the cursor", B + "document.|\nx = 1\n", ["body"], []],
  ["property chain", B + "document.body.style.|", ["backgroundColor"], ["querySelector"]],
  ["createElement by tag", B + "c = document.createElement('canvas')\nc.|", ["getContext", "width"], []],
  ["literal overload", B + "document.createElement('canvas').getContext('2d').|", ["fillRect"], []],
  ["querySelector by tag", B + "document.querySelector('input').|", ["checked", "value"], []],
  ["querySelector by selector", B + "document.querySelector('#x').|", ["classList"], ["checked"]],
  ["must_query with a class", B + "q = must_query('#x', HTMLInputElement)\nq.|", ["checked"], []],
  ["must_query keyword class", B + "must_query('#x', type=HTMLInputElement).|", ["checked"], []],
  ["loop over NodeList", B + "for i in document.querySelectorAll('input'):\n    i.|", ["checked"], []],
  ["index a NodeList", B + "document.querySelectorAll('a')[0].|", ["href"], []],
  ["comprehension", B + "[i.| for i in document.querySelectorAll('input')]", ["checked"], []],
  ["await", B + "async def f():\n    r = await fetch('/x')\n    r.|", ["json", "status"], []],
  ["await in parentheses", B + "async def f():\n    (await window.fetch('/x')).|", ["json"], []],
  ["annotated parameter", B + "def f(e: KeyboardEvent):\n    e.|", ["key", "preventDefault"], ["clientX"]],
  ["annotation with None", B + "def f(e: KeyboardEvent | None = None):\n    e.|", ["key"], []],
  ["handler method", B + "class A:\n    def __init__(self):\n        document.body.addEventListener('click', self.go)\n    def go(self, e):\n        e.|", ["clientX"], ["key"]],
  ["handler function", B + "def go(e):\n    e.|\nwindow.addEventListener('keydown', go)", ["key"], ["clientX"]],
  ["handler lambda", B + "document.body.addEventListener('click', lambda e: e.|)", ["clientX"], []],
  ["constructor", B + "ws = WebSocket('ws://x')\nws.|", ["send", "readyState"], []],
  ["static members", B + "URL.|", ["createObjectURL"], ["searchParams"]],
  ["self attributes", B + "class A:\n    def __init__(self):\n        self.box = document.createElement('input')\n    def run(self):\n        self.|", ["box", "run"], ["__init__"]],
  ["type of self attribute", B + "class A:\n    def __init__(self):\n        self.box = document.createElement('input')\n    def run(self):\n        self.box.|", ["checked"], []],
  ["instance of a local class", "class A:\n    def go(self, n): pass\na = A()\na.|", ["go"], []],
  ["inherited from local class", "class A:\n    def go(self): pass\nclass C(A):\n    def x(self):\n        self.|", ["go", "x"], []],
  ["strings", B + "document.title.|", ["upper", "split"], ["append"]],
  ["lists", "x = []\nx.|", ["append"], ["upper"]],
  ["or keeps the type", B + "s = localStorage.getItem('k') or ''\ns.|", ["strip"], []],
  ["import alias", "from browser import document as d\nd.|", ["body"], []],
  ["module import", "import browser\nbrowser.document.|", ["body"], []],
  ["event names", B + "document.body.addEventListener('cl|')", ["click"], ["DOMContentLoaded"]],
  ["event names of WebSocket", B + "WebSocket('x').addEventListener('|')", ["message"], ["click"]],
  ["tag names", B + "document.createElement('|')", ["canvas"], []],
  ["import list", "from browser import doc|", ["document"], ["enumerate"]],
  ["import list in parentheses", "from browser import (\n    document,\n    win|", ["window"], ["enumerate"]],
  ["options as keywords", B + "fetch('/x', me|)", ["method=", "headers="], []],
  ["options used once", B + "fetch('/x', method='POST', |)", ["headers="], ["method="]],
  ["names in scope", "total = 1\ndef f(count):\n    c|", ["count", "class", "total"], []],
  ["p5 names after a star import", "from p5 import *\ncirc|", ["circle", "createCanvas", "mouseX", "print"], []],
  ["p5 names only when imported", "circ|", [], ["circle"]],
  ["p5 result types", "from p5 import *\nv = createVector(1, 2)\nv.|", ["mag", "add", "x"], ["querySelector"]],
  ["p5 color and element", "from p5 import *\nb = createButton('x')\nb.|", ["mousePressed", "position"], []],
  ["p5 awaited image", "from p5 import *\nasync def setup():\n    img = await loadImage('a.png')\n    img.|", ["resize", "loadPixels"], []],
  ["p5 module", "import p5\np5.|", ["circle", "Vector"], ["querySelector"]],
  ["p5.sound types", "from p5 import *\nosc = Oscillator()\nosc.|", ["freq", "start", "connect", "amp"], ["querySelector"]],
  ["p5.sound awaited file", "from p5 import *\nasync def setup():\n    s = await loadSound('a')\n    s.|", ["play", "isPlaying"], []],
  ["p5 class annotation", "from p5 import *\ndef f(v: Vector):\n    v.|", ["mag"], []],
  ["p5 import list", "from p5 import cre|", ["createCanvas"], ["document"]],
  ["functions p5 calls", "from p5 import *\ndef setup(): pass\ndef mou|", ["mousePressed", "draw"], ["setup", "circle"]],
  ["user names win over p5", "from p5 import *\ncolor = 'red'\ncolor.|", ["upper"], []],
  ["globals not imported yet", "docu|", ["document"], []],
];
export function completionTests(check) {
  for (const [name, code, yes, no] of cases) {
    const { pos, text } = at(code), got = new Set((completeAt(analyze, t => parser.parse(t), text, pos, text[pos - 1] === " ") ?? { options: [] }).options.map(o => o.label));
    const bad = [...yes.filter(x => !got.has(x)).map(x => `missing ${x}`), ...no.filter(x => got.has(x)).map(x => `unwanted ${x}`)];
    check(!bad.length, `completes ${name}`, `${bad.join(", ")} in ${got.size} options`);
  }
  for (const code of ["# document.|", "x = 'document.|'", "unknown_thing.|", "a = a.b\na.|", "x = 5|"]) {
    const { pos, text } = at(code); check(!completeAt(analyze, t => parser.parse(t), text, pos), `stays quiet in ${JSON.stringify(code)}`);
  }
  const h = at(B + "document.create|Element('p')"), hv = h.a.hover(h.pos);
  check(hv?.title.startsWith("createElement(") && hv.doc.length > 10, "hover shows signature and description", JSON.stringify(hv));
  for (const [code, want] of [["x = 1\n", "from browser import document\nx = 1\n"], ["import json\nfrom browser import window\n", "import json\nfrom browser import document, window\n"], ["from browser import (\n    window,\n)\n", "from browser import (\n    document, window,\n)\n"], ['"""doc"""\nx = 1\n', '"""doc"""\nfrom browser import document\nx = 1\n']]) {
    const e = analyze(parser.parse(code), code).importEdit("document"), got = code.slice(0, e.from) + e.insert + code.slice(e.from);
    check(got === want, `auto-import into ${JSON.stringify(code)}`, JSON.stringify(got));
  }
}
