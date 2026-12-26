// p5.js for compiled Python: one sketch, whose functions and variables are members of $p5.
// p5.min.js is the unmodified library (LGPL-2.1, https://p5js.org).

// While loading, p5 looks for translated error messages: ./<language>.json, then a CDN. There is no
// setting for it, so refuse just those two requests until it has given up. Its messages stay in English.
const { fetch } = globalThis, wanted = /^(\.\/[\w-]+\.json|https:\/\/cdn\.jsdelivr\.net\/npm\/p5@[^/]+\/translations\/.*)$/;
const filtered = (url, ...rest) => typeof url === "string" && wanted.test(url) ? Promise.reject(new TypeError("translations are not loaded")) : fetch(url, ...rest);
globalThis.fetch = filtered;
const { default: P5 } = await import("./p5.min.js");
await P5.FES?.translationPromise;
P5.disableSketchChecker = true; // it reads the page's JavaScript for names that clash with p5; Python's scopes make that moot
if (globalThis.fetch === filtered) globalThis.fetch = fetch;

P5.loadingAnimation = false; // until $start: a program without a sketch would seem to be loading forever

// Likewise p5 makes a canvas at once; hide it until the program turns out to be a sketch or makes its own.
const hidden = document.head.appendChild(document.createElement("style")); hidden.textContent = "#defaultCanvas0{display:none!important}";

let begin, user = {};
const ready = new Promise(r => begin = r);
// p5 starts by itself once the page has loaded; its setup waits until the program has run to the end.
const p = new P5(p => { p.setup = async () => { await ready; return user.setup?.(); }; });

class Sketch {
  /** Called at the end of the main program with the functions it defines: setup, draw, mousePressed, ... */
  $start(functions) {
    user = functions; P5.loadingAnimation = true; hidden.remove();
    for (const k in functions) if (k !== "setup") p[k] = functions[k];
    begin();
  }
  /** Take in what p5 has now; add-ons call this after loading. */
  $adopt() { adopt(this); }
}
const seen = new Set(["constructor", "setup"]);
function adopt($p5) {
for (let o = p; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const k of Object.getOwnPropertyNames(o)) {
  if (seen.has(k) || k[0] === "_") continue;
  seen.add(k);
  let f; // functions need the sketch as `this`, also when passed around
  Object.defineProperty($p5, k, {
    get() { const v = p[k]; return typeof v === "function" ? f ??= k === "createCanvas" ? (...a) => (hidden.remove(), p[k](...a)) : (...a) => p[k](...a) : v; },
    set(v) { p[k] = v; },
  });
}
for (const k of Object.getOwnPropertyNames(P5)) if (!seen.has(k) && /^[A-Z]/.test(k)) $p5[k] = P5[k];
}
export { P5 };
export const $p5 = new Sketch();
$p5.$adopt();
Object.defineProperty($p5, "disableFriendlyErrors", { get: () => P5.disableFriendlyErrors, set(v) { P5.disableFriendlyErrors = v; } });

// a + b, a - b, a * 2, a / 2 and -a give new vectors
const V = P5.Vector.prototype;
V.__add__ = function (o) { return this.copy().add(o); };
V.__sub__ = function (o) { return this.copy().sub(o); };
V.__mul__ = V.__rmul__ = function (n) { return this.copy().mult(n); };
V.__truediv__ = function (n) { return this.copy().div(n); };
V.__neg__ = function () { return this.copy().mult(-1); };
