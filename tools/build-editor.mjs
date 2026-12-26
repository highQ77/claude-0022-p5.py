// Bundles web/editor.src.js into web/editor.js. The compiler, the DOM data and the runtime go inside, and
// the result is a classic script: a page opened from disk (file://) may load neither modules nor data files.
import { build } from "esbuild";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const asText = { name: "text", setup(b) {
  b.onResolve({ filter: /\?text$/ }, a => ({ path: path.resolve(a.resolveDir, a.path.slice(0, -5)), namespace: "text" }));
  b.onResolve({ filter: /\?files$/ }, a => ({ path: path.resolve(a.resolveDir, a.path.slice(0, -6)), namespace: "files" })); // a folder of texts by name
  b.onResolve({ filter: /\?classic$/ }, a => ({ path: path.resolve(a.resolveDir, a.path.slice(0, -8)), namespace: "classic" })); // a module as the text of a classic script that sets $runtime
  b.onLoad({ filter: /./, namespace: "classic" }, async a => ({ contents: (await build({ entryPoints: [a.path], bundle: true, format: "iife", globalName: "$runtime", target: "es2022", charset: "utf8", write: false })).outputFiles[0].text, loader: "text", watchFiles: [a.path] }));
  b.onLoad({ filter: /./, namespace: "files" }, async a => {
    const names = (await readdir(a.path)).filter(n => n.endsWith(".py")).sort();
    return { contents: JSON.stringify(Object.fromEntries(await Promise.all(names.map(async n => [n, await readFile(path.join(a.path, n), "utf8")])))), loader: "json" };
  });
  b.onLoad({ filter: /./, namespace: "text" }, async a => ({ contents: await readFile(a.path, "utf8"), loader: "text", watchFiles: [a.path] }));
} };
const web = path.join(import.meta.dirname, "../web");
await build({
  entryPoints: [`${web}/editor.src.js`], outfile: `${web}/editor.js`, bundle: true, minify: true, format: "esm", target: "es2022",
  loader: { ".wasm": "binary" }, plugins: [asText], logLevel: "warning",
  banner: { js: '(async()=>{"use strict";' }, // the source uses top-level await
  footer: { js: '})().catch(e=>{document.getElementById("state").textContent=(document.documentElement.lang==="en"?"Could not load: ":"載入失敗：")+e.message;throw e});' },
});
