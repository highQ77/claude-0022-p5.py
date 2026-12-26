/**
 * The file an import refers to, or undefined. `spec` is one of the result's `imports`; `file` is the importing
 * file, a /-separated path from the program's folder. As in Python, `import a` also finds a.py next to the program.
 */
export function findModule(spec, file, exists) {
  const at = base => {
    const parts = base.split("/").slice(0, -1);
    for (const p of spec.split("/")) if (p === "..") { if (!parts.length) return; parts.push(".."); parts.splice(-2); } else if (p !== ".") parts.push(p);
    return [parts.join("/") + ".py", parts.join("/") + "/__init__.py"].find(exists);
  };
  return at(file) ?? (spec.startsWith("./") ? at("") : undefined);
}
// Loads the compiler. `source` is the .wasm as bytes, a Response, or a promise of either.
export async function load(source) {
  source = await source;
  const { instance } = source instanceof Response ? await WebAssembly.instantiateStreaming(source) : await WebAssembly.instantiate(source);
  const { memory, alloc, dealloc, compile } = instance.exports;
  /** Returns { ok, code, imports, map, p5, sound } or { ok: false, message, line, column }. */
  return function py2js(python, { main = true, filename = "main.py", runtime = "./runtime.js", p5 = "./p5.js" } = {}) {
    const src = new TextEncoder().encode(python), p = alloc(src.length);
    new Uint8Array(memory.buffer, p, src.length).set(src);
    const r = compile(p, src.length, main ? 1 : 0);
    dealloc(p, src.length);
    const n = new DataView(memory.buffer).getUint32(r, true);
    const out = JSON.parse(new TextDecoder().decode(new Uint8Array(memory.buffer, r + 4, n)));
    dealloc(r, n + 4);
    if (!out.ok) return out;
    out.code = out.code.replace('"./runtime.js"', JSON.stringify(runtime));
    out.p5 = /^import \{ \$p5 \} from "\.\/p5\.js";$/m.test(out.code); // the program needs p5.js and p5.min.js
    out.sound = out.p5 && /^import "\.\/p5\.sound\.js";$/m.test(out.code); // ... and p5.sound.js and p5.sound.min.js
    if (out.p5) out.code = out.code.replace('"./p5.js"', JSON.stringify(p5)).replace('"./p5.sound.js"', JSON.stringify(p5.replace(/p5\.js$/, "p5.sound.js")));
    out.map = { version: 3, sources: [filename], sourcesContent: [python], names: [], mappings: out.mappings };
    delete out.mappings;
    return out;
  };
}
