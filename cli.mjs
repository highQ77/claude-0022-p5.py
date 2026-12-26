#!/usr/bin/env node
// py2js main.py [-o outdir]: compiles a file and the local modules it imports.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { findModule, load } from "./web/py2js.js";

const here = import.meta.dirname;
const { values, positionals: [entry] } = parseArgs({ allowPositionals: true, options: { out: { type: "string", short: "o", default: "dist" } } });
if (!entry) { console.error("usage: py2js <main.py> [-o outdir]"); process.exit(2); }
const py2js = await load(readFileSync(path.join(here, "web/py2js.wasm")));
const root = path.dirname(path.resolve(entry)), out = path.resolve(values.out);
const queue = [path.resolve(entry)], done = new Set();
let p5 = false, sound = false;
while (queue.length) {
  const file = queue.pop();
  if (done.has(file)) continue;
  done.add(file);
  const rel = path.relative(root, file).replace(/\.py$/, ".js"), dest = path.join(out, rel);
  if (rel.startsWith("..")) fail(`${file} is outside ${root}`);
  const up = path.relative(path.dirname(rel), "") || ".";
  const r = py2js(readFileSync(file, "utf8"), { main: done.size === 1, filename: path.basename(file), runtime: `${up}/runtime.js`, p5: `${up}/p5.js` });
  if (!r.ok) fail(`${path.relative(process.cwd(), file)}:${r.line}:${r.column}: ${r.message}`);
  p5 ||= r.p5; sound ||= r.sound;
  for (const i of r.imports) {
    const from = path.relative(root, file).split(path.sep).join("/"), dep = findModule(i, from, f => existsSync(path.join(root, f)));
    if (!dep) fail(`${path.relative(process.cwd(), file)}: cannot find module ${i}.py`);
    let to = path.posix.relative(path.posix.dirname(from), dep.replace(/\.py$/, ".js")); if (!to.startsWith(".")) to = "./" + to;
    r.code = r.code.replace(`from ${JSON.stringify(i + ".js")};`, () => `from ${JSON.stringify(to)};`);
    queue.push(path.join(root, dep));
  }
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, `${r.code}//# sourceMappingURL=${path.basename(dest)}.map\n`);
  writeFileSync(dest + ".map", JSON.stringify(r.map));
  console.log(path.relative(process.cwd(), dest));
}
for (const f of ["runtime.js", ...p5 ? ["p5.js", "p5.min.js"] : [], ...sound ? ["p5.sound.js", "p5.sound.min.js"] : []]) copyFileSync(path.join(here, "web", f), path.join(out, f));
function fail(m) { console.error(m); process.exit(1); }
