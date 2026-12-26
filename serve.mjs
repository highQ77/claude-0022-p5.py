import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = import.meta.dirname;
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".wasm": "application/wasm", ".json": "application/json", ".map": "application/json", ".py": "text/plain; charset=utf-8" };
/** /examples/... from `examples`/examples/, everything else from web/. */
export function serve(port, examples = root) {
  const s = createServer(async (req, res) => {
    let p = path.posix.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (p.endsWith("/")) p += "index.html";
    try {
      const file = p.startsWith("/examples/") ? path.join(examples, p) : path.join(root, "web", p);
      const body = await readFile(file);
      // The editor's preview runs in a sandboxed frame with an opaque origin.
      res.writeHead(200, { "content-type": mime[path.extname(file)] ?? "application/octet-stream", "access-control-allow-origin": "*", "cache-control": "no-store" }).end(body);
    } catch { res.writeHead(404).end("not found"); }
  });
  return new Promise(ok => s.listen(port, "127.0.0.1", () => ok({ port: s.address().port, close: () => s.close() })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`http://127.0.0.1:${(await serve(+(process.env.PORT ?? 8022))).port}/`);
