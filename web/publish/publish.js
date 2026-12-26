// Turns a compiled program into plain files that run anywhere, also opened from disk: there a page may
// not load modules, so each Python file becomes a function in one classic script.
import buttonSource from "./button.js?text";
import fullCss from "./fullscreen.css?text";
import fullSource from "./fullscreen.js?text";
import runSource from "./run.js?text";
import runtime from "../runtime.js?classic";

const swap = (text, ...pairs) => { for (const [from, to] of pairs) { if (!text.includes(from)) throw new Error(`publish: '${from}' not found`); text = text.replace(from, () => to); } return text; };
const html = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/** One Python file's code, a module, as an entry of p5py.run(). `ids` maps the names in its imports to files. */
function entry(file, code, ids) {
  const uses = [], lines = [];
  let names = "";
  for (const l of code.trimEnd().split("\n")) {
    const from = /^import (?:\* as (\S+)|\{ (.*) \}) from "([^"]*)";$/.exec(l), to = from && ids.get(from[3]);
    if (to) uses.push(`const ${from[1] ?? `{ ${from[2].replace(/([^\s,]+) as /g, "$1: ")} }`} = await $use(${JSON.stringify(to)});`);
    else if (/^import (\* as \$ from|\{ \$p5 \} from|"[^"]*sound\.js")/.test(l)) continue; // given to the function
    else lines.push(l);
  }
  if (/^export \{ .* \};$/.test(lines.at(-1) ?? "")) names = `$names({ ${lines.pop().slice(9, -3).split(", ").map(n => { const [own, as = own] = n.split(" as "); return `${JSON.stringify(as)}: () => ${own}`; }).join(", ")} });`;
  return `\n${JSON.stringify(file)}: async ($, $p5, $use, $names) => {\n${[names, ...uses, ...lines].filter(Boolean).join("\n")}\n},\n`;
}

/** Files that import each other, if a name is taken from one of them before it can exist. */
function circular(files, ids) {
  const deps = new Map(files.map(([f, code]) => [f, [...code.matchAll(/^import (\*|\{) .*from "([^"]*)";$/gm)].filter(m => ids.has(m[2])).map(m => [ids.get(m[2]), m[1] === "{"])]));
  const reaches = (a, b, seen = new Set()) => a === b || !seen.has(a) && (seen.add(a), deps.get(a).some(([d]) => reaches(d, b, seen)));
  for (const [f, list] of deps) for (const [d, named] of list) if (named && reaches(d, f)) return [f, d];
}

/**
 * `files`: [name, code] of the program, the main one first. `ids`: the names used in their imports, as a Map to files.
 * `p5`, `sound`: the sources { bridge, library } when they are needed. Returns [path, text] pairs, or { circular }.
 */
export function publish({ name, files, ids, p5, sound, colors }) {
  const loop = circular(files, ids); if (loop) return { circular: loop };
  const out = [], scripts = [], add = (path, text) => { out.push([`${name}/${path}`, text]); scripts.push(path); };
  let main = `// Python's rules for JavaScript, and the start of the program. Made by p5.py.\n${runtime}\nvar p5py = { runtime: $runtime };\n${runSource}`;
  if (p5) {
    const bridge = swap(p5.bridge, ['const { default: P5 } = await import("./p5.min.js");', "const P5 = p5py.library();"], ["export { P5 };", ""], ["export const $p5", "const $p5"]);
    const more = sound ? swap(sound.bridge, ['import { $p5, P5 } from "./p5.js";', ""], ['await import("./p5.sound.min.js");', "p5py.soundLibrary();"]) : "";
    main += `\np5py.sketch = async () => {\n${bridge}\n${more}\nreturn { $p5 };\n};\n`;
  }
  add("lib/runtime.js", main);
  if (p5) {
    const end = /export\s*\{\s*([\w$]+) as default\s*\};?\s*$/.exec(p5.library); if (!end) throw new Error("publish: p5.js ends in an unexpected way");
    add("lib/p5.js", `// p5.js (LGPL-2.1, https://p5js.org), unchanged but for being inside a function instead of a module.\np5py.library = () => {\n"use strict";\n${p5.library.slice(0, end.index)}\nreturn ${end[1]};\n};\n`);
  }
  if (sound) add("lib/p5.sound.js", `// p5.sound (LGPL-2.1, https://p5js.org; includes Tone.js, MIT), unchanged but for being inside a function.\np5py.soundLibrary = () => {\n${sound.library}\n};\n`);
  add("lib/fullscreen.js", fullSource + buttonSource);
  add(`${name}.js`, `// Made from ${files[0][0]} by p5.py.\n"use strict";\np5py.run(${JSON.stringify(files[0][0])}, {\n${files.map(([f, code]) => entry(f, code, ids)).join("")}\n});\n`);
  out.unshift([`${name}/index.html`, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${html(name)}</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="style.css">
</head>
<body>
${scripts.map(s => `<script src="${s.split("/").map(encodeURIComponent).join("/")}"></script>`).join("\n")}
</body>
</html>
`], [`${name}/style.css`, `:root {
  color-scheme: ${colors.scheme};
  background: ${colors.bg};
  color: ${colors.fg};
  accent-color: ${colors.accent};
}
body { font: 16px system-ui; }

#p5py-fullscreen {
  position: fixed; right: 14px; top: 14px; z-index: 2147483647;
  width: 40px; height: 40px; padding: 9px; box-sizing: border-box;
  border: 1px solid #fff3; border-radius: 10px; background: #000a; color: #fff;
  cursor: pointer; transition: opacity .25s;
}
#p5py-fullscreen[hidden] { display: none; }
#p5py-fullscreen.idle:not(:hover, :focus-visible) { opacity: 0; }
#p5py-fullscreen svg { display: block; width: 100%; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }

${fullCss}`]);
  return out;
}
