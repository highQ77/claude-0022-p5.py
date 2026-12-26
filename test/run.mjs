// 1. Every test/cases program must print the same under CPython and as compiled JavaScript.
// 2. Unsupported or wrong programs must be rejected at the right place.
// 3. The browser stubs must infer the right types and catch mistakes (Pyright).
// 4. The to-do page and the live editor must work in a real browser.
import { execFile } from "node:child_process";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import { load } from "../web/py2js.js";
import { serve } from "../serve.mjs";
import { completionTests } from "./complete.mjs";

process.chdir(path.resolve(import.meta.dirname, ".."));
const run = (cmd, ...a) => promisify(execFile)(cmd, a, { timeout: 30000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }).then(r => r.stdout, e => `EXIT ${e.code}\n${e.stdout}${e.stderr}`);
let failed = 0, passed = 0;
const check = (ok, name, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "ok   " : "FAIL "} ${name}${ok ? "" : "\n" + detail}`); };
// Nothing is written into the project: Live Server would reload the user's page for every file.
const out = path.join(tmpdir(), "py2js-test"); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
writeFileSync(`${out}/package.json`, '{ "type": "module" }'); cpSync("examples", `${out}/examples`, { recursive: true });
const py2js = await load(readFileSync("web/py2js.wasm"));

async function same(name, file) {
  const dir = `${out}/${name}`, log = await run(process.execPath, "cli.mjs", file, "-o", dir);
  if (log.startsWith("EXIT")) return check(false, name, log);
  const [py, js] = await Promise.all([run("python3", file), run(process.execPath, "--enable-source-maps", `${dir}/${path.basename(file, ".py")}.js`)]);
  const a = py.split("\n"), b = js.split("\n"), i = a.findIndex((l, i) => l !== b[i]);
  check(py === js && a.length > 2 && !py.startsWith("EXIT"), `${name}: ${a.length - 1} lines match CPython`, `line ${i + 1}\n  python: ${a[i]}\n  js:     ${b.slice(i, i + 6).join("\n          ")}`);
}

function rejects() {
  const bad = [
    ["def f(:\n  pass", 1, "SyntaxError"], ["x = 1\nprint(y)", 2, "name 'y' is not defined"], ["document.title", 1, "add `from browser import document`"], ["from browser import docment", 1, "did you mean 'document'?"], ["from browser import window, Websocket", 1, "'WebSocket'"], ["from browser import Chart", 1, "window.Chart"], ["from p5 import circel", 1, "did you mean 'circle'?"], ["import p5\np5.elipse(1)", 2, "'ellipse'"], ["from p5 import draw", 1, "define it yourself"], ["circle(1, 2, 3)", 1, "from p5 import *"], ["from p5 import *\ndef preload(): pass", 2, "loadImage"], ["from math import *", 1, "only supported for p5"], ["def f():\n    from p5 import *", 2, "module level"], ["print(lenn)", 1, "'lenn' is not defined"],
    ["class A(int, str): pass", 1, "multiple inheritance"], ["class A(list): pass", 1, "subclassing the built-in"], ["x = 1j", 1, "complex"], ["x = b'a'", 1, "bytes"],
    ["x = 12345678901234567890", 1, "too large"], ["def f(a): pass\nf(1, b=2)", 2, "unexpected keyword"], ["import math\nmath.nope(1)", 2, "math.nope"],
    ["from math import nope", 1, "math.nope"], ["from x import *", 1, "import *"], ["def f():\n  import foo", 2, "top of a module"], ["try: pass\nexcept* ValueError: pass", 1, "except*"],
    ["class A:\n  def m(): pass", 2, "self"], ["class A:\n  def m(self):\n    def g(): super().m()", 3, "super()"], ["raise", 1, "bare raise"], ["str.nope", 1, "str.nope"],
  ];
  for (const [src, line, msg] of bad) {
    const r = py2js(src);
    check(!r.ok && r.line === line && r.message.includes(msg), `rejects ${JSON.stringify(src)}`, JSON.stringify(r.ok ? r.code : r));
  }
  // The same instance must survive errors, large input and non-ASCII text.
  const big = py2js("x = '世界'\n".repeat(20000));
  check(big.ok && big.code.includes("世界"), "compiles 20,000 lines");
}
async function sourceMap() {
  const r = py2js("x = 1\n\ndef f():\n    return x.y.z\nf()\n", { filename: "trace.py" });
  writeFileSync(`${out}/trace.mjs`, `${r.code.replace("./runtime.js", pathToFileURL(path.resolve("web/runtime.js")).href)}//# sourceMappingURL=trace.mjs.map\n`);
  writeFileSync(`${out}/trace.mjs.map`, JSON.stringify(r.map));
  const log = await run(process.execPath, "--enable-source-maps", `${out}/trace.mjs`);
  check(/trace\.py:4/.test(log), "stack traces point at Python lines", log);
}

async function types() {
  const out = await run("npx", "pyright", "--outputjson"), all = JSON.parse(out.replace(/^EXIT 1\n/, "").replace(/\}[^}]*$/, "}")).generalDiagnostics;
  const where = f => all.filter(d => d.file.endsWith(f)), show = d => d.map(x => `${x.range.start.line + 1}: ${x.message.split("\n")[0]}`).join("\n");
  for (const f of ["test/types/ok.py", "test/types/p5_ok.py", "examples/todo/main.py", "examples/p5/main.py", ...readdirSync("web/samples").map(f => `/web/samples/${f}`)]) check(!where(f).length, `types: ${f} is clean`, show(where(f)));
  for (const f of ["bad.py", "p5_bad.py"]) {
  const want = readFileSync(`test/types/${f}`, "utf8").split("\n").flatMap((l, i) => l.endsWith("# !") ? [i + 1] : []), got = [...new Set(where("/" + f).map(d => d.range.start.line + 1))].sort((a, b) => a - b);
  check(want.join() === got.join(), `types: ${f}: ${want.length} mistakes reported, nothing else`, `want ${want}\ngot  ${got}`);
  }
}

const file = (page, name) => page.getByRole("button", { name: "PY" + name, exact: true }).or(page.getByRole("button", { name: "PY " + name, exact: true })).and(page.locator("#files button"));
async function browserTests() {
  const server = await serve(0, out), browser = await chromium.launch(), at = `http://127.0.0.1:${server.port}`;
  const open = async url => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" }), log = [];
    page.on("console", m => log.push(m.text())); page.on("pageerror", e => log.push("ERROR " + e));
    await page.goto(at + url); return { page, log };
  };
  const wait = async (f, ms = 8000) => { for (const end = Date.now() + ms; ;) { if (await f().catch(() => false)) return true; if (Date.now() > end) return false; await new Promise(r => setTimeout(r, 30)); } };
  async function todo() {
    const built = await run(process.execPath, "cli.mjs", "examples/todo/main.py", "-o", `${out}/examples/todo/dist`);
    if (built.startsWith("EXIT")) return check(false, "todo builds", built);
    const { page, log } = await open("/examples/todo/"), items = () => page.locator("li").allTextContents(), left = () => page.locator("#app p").textContent();
    const expect = async (name, f) => check(await wait(f), `todo: ${name}`, `items ${JSON.stringify(await items())}, ${await left()}\n${log.join("\n")}`);
    await expect("fetch with a dict of options, JSON result", async () => await page.locator("#status").textContent() === "200 py2js 2");
    await expect("dict-style iteration over a JS object", async () => log.some(l => l.startsWith("name py2js")));
    for (const t of ["買牛奶", "  寫程式 ", "   "]) { await page.fill("input", t); await page.press("input", "Enter"); }
    await expect("adds items and trims text", async () => (await items()).join() === "買牛奶刪除,寫程式刪除" && await left() === "剩下 2 / 2 項");
    await page.locator("li").first().click({ position: { x: 5, y: 10 } });
    await expect("click toggles the right item", async () => await page.locator("li.done").count() === 1 && await left() === "剩下 1 / 2 項");
    await page.locator("li button").nth(1).click();
    await expect("delete removes one item", async () => (await items()).join() === "買牛奶刪除");
    await page.fill("input", "zzz"); await page.press("input", "Escape");
    await expect("window key handler", async () => await page.inputValue("input") === "");
    await page.reload();
    await expect("survives reload through localStorage", async () => (await items()).join() === "買牛奶刪除" && await page.locator("li.done").count() === 1);
    await page.screenshot({ path: `${out}/todo.png` });
    check(!log.some(l => l.startsWith("ERROR")), "todo: no page errors", log.join("\n"));
  }
  async function editor() {
    const { page, log } = await open("/"), view = page.frameLocator("#view"), text = s => page.locator(s).textContent();
    check(await wait(async () => await view.locator("button").textContent() === "Clicked 0 times"), "editor: runs the sample", log.join("\n"));
    await view.locator("button").click(); await view.locator("button").click();
    check(await wait(async () => await view.locator("button").textContent() === "Clicked 2 times" && (await text("#log")).includes("clicked 2")), "editor: DOM events and print", await text("#log"));
    await page.screenshot({ path: `${out}/editor.png` });
    const write = async t => { await page.locator("#py .cm-content").click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.insertText(t); };
    const offered = async () => page.locator(".cm-tooltip-autocomplete li .cm-completionLabel").allTextContents();
    await write("x = 1\nprint(x +)");
    check(await wait(async () => /第 2 行/.test(await text("#state"))), "editor: shows syntax errors", await text("#state"));
    check(await wait(async () => await page.locator(".cm-lintRange-error").count() > 0), "editor: underlines the error");
    await write("print({'a': (1,)}, 2 ** 3)\n1 / 0");
    check(await wait(async () => { const t = await text("#log"); return t.includes("{'a': (1,)} 8") && t.includes("division by zero"); }), "editor: output and runtime errors", await text("#log"));
    await write("from browser import must_query\nmust_query('p', type=str)");
    check(await wait(async () => (await text("#log")).includes("no element matches 'p'")), "editor: must_query explains a miss", await text("#log"));
    await write(""); await page.keyboard.type("docum", { delay: 20 });
    check(await wait(async () => (await offered())[0] === "document"), "editor: suggests a browser global", JSON.stringify((await offered()).slice(0, 5)));
    await page.waitForTimeout(120); await page.keyboard.press("Enter"); await page.keyboard.type(".body.app", { delay: 20 });
    check(await wait(async () => (await offered()).includes("appendChild")), "editor: suggests members", JSON.stringify(await offered()));
    await page.screenshot({ path: `${out}/complete.png` });
    await page.waitForTimeout(120); await page.keyboard.press("Enter");
    check(await wait(async () => /^from browser import document\n?document\.body\.append\w*$/.test((await page.locator("#py .cm-line").allTextContents()).join("\n"))), "editor: accepting adds the import", JSON.stringify(await page.locator("#py .cm-line").allTextContents()));
    await write("from browser import document\ndocument.createElement('p')");
    await page.keyboard.press("Escape");
    const spot = await page.evaluate(() => { const w = document.createTreeWalker(document.querySelectorAll("#py .cm-line")[1], NodeFilter.SHOW_TEXT); for (let n; n = w.nextNode();) { const i = n.data.indexOf("createElement"); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + 2); r.setEnd(n, i + 3); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; } } });
    await page.mouse.move(spot[0], spot[1] - 1); await page.mouse.move(...spot);
    check(await wait(async () => (await page.locator(".hover code").textContent({ timeout: 200 })).startsWith("createElement("), 4000), "editor: hover shows the signature");
    check(!log.some(l => l.startsWith("ERROR") && !/ZeroDivisionError|LookupError/.test(l)), "editor: no page errors", log.join("\n"));
  }
  async function workbench() {
    const { page, log } = await open("/"), key = k => page.keyboard.press(k), seen = s => page.locator(s).isVisible(), names = s => page.locator(s).allInnerTexts().then(a => a.map(x => x.replace(/^PY\s*/, "").trim()).join());
    const ok = async (name, f) => check(await wait(f, 5000), `workbench: ${name}`, log.join("\n"));
    await ok("lists files", async () => await names("#files .file") === readdirSync("web/samples").filter(f => f.endsWith(".py")).sort().join());
    await page.screenshot({ path: `${out}/dark.png` });
    await file(page, "clock.py").click();
    await ok("opens a file in a tab and runs it", async () => await names("#tabs .name") === "main.py,clock.py" && /^\d\d:\d\d:\d\d$/.test(await page.frameLocator("#view").locator("h1").textContent({ timeout: 500 })));
    await file(page, "canvas.py").click();
    await ok("runs the canvas sample", async () => await page.frameLocator("#view").locator("canvas").count() === 1);
    await page.getByRole("button", { name: "關閉 canvas.py" }).click();
    await ok("closes a tab", async () => await names("#tabs .name") === "main.py,clock.py" && (await page.title()).startsWith("clock.py"));
    await key("ControlOrMeta+b"); await ok("shortcut hides the explorer", async () => !await seen("#side"));
    await key("ControlOrMeta+b"); await key("ControlOrMeta+j"); await ok("shortcut hides the panel", async () => await seen("#side") && !await seen("#panel"));
    await key("ControlOrMeta+j");
    await key("F1"); await page.keyboard.type("新增檔案"); await key("Enter"); await page.keyboard.type("main"); await key("Enter");
    await ok("refuses a duplicate name", async () => (await page.locator("#qlist").textContent()).includes("已經存在"));
    await page.locator("#q").fill("game"); await key("Enter");
    await ok("creates a file", async () => (await names("#files .file")).includes("game.py") && !await seen("#quick"));
    await key("ControlOrMeta+a"); await page.keyboard.insertText("x = 1\n\nprint(nope)\n");
    await ok("lists the problem", async () => (await page.locator("#errors").textContent()) === "1" && await page.locator("#files .err").count() === 1);
    await page.locator("#status [data-cmd=problems]").click(); await page.locator("#problems button").click();
    await ok("clicking a problem goes there", async () => (await page.locator("#pos").textContent()) === "第 3 行，第 7 欄");
    await page.screenshot({ path: `${out}/problem.png` });
    await file(page, "clock.py").click(); await file(page, "game.py").click();
    await ok("a broken file shows no other file's output", async () => await page.frameLocator("#view").locator("h1").count() === 0 && (await page.locator("#log").textContent()) === "");
    const before = await page.locator("#right").boundingBox(), s = await page.locator("#work>.sash").boundingBox();
    await page.mouse.move(s.x, s.y + 200); await page.mouse.down(); await page.mouse.move(s.x + 90, s.y + 200, { steps: 4 }); await page.mouse.up();
    await ok("dragging resizes across the preview", async () => Math.abs(before.width - (await page.locator("#right").boundingBox()).width - 90) < 4);
    await page.reload();
    await ok("files survive a reload", async () => (await names("#files .file")).includes("game.py"));
    const listed = async () => (await names("#files .file")).split(","), all = await listed(), del = n => page.getByRole("button", { name: n, exact: true }), undo = page.getByRole("button", { name: "復原" });
    await file(page, "p5_tree.py").hover(); await del("刪除 p5_tree.py").click();
    await ok("deletes one file", async () => { const n = await listed(); return n.length === all.length - 1 && !n.includes("p5_tree.py"); });
    await undo.click(); await ok("undoes it", async () => (await listed()).join() === all.join());
    await file(page, "canvas.py").click(); await file(page, "p5_flow.py").click({ modifiers: ["ControlOrMeta"] }); await file(page, "p5_paint.py").click({ modifiers: ["ControlOrMeta"] }); await page.screenshot({ path: `${out}/selected.png` }); await key("Delete");
    await ok("deletes the selected files only", async () => { const n = await listed(); return n.length === all.length - 2 && n.includes("canvas.py") && !n.includes("p5_flow.py") && !n.includes("p5_paint.py"); });
    await undo.click(); await file(page, "canvas.py").click(); await file(page, "game.py").click({ modifiers: ["Shift"] }); await file(page, "clock.py").hover(); await del("刪除選取的 3 個檔案").nth(1).click();
    await ok("deletes a range with the open file", async () => { const n = await listed(); return n.length === all.length - 3 && !n.includes("canvas.py") && !(await page.title()).startsWith("canvas.py"); });
    await undo.click(); await ok("undo opens the file again", async () => (await listed()).join() === all.join() && (await page.title()).startsWith("canvas.py"));
    await file(page, all[0]).click(); await file(page, all.at(-1)).click({ modifiers: ["Shift"] }); await key("Delete");
    const none = async () => await page.locator("#files li").count() === 0 && await seen("#empty") && !await seen("#py") && await page.title() === "p5.py" && await page.frameLocator("#view").locator("canvas").count() === 0;
    await ok("every file can be deleted", none); await page.screenshot({ path: `${out}/empty.png` }); await key("ControlOrMeta+Enter");
    await undo.click(); await ok("undo brings them all back", async () => (await listed()).join() === all.join() && !await seen("#empty"));
    await file(page, all[0]).click(); await file(page, all.at(-1)).click({ modifiers: ["Shift"] }); await key("Delete"); await page.reload(); await ok("it stays empty after a reload", none);
    await page.locator("#empty [data-cmd=new]").click(); await page.keyboard.type("fresh"); await key("Enter"); await ok("starts again from empty", async () => (await listed()).join() === "fresh.py" && await seen("#py") && (await page.title()).startsWith("fresh"));
    await ok("a new file has the imports, setup and draw, the cursor in draw", async () => (await page.locator("#py .cm-line").allTextContents()).join("|") === "from browser import document|from p5 import *||def setup():|    createCanvas(400, 300)||def draw():|    background(220)|" && await page.locator("#pos").textContent() === "第 8 行，第 20 欄" && await page.locator("#errors").textContent() === "0");
    await key("Enter"); await page.keyboard.type("circle(50, 50, 20)"); await ok("a new file draws", async () => { const b = await page.frameLocator("#view").locator("canvas:visible").boundingBox({ timeout: 500 }); return b.width === 400 && b.height === 300 && (await page.locator("#log").textContent()) === "" && await page.locator("#errors").textContent() === "0"; });
    await key("ControlOrMeta+a"); await page.keyboard.insertText("from browser import document\nfrom p5 import *\n");
    await page.keyboard.insertText("document.body.append('only dom')\n"); const t0 = Date.now(); await ok("without setup and draw it can use just the page", async () => (await page.frameLocator("#view").locator("body").innerText({ timeout: 500 })).includes("only dom") && await page.frameLocator("#view").locator("canvas:visible").count() === 0);
    await wait(() => page.evaluate(() => !document.querySelector("#stage .loading"))); check(Date.now() - t0 < 1100, "workbench: without a sketch the preview does not wait for a canvas", `${Date.now() - t0} ms`);
    await page.keyboard.insertText("b = document.createElement('button')\nb.onclick = lambda e: createCanvas(120, 80)\ndocument.body.append(b)\n"); await ok("a canvas made later, without setup, shows", async () => { await page.frameLocator("#view").locator("button").click({ timeout: 500 }); return (await page.frameLocator("#view").locator("canvas:visible").boundingBox({ timeout: 500 })).width === 120; });
    await page.getByRole("button", { name: "關閉 fresh.py" }).click(); await ok("the last tab can be closed", async () => await seen("#empty") && (await listed()).join() === "fresh.py");
    await page.evaluate(f => { localStorage["p5.py.files"] = f; }, JSON.stringify(Object.fromEntries(all.map(n => [n, readFileSync(existsSync(`web/samples/${n}`) ? `web/samples/${n}` : "web/samples/main.py", "utf8")])))); await page.reload();
    const rowsNow = () => page.locator("#files li").evaluateAll(l => l.map(x => x.dataset.item)), row = n => page.locator(`#files li[data-item="${n}"]`);
    const drag = async (a, b, drop = true) => { const p = await row(a).boundingBox(), q = typeof b === "string" ? await row(b).boundingBox() : b; await page.mouse.move(p.x + 40, p.y + 11); await page.mouse.down(); await page.mouse.move(p.x + 50, p.y + 16, { steps: 3 }); await page.mouse.move(q.x + 60, q.y + 11, { steps: 6 }); await page.waitForTimeout(50); if (drop) await page.mouse.up(); };
    const folder = async n => { await page.locator("#side [data-cmd=newFolder]").click(); await page.keyboard.type(n); await key("Enter"); };
    await folder("tools"); await folder("games/old"); await ok("makes folders", async () => { const n = await rowsNow(); return n.slice(0, 3).join() === "games/,games/old/,tools/"; });
    await folder("tools"); await ok("refuses a duplicate folder", async () => (await page.locator("#qlist").textContent()).includes("已經存在")); await key("Escape");
    await file(page, "main.py").click(); await page.frameLocator("#view").locator("button").waitFor(); await drag("main.py", "tools/", false); await page.screenshot({ path: `${out}/moving.png` }); await page.mouse.up();
    await ok("dragging moves the open file and keeps it open", async () => (await rowsNow()).includes("tools/main.py") && !(await rowsNow()).includes("main.py") && (await page.title()).startsWith("tools/main.py"));
    await row("clock.py").locator(".file").click({ modifiers: ["ControlOrMeta"] }); await row("canvas.py").locator(".file").click({ modifiers: ["ControlOrMeta"] }); await drag("clock.py", "games/old/");
    await ok("moves the selected files together", async () => { const n = await rowsNow(); return n.includes("games/old/clock.py") && n.includes("games/old/canvas.py"); });
    await drag("games/old/", "tools/main.py"); await ok("moves a folder with its files", async () => { const n = await rowsNow(); return n.includes("tools/old/clock.py") && n.includes("games/") && !n.includes("games/old/"); });
    await drag("tools/", "tools/old/"); await ok("a folder does not go into itself", async () => (await rowsNow()).includes("tools/old/clock.py"));
    await page.getByRole("button", { name: "復原" }).click(); await ok("undoes a move", async () => { const n = await rowsNow(); return n.includes("games/old/clock.py") && !n.includes("tools/old/"); });
    await page.reload(); await ok("folders survive a reload, also empty ones", async () => { const n = await rowsNow(); return n.includes("tools/main.py") && n.includes("games/old/canvas.py"); });
    const area = await page.locator("#side").boundingBox(); await drag("tools/main.py", { x: area.x, y: area.y + area.height - 40 });
    await ok("moves back to the top and leaves the folder", async () => { const n = await rowsNow(); return n.includes("main.py") && n.includes("tools/"); });
    await page.keyboard.press("F1"); await page.keyboard.type("新增檔案"); await key("Enter"); await page.keyboard.type("tools/main"); await key("Enter"); await ok("adds a file in a folder", async () => (await page.title()).startsWith("tools/main.py"));
    await drag("main.py", "tools/"); await ok("asks before replacing", async () => await page.locator("#qlist li").count() === 3); await key("Enter"); await ok("keeps both", async () => { const n = await rowsNow(); return n.includes("tools/main.py") && n.includes("tools/main_2.py"); });
    await drag("tools/main_2.py", "games/", false); await key("Escape"); await page.mouse.up(); await ok("Escape cancels a drag", async () => (await rowsNow()).includes("tools/main_2.py"));
    await key("F1"); await page.keyboard.type("移動到"); await key("Enter"); await key("Enter"); await ok("the command moves the open file to the top", async () => (await rowsNow()).includes("main.py"));
    await page.getByRole("button", { name: "刪除資料夾 tools/", exact: true }).click(); await page.keyboard.type("tools"); await key("Enter"); await ok("deletes a folder", async () => !(await rowsNow()).some(n => n.startsWith("tools/")));
    await page.evaluate(() => localStorage.removeItem("p5.py.folders"));
    await page.evaluate(f => { localStorage["p5.py.files"] = f; }, JSON.stringify(Object.fromEntries(all.map(n => [n, readFileSync(existsSync(`web/samples/${n}`) ? `web/samples/${n}` : "web/samples/main.py", "utf8")])))); await page.reload();
    { const inDir = async () => (await rowsNow()).filter(n => n.startsWith("samples/")), wanted = readdirSync("web/samples").filter(f => f.endsWith(".py")).sort(), load = page.locator("#side [data-cmd=samples]"), said = () => page.locator("#note").innerText(), top = async () => (await rowsNow()).filter(n => !n.startsWith("samples/")).join();
      const was = await top(), tab = await page.title(); await load.click(); await ok("a button loads the samples into their folder", async () => (await inDir()).slice(1).sort().join() === wanted.map(n => "samples/" + n).sort().join() && (await said()).includes(`已載入 ${wanted.length} 個範例`)); check(await top() === was && await page.title() === tab, "workbench: the user's own files stay");
      await load.click(); await ok("loading again changes nothing", async () => (await said()).includes("已經在 samples"));
      await row("samples/p5_tree.py").locator(".file").click(); await page.locator("#py .cm-content").click(); await key("ControlOrMeta+Home"); await page.keyboard.type("# mine"); await row("samples/clock.py").hover(); await del("刪除 samples/clock.py").click(); await ok("deletes a sample", async () => !(await inDir()).includes("samples/clock.py"));
      await load.click(); await ok("brings back only what is missing", async () => (await said()).includes("已載入 1 個範例") && (await page.locator("#py .cm-line").first().innerText()).startsWith("# mine")); await page.reload(); await ok("samples stay after a reload", async () => (await inDir()).length === wanted.length + 1); }
    await row("main.py").locator(".file").click();
    await page.evaluate(() => { localStorage["py2js.files"] = '{"old.py":""}'; localStorage["py2js.theme"] = "light"; localStorage["py2jsother"] = localStorage["mine"] = "1"; }); const kept = await names("#files .file"); await page.reload();
    await ok("clears what the old name stored, and nothing else", async () => await names("#files .file") === kept && await page.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith("py2js.")) && localStorage["mine"] === "1" && localStorage["py2jsother"] === "1"));
    const theme = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.querySelector(".cm-editor")).backgroundColor].join()), was = await theme();
    const inside = () => page.frameLocator("#view").locator("html").evaluate(e => getComputedStyle(e).backgroundColor), editorColor = () => page.evaluate(() => getComputedStyle(document.querySelector(".cm-editor")).backgroundColor);
    await page.frameLocator("#view").locator("button").click(); await ok("the preview has the theme's background", async () => await inside() === await editorColor());
    await page.locator("#activity [data-cmd=theme]").click(); await ok("offers seven themes", async () => await page.locator("#qlist .theme").count() === 7);
    const shown = new Set([await theme()]); for (let i = 0; i < 6; i++) { await key("ArrowDown"); shown.add(await theme()); } check(shown.size === 7, "workbench: each theme shows as it is reached", [...shown].join(" "));
    await page.evaluate(() => { const q = document.getElementById("q"), press = k => q.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); document.querySelector("#tabs [data-cmd=run], .tabs [data-cmd=run]").click(); press("ArrowUp"); }); // a theme change while the preview loads
    await wait(() => page.evaluate(() => document.getElementById("stage").children.length === 1)); await ok("a theme chosen while the preview loads reaches it", async () => await inside() === await editorColor());
    await key("Escape"); await ok("Escape keeps the theme", async () => await theme() === was); await page.frameLocator("#view").locator("button").click(); // counted below
    await page.locator("#activity [data-cmd=theme]").click(); await page.locator("#qlist .theme", { hasText: "宣紙" }).click(); check((await theme()).startsWith("paper"), "workbench: a click picks a theme", await theme());
    await ok("the preview changes theme without restarting", async () => await inside() === await editorColor() && (await page.frameLocator("#view").locator("button").textContent()) === "Clicked 1 times");
    await ok("switches theme", async () => { const now = (await theme()).split(","), old = was.split(","); return now[0] !== old[0] && now.slice(1).join() !== old.slice(1).join(); });
    await page.screenshot({ path: `${out}/light.png` }); await page.reload(); await ok("the theme is remembered", async () => (await theme()).startsWith("paper"));
    await page.setViewportSize({ width: 390, height: 780 }); await page.reload(); await page.waitForTimeout(300);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "workbench: fits a phone"); check(!await seen("#side") && (await page.locator("#py").boundingBox()).height > 150, "workbench: the code is visible on a phone"); await page.screenshot({ path: `${out}/phone.png` });
    check(!log.some(l => l.startsWith("ERROR")), "workbench: no page errors", log.join("\n"));
  }
  async function p5(browser, name, url) { // the p5 sample and the parts of the binding that need a browser
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), log = [], outside = [];
    page.on("console", m => log.push(m.text())); page.on("pageerror", e => log.push("ERROR " + e.message)); page.on("request", r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(at)) outside.push(r.url()); });
    const view = page.frameLocator("#view"), text = () => page.locator("#log").innerText();
    const write = async t => { await page.locator("#py .cm-content").click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.insertText(t); };
    await page.goto(url); await file(page, "p5_balls.py").click();
    const canvas = view.locator("canvas:visible");
    check(await wait(async () => { const b = await canvas.boundingBox({ timeout: 500 }); return b.width === 400 && b.height === 300; }, 8000), `p5 (${name}): the sample draws a canvas`, log.join("\n"));
    const a = await canvas.screenshot(); check(await wait(async () => !a.equals(await canvas.screenshot())), `p5 (${name}): it is animated`); await page.screenshot({ path: `${out}/p5-${name}.png` });
    check(!log.some(l => /error/i.test(l)), `p5 (${name}): no errors`, log.join("\n"));
    await write(readFileSync("test/p5/sketch.py", "utf8"));
    check(await wait(async () => (await text()).includes("ready"), 8000), `p5 (${name}): setup is awaited`, await text());
    await canvas.click({ position: { x: 30, y: 40 } }); await page.keyboard.press("a");
    check(await wait(async () => (await text()).includes("key a")), `p5 (${name}): mouse and keyboard events`, await text());
    const want = readFileSync("test/p5/expected.txt", "utf8").trim(), got = (await text()).trim().replaceAll("\u00a0", " ");
    check(got === want, `p5 (${name}): values and functions`, got); check(!outside.length, `p5 (${name}): loads nothing from other sites`, outside.join("\n")); await page.close();
  }
  async function sound(browser, name, url) { // p5.sound: a click starts an oscillator, which FFT and Amplitude must hear
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), log = [], text = async () => (await page.locator("#log").innerText()).replace(/^mic (not )?open\n?/m, "").trim();
    page.on("pageerror", e => log.push("ERROR " + e.message));
    await page.goto(url); await page.locator("#py .cm-content").click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.insertText(readFileSync("test/p5/sound.py", "utf8"));
    await wait(async () => (await text()).includes("ready"));
    await page.frameLocator("#view").locator("canvas:visible").click();
    await wait(async () => (await text()).includes("ended"));
    const got = await text(), want = readFileSync("test/p5/sound.txt", "utf8").trim();
    check(got === want && !log.length, `p5.sound (${name}): sounds play and are heard`, got + "\n" + log.join("\n")); await page.close();
  }
  async function p5Page() { // compiled by the command line, with the library next to it
    const built = await run(process.execPath, "cli.mjs", "examples/p5/main.py", "-o", `${out}/examples/p5/dist`);
    if (built.startsWith("EXIT")) return check(false, "p5 example builds", built);
    check(!existsSync(`${out}/examples/p5/dist/p5.sound.js`), "p5: the sound library is left out when not used");
    const page = await browser.newPage(), log = [], outside = [];
    page.on("console", m => log.push(m.text())); page.on("pageerror", e => log.push("ERROR " + e)); page.on("request", r => { if (!r.url().startsWith(at) && /^http/.test(r.url())) outside.push(r.url()); });
    await page.goto(at + "/examples/p5/");
    check(await wait(async () => (await page.locator("canvas:visible").boundingBox({ timeout: 500 })).width === 400, 8000) && !log.length, "p5: the command line example runs", log.join("\n"));
    check(!outside.length, "p5: loads nothing from other sites", outside.join("\n"));
    check(await page.evaluate(() => /native code/.test(fetch.toString())), "p5: fetch is left as it was");
  }
  async function samples() { // every p5 sample draws something and reports no error
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), log = [];
    page.on("console", m => log.push(m.text())); page.on("pageerror", e => log.push("ERROR " + e.message));
    await page.goto(at + "/");
    for (const f of readdirSync("web/samples").filter(f => f.startsWith("p5_"))) {
      log.length = 0; await file(page, f).click();
      const canvas = page.frameLocator("#view").locator("canvas:visible");
      const drawn = await wait(async () => { await canvas.click({ position: { x: 150, y: 100 }, timeout: 3000 }); return true; }, 12000); // 3D is drawn in software here, slowly while other tests run
      const b = await canvas.boundingBox().catch(() => null);
      if (b) { await page.mouse.move(b.x + 60, b.y + 150); await page.mouse.down(); await page.mouse.move(b.x + 200, b.y + 90, { steps: 12 }); await page.mouse.up(); }
      await page.keyboard.press("ArrowDown"); await page.keyboard.press("Space"); await page.keyboard.down("d"); await page.waitForTimeout(600);
      await page.locator("#view").screenshot({ path: `${out}/sample-${f}.png` });
      // "GL Driver Message" is about the test machine's software rendering
      await page.keyboard.up("d");
      const bad = log.filter(l => !/GL Driver Message|AudioContext was not allowed to start/.test(l)); check(drawn && !bad.length, `sample ${f} runs`, [await page.locator("#state").textContent(), ...bad].join("\n"));
    }
    // Switching files, also faster than they load, must never leave the preview without a finished frame.
    const gaps = await page.evaluate(async () => {
      let on = true, gaps = 0; const stage = document.getElementById("stage"), look = () => { if (![...stage.children].some(f => !f.classList.contains("loading"))) gaps++; if (on) requestAnimationFrame(look); }; look();
      for (const [b, ms] of [["p5_flow.py", 350], ["p5_snake.py", 350], ["main.py", 5], ["p5_balls.py", 5], ["clock.py", 5], ["p5_3d.py", 350]]) { [...document.querySelectorAll("#files button")].find(x => x.textContent.endsWith("PY" + b)).click(); await new Promise(r => setTimeout(r, ms)); }
      await new Promise(r => setTimeout(r, 1600)); on = false; return [gaps, stage.children.length, stage.querySelectorAll(".loading").length, stage.children[0].id].join();
    });
    check(gaps === "0,1,0,view", "switching files does not blank the preview", gaps);
    await page.close();
  }
  async function importing(browser, name, url) { // pick files, pick a folder, drop a folder
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), log = []; page.on("pageerror", e => log.push(e.message));
    const dir = `${out}/import-${name}/proj`, ok = async (what, f) => check(await wait(f, 5000), `import (${name}): ${what}`, log.join("\n")), note = () => page.locator("#note").innerText(), logged = () => page.locator("#log").innerText();
    const put = (f, s) => { mkdirSync(path.dirname(`${dir}/${f}`), { recursive: true }); writeFileSync(`${dir}/${f}`, s); };
    put("main.py", "from lib.util import twice\nimport lib\nprint('sum', twice(21), lib.NAME)\n"); put("lib/__init__.py", "NAME = '套件'\n"); put("lib/util.py", "import config\ndef twice(x):\n    return x * config.FACTOR\n"); put("config.py", "FACTOR = 2\r\n");
    put("bad.py", "import numpy\nx = 1j\n"); put("big5.py", Buffer.from([0x23, 0xa4, 0xa4, 0x0a])); put("notes.txt", "x"); put("venv/lib/skip.py", "x = 1\n"); put(".git/skip.py", "x = 1\n");
    for (let i = 0; i < 120; i++) put(`many/s${i}.py`, `print(${i})\n`);
    const choose = async (button, files) => { const [c] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: button }).click()]); await c.setFiles(files); };
    await page.goto(url);
    await choose("匯入檔案", [`${dir}/config.py`, `${dir}/bad.py`]);
    await ok("several files at once", async () => (await note()).includes("已匯入 2 個檔案") && await page.locator("#files .err").innerText().then(t => t.includes("bad.py")));
    await page.locator("#note button").click(); await choose("匯入檔案", [`${dir}/config.py`, `${dir}/bad.py`]);
    await ok("the same files again", async () => (await note()).includes("已匯入 2 個檔案"));
    await choose("匯入資料夾", dir);
    await ok("a folder, without venv and other files", async () => { const n = await note(); return n.includes("已匯入 125 個檔案") && n.includes("proj/big5.py") && await page.locator("#files .dir").count() === 3; });
    await ok("scripts import each other and packages", async () => (await logged()).trim() === "sum 42 套件");
    await page.screenshot({ path: `${out}/import-${name}.png` });
    await file(page, "util.py").click(); await page.locator("#py .cm-content").click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.insertText("import config\nimport nothere\ntwice = 1\n");
    await ok("a missing module is a problem at its line", async () => /No module named 'nothere'.*第 2 行，第 8 欄/s.test(await page.locator("#problems").textContent()));
    await page.locator("#tabs .name").filter({ hasText: "main.py" }).last().click(); await page.locator("#status [data-cmd=problems]").click(); await page.locator("#problems button").click();
    await page.screenshot({ path: `${out}/import-problem.png` });
    await ok("a problem in an imported file opens it", async () => (await page.title()).startsWith("proj/lib/util.py") && (await page.locator("#pos").textContent()).startsWith("第 2 行"));
    put("main.py", "print('new')\n"); rmSync(`${dir}/big5.py`);
    const box = await page.locator("#right").boundingBox(), cdp = await page.context().newCDPSession(page), data = { items: [], files: [dir], dragOperationsMask: 1 };
    for (const type of ["dragEnter", "dragOver", "drop"]) await cdp.send("Input.dispatchDragEvent", { type, x: type === "dragEnter" ? 700 : box.x + 100, y: 300, data });
    await ok("dropping a folder asks about changed files", async () => await page.locator("#qlist li").count() === 3 && await page.locator("#drop").isHidden() && (await page.locator("#q").getAttribute("placeholder")).startsWith("2 個檔案"));
    await page.keyboard.press("Enter");
    await ok("both versions are kept", async () => (await names2()).includes("main_2.py") && (await names2()).includes("util_2.py") && (await names2()).includes("util.py"));
    async function names2() { return (await page.locator("#files button:not(.x)").allInnerTexts()).map(t => t.replace(/^PY\s*/, "").trim()); }
    put("one.py", "print('one')\n"); put("two.py", "print('two')\n");
    const drag = type => cdp.send("Input.dispatchDragEvent", { type, x: box.x + 100, y: 300, data: { ...data, files: [`${dir}/one.py`, `${dir}/two.py`] } });
    await drag("dragEnter"); await ok("dragging over the preview shows where to drop", async () => { await drag("dragOver"); return page.locator("#drop").isVisible(); }); await drag("dragOver"); await drag("drop");
    await ok("files dropped straight on the preview open and run", async () => { const t = (await page.locator("#tabs .name").allInnerTexts()).join(); return t.includes("one.py") && t.includes("two.py") && (await page.title()).startsWith("one.py") && (await logged()).trim() === "one"; });
    mkdirSync(`${dir}/../dropdir/venv`, { recursive: true }); writeFileSync(`${dir}/../dropdir/inside.py`, "print('inside')\n"); writeFileSync(`${dir}/../dropdir/venv/no.py`, "");
    await wait(() => page.evaluate(() => document.getElementById("stage").children.length === 1)); await page.waitForTimeout(300); // while the preview is being replaced, the page itself gets the drag
    for (const type of ["dragEnter", "dragOver", "dragOver", "drop"]) { await cdp.send("Input.dispatchDragEvent", { type, x: box.x + 100, y: 300, data: { ...data, files: [path.resolve(dir, "../dropdir")] } }); await page.waitForTimeout(100); }
    await ok("a folder dropped straight on the preview says where to drop it", async () => (await note()).includes("請把它拖到左邊") && (await page.title()).startsWith("one.py") && await page.locator("#drop").isHidden());
    await page.reload(); await ok("imported files survive a reload", async () => (await names2()).includes("s119.py"));
    await page.locator("#files .dir[title='proj/']").click(); await ok("folders collapse", async () => !(await names2()).includes("s119.py"));
    await page.getByRole("button", { name: "刪除資料夾 proj/", exact: true }).click(); await page.keyboard.insertText("proj"); await page.keyboard.press("Enter");
    await ok("a folder can be deleted", async () => await page.locator("#files .dir").count() === 0 && (await names2()).includes("config.py"));
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; }); await choose("匯入檔案", [`${dir}/lib/util.py`]);
    await ok("says when storage is full", async () => (await note()).includes("儲存空間不足"));
    check(!log.length, `import (${name}): no page errors`, log.join("\n")); await page.close();
  }
  async function saving(browser, name, url) { // one file, the selected ones, a folder, everything
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }), log = []; page.on("pageerror", e => log.push(e.message));
    const tree = { "main.py": "print('主程式 😀')\n", "b.py": "b = 2\n", "工具/a.py": "a = 1\n", "工具/內/deep.py": "", "c.py": "c = 3\n" };
    await page.goto(url); await page.evaluate(([t, s]) => { localStorage["p5.py.files"] = JSON.stringify(t); localStorage["p5.py.folders"] = '["empty/","工具/空/"]'; }, [tree, readdirSync("web/samples")]); await page.reload();
    const get = async f => { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }), f()]), to = `${out}/save-${name}-${d.suggestedFilename()}`; await d.saveAs(to); return [d.suggestedFilename(), to]; };
    const entries = async file => JSON.parse(await run("python3", "-c", "import zipfile,json,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps({n: z.read(n).decode() for n in z.namelist()}))", file));
    const same = (got, want, what, detail) => check(JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(want).sort()), `save (${name}): ${what}`, JSON.stringify(got));
    const row = n => page.locator(`#files li[data-item="${n}"]`), dl = n => async () => { await row(n).hover(); await row(n).locator(".dl").click(); };
    let [n, f] = await get(() => page.keyboard.press("ControlOrMeta+s")); check(n === "main.py" && readFileSync(f, "utf8") === tree["main.py"], `save (${name}): the shortcut saves the open file`, n);
    [n, f] = await get(dl("工具/a.py")); check(n === "a.py" && readFileSync(f, "utf8") === "a = 1\n", `save (${name}): one file`, n);
    await row("b.py").locator(".file").click({ modifiers: ["ControlOrMeta"] }); await row("工具/a.py").locator(".file").click({ modifiers: ["ControlOrMeta"] }); await row("b.py").hover(); await page.screenshot({ path: `${out}/save-${name}.png` });
    [n, f] = await get(dl("b.py")); same(await entries(f), { "b.py": tree["b.py"], "工具/a.py": tree["工具/a.py"] }, "the selected files"); check(n === "scripts.zip", `save (${name}): name of the selection`, n);
    [n, f] = await get(dl("工具/")); same(await entries(f), { "工具/a.py": "a = 1\n", "工具/內/deep.py": "", "工具/空/": "" }, "a folder"); check(n === "工具.zip", `save (${name}): name of the folder`, n);
    [n, f] = await get(dl("工具/內/")); same(await entries(f), { "內/deep.py": "" }, "a folder in a folder");
    [n, f] = await get(() => page.getByRole("button", { name: "打包下載全部檔案" }).click()); same(await entries(f), { ...tree, "工具/空/": "", "empty/": "" }, "everything"); check(n === "p5.py.zip", `save (${name}): name of everything`, n);
    // the same from the right-click menus
    const items = () => page.locator("#menu button").allInnerTexts(), pick = t => page.locator("#menu button", { hasText: t }).click(), right = n => row(n).locator("button").first().click({ button: "right" }), rows = () => page.locator("#files li").evaluateAll(l => l.map(x => x.dataset.item)), ok = async (what, f) => check(await wait(f, 5000), `menu (${name}): ${what}`, [...await rows(), ...log].join("\n"));
    await right("b.py"); await ok("on selected files", async () => (await items()).join() === "打包下載 2 個檔案 (.zip),移動到資料夾…,刪除 2 個檔案"); [n, f] = await get(() => pick("打包下載")); same(await entries(f), { "b.py": tree["b.py"], "工具/a.py": tree["工具/a.py"] }, "the selected files from the menu");
    await right("工具/"); await page.screenshot({ path: `${out}/menu-${name}.png` }); [n, f] = await get(() => pick("打包下載資料夾")); check(n === "工具.zip", `menu (${name}): packs a folder`, n);
    const side = await page.locator("#side").boundingBox(); await page.mouse.click(side.x + 100, side.y + side.height - 30, { button: "right" }); [n, f] = await get(() => pick("打包下載全部")); check(n === "p5.py.zip", `menu (${name}): packs everything from the empty space`, n);
    await right("c.py"); [n, f] = await get(() => pick("下載 (.py)")); check(n === "c.py", `menu (${name}): downloads one file`, n);
    await right("c.py"); await pick("重新命名"); await page.keyboard.type("renamed"); await page.keyboard.press("Enter"); await ok("renames a file", async () => (await rows()).includes("renamed.py") && !(await rows()).includes("c.py"));
    await right("工具/"); await pick("重新命名"); await page.keyboard.insertText("lib"); await page.keyboard.press("Enter"); await ok("renames a folder with everything in it", async () => { const r = await rows(); return r.includes("lib/內/deep.py") && r.includes("lib/空/") && !r.some(x => x.startsWith("工具")); });
    await page.getByRole("button", { name: "復原" }).click(); await ok("undoes a rename", async () => (await rows()).includes("工具/空/") && !(await rows()).some(x => x.startsWith("lib")));
    await right("empty/"); await pick("在此新增檔案"); await page.keyboard.type("made"); await page.keyboard.press("Enter"); await ok("adds a file in the folder", async () => (await page.title()).startsWith("empty/made.py"));
    await right("empty/"); await pick("移動到"); await ok("offers every other folder but not itself", async () => (await page.locator("#qlist li").allInnerTexts()).join() === "工具,工具/內,工具/空"); await page.keyboard.press("Enter"); await ok("moves a folder", async () => (await rows()).includes("工具/empty/made.py"));
    await right("renamed.py"); await page.keyboard.press("Escape"); await ok("Escape closes it", async () => await page.locator("#menu").isHidden()); await right("renamed.py"); await page.keyboard.press("ArrowUp"); await page.keyboard.press("Enter"); await ok("works from the keyboard; the last item deletes", async () => !(await rows()).includes("renamed.py"));
    await right("b.py"); await pick("開啟"); await page.locator("#tabs .tab").first().click({ button: "right" }); await pick("關閉其他"); await ok("closes the other tabs", async () => await page.locator("#tabs .tab").count() === 1);
    await page.locator("#tabs .tab").click({ button: "right" }); await page.locator("#py").click(); await ok("a click elsewhere closes it", async () => await page.locator("#menu").isHidden());
    [n, f] = await get(() => page.getByRole("button", { name: "打包下載全部檔案" }).click());
    check(/No errors/.test(await run("unzip", "-t", f)), `save (${name}): unzip accepts it`); check(!log.length, `save (${name}): no page errors`, log.join("\n")); await page.close();
  }
  const SAMPLES = Object.fromEntries(readdirSync("web/samples").filter(f => f.endsWith(".py")).map(f => [f, readFileSync(`web/samples/${f}`, "utf8")]));
  /** The other tests use the Chinese page; the default is English. */
  function inChinese(browser) {
    const open = browser.newPage.bind(browser);
    browser.newPage = async o => { // through the button: an init script that touches localStorage makes Chrome lose what was stored just before a reload
      const page = await open(o), goto = page.goto.bind(page);
      let seeded = false; // the tests need many files: the samples, at the top
      page.goto = async (...a) => { const r = await goto(...a); if (!seeded && await page.locator("#activity").count()) { seeded = true; await page.evaluate(f => { localStorage["p5.py.files"] = JSON.stringify(f); }, SAMPLES); await page.reload(); } await page.evaluate(() => { if (document.documentElement.lang === "en") document.querySelector("#activity [data-cmd=language]")?.click(); }); return r; }; return page;
    };
    return open;
  }
  async function language(open, url) {
    const page = await open({ viewport: { width: 1280, height: 800 }, locale: "zh-TW" }), log = [], ok = async (n, f) => check(await wait(f), `language: ${n}`, log.join("\n") + await page.locator("body").innerText()); page.on("pageerror", e => log.push(e.message));
    const cmd = c => page.locator(`#activity [data-cmd=${c}]`), key = k => page.keyboard.press(k), row = n => page.locator(`#files .${n.endsWith("/") ? "dir" : "file"}[title="${n}"]`);
    const program = "from browser import document\nb = document.createElement('button')\nn = 0\ndef hit(e):\n    global n\n    n += 1\n    b.textContent = str(n)\nb.addEventListener('click', hit)\nb.textContent = '0'\ndocument.body.append(b)\n";
    await page.goto(url); await page.evaluate(([p, s]) => { localStorage["p5.py.files"] = JSON.stringify({ "main.py": p, "b.py": "b = 1\n", "lib/c.py": "x = = 1\n" }); }, [program, readdirSync("web/samples")]); await page.reload();
    { const old = readFileSync("web/samples/p5_tree.py", "utf8").replace(/^#.*/, "# 分形樹：函式呼叫自己。左右移動滑鼠改變角度。"); // a sample from before its comments were in English
      const old2 = readFileSync("web/samples/main.py", "utf8").replace("Clicked {self.count} times", "按了 {self.count} 次");
      const at = await open(); await at.goto(url); await at.evaluate(([o, m]) => { const f = JSON.parse(localStorage["p5.py.files"] ?? "{}"); f["p5_tree.py"] = o; f["p5_3d.py"] = "# 我的\n"; f["main.py"] = m; localStorage["p5.py.files"] = JSON.stringify(f); }, [old, old2]); await at.reload();
      const first = async n => { await at.locator(`#files .file[title="${n}"]`).click(); return at.locator("#py .cm-line").first().innerText(); };
      const a = await first("p5_tree.py"), b = await first("p5_3d.py"); await first("main.py"); check((await at.locator("#py .cm-content").innerText()).includes("Clicked {self.count} times"), "language: the main sample is updated"); check(a.startsWith("# Fractal tree") && b === "# 我的", "language: unedited old samples are updated, edited ones kept", a + b); await at.close(); }
    /** Chinese in any text, label, tip or hint, other than the way to switch to Chinese. */
    const chinese = () => page.evaluate(() => { const all = []; for (const e of document.querySelectorAll("html,body *:not(script,style)")) { if (e.closest("[data-cmd=language]")) continue; for (const a of ["title", "aria-label", "aria-description", "placeholder"]) all.push(e.getAttribute(a) ?? ""); for (const c of e.childNodes) if (c.nodeType === 3) all.push(c.data); } return all.filter(t => /\p{Script=Han}/u.test(t) && !t.includes("(中文)")); });
    const seen = [], look = async () => { seen.push(...await chinese()); }, b = page.frameLocator("#view").locator("button");
    { const first = await open(); await first.goto(url); check(await wait(async () => (await first.locator("#files .file").allInnerTexts()).join().includes("main.py") && await first.locator("#files .file").count() === 1), "language: a first visit has only main.py"); await first.locator("#files .file").hover(); await first.getByRole("button", { name: "Delete main.py", exact: true }).click(); await first.locator("#empty [data-cmd=samples]").click(); check(await wait(async () => (await first.title()).startsWith("samples/main.py") && await first.locator("#files .file").count() === Object.keys(SAMPLES).length), "language: the empty page can load the samples"); await first.close(); }
    await ok("English at first, even in a Chinese browser", async () => await page.locator("#side h2").innerText() === "Explorer" && (await page.locator("#state").innerText()).startsWith("Compiled in") && await page.evaluate(() => document.documentElement.lang) === "en"); await look();
    await key("F1"); await look(); check((await page.locator("#qlist li").count()) > 20, "language: commands are listed"); await key("Escape");
    for (const n of ["main.py", "lib/"]) { await row(n).click({ button: "right" }); await look(); await page.screenshot({ path: `${out}/english-menu.png` }); await key("Escape"); }
    await page.locator("#tabs .tab").first().click({ button: "right" }); await look(); await key("Escape");
    for (const c of ["theme", "palette"]) { await cmd(c).click(); await look(); await key("Escape"); }
    for (const c of ["new", "newFolder"]) { await page.locator(`#side [data-cmd=${c}]`).click(); await page.keyboard.type("?"); await key("Enter"); await look(); await key("Escape"); }
    await row("lib/c.py").click(); await page.locator("#t-problems").click(); await look(); await ok("a problem, in English", async () => /Ln 1, Col 5/.test(await page.locator("#problems").innerText()) && (await page.locator("#state").innerText()).startsWith("Line 1: "));
    await cmd("language").click(); await ok("the problem changes language", async () => /第 1 行，第 5 欄/.test(await page.locator("#problems").innerText()) && (await page.locator("#state").innerText()).startsWith("第 1 行：")); await cmd("language").click();
    await row("b.py").hover(); await page.getByRole("button", { name: "Delete b.py", exact: true }).click(); await look(); await ok("a notification, in English", async () => (await page.locator("#note").innerText()).startsWith("Deleted b.py."));
    check(!seen.length, "language: no Chinese is left in the English page", [...new Set(seen)].join("\n"));
    await row("main.py").click(); await wait(async () => await b.innerText() === "0"); await b.click(); await b.click();
    await page.locator("#py .cm-content").click(); await page.keyboard.press("ControlOrMeta+End"); await page.keyboard.type("# x"); await wait(async () => await b.innerText() === "0"); await page.waitForTimeout(200); await b.click();
    await cmd("language").click(); await ok("switches to Chinese", async () => await page.locator("#side h2").innerText() === "檔案總管" && (await page.locator("#state").innerText()).startsWith("編譯") && (await page.locator("#pos").innerText()).startsWith("第 ") && (await page.locator("#t-log").innerText()) === "主控台");
    check(await b.innerText() === "1", "language: the program is not restarted", await b.innerText()); await page.locator("#py .cm-content").click(); await key("ControlOrMeta+f"); await ok("the search panel is in Chinese", async () => await page.locator(".cm-search [name=search]").getAttribute("placeholder") === "尋找"); await key("Escape");
    await key("ControlOrMeta+z"); await ok("undo still works after switching", async () => !(await page.locator("#py .cm-content").innerText()).includes("# x"));
    await page.reload(); await ok("the language is remembered", async () => await page.locator("#side h2").innerText() === "檔案總管"); await cmd("language").click(); await ok("and back to English", async () => await page.locator("#side h2").innerText() === "Explorer");
    check(!log.length, "language: no page errors", log.join("\n")); await page.close();
  }
  async function fullScreen(open, name, url) {
    const page = await open({ viewport: { width: 1200, height: 800 } }), log = [], frame = page.frameLocator("#view"), at = () => frame.locator("canvas").first().evaluate(c => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
    page.on("pageerror", e => log.push(e.message)); const ok = async (n, f) => check(await wait(f), `full screen (${name}): ${n}`, JSON.stringify(await at().catch(String)) + log.join("\n"));
    const program = (w, h, more = "") => `from p5 import *\ndef setup():\n    createCanvas(${w}, ${h})\n    print("began")\n${more}def draw():\n    background(0, 120, 90)\n    circle(mouseX, mouseY, 20)\ndef mousePressed():\n    print("at", round(mouseX), round(mouseY))\ndef keyPressed():\n    print("key", key)\n`;
    await page.goto(url); await page.evaluate(([f, s]) => { localStorage["p5.py.files"] = JSON.stringify(f); }, [{ "main.py": program(400, 300), "wide.py": program(600, 100), "controls.py": program(400, 300, "    createSlider(0, 9, 5)\n    createButton('Go')\n"), "own.py": program("windowWidth", "windowHeight") + "def windowResized():\n    resizeCanvas(windowWidth, windowHeight)\n" }, readdirSync("web/samples")]); await page.reload();
    const file = n => page.locator(`#files .file[title="${n}"]`).click(), button = page.locator("#out .tabs [data-cmd=full]"), size = () => page.evaluate(() => [innerWidth, innerHeight]), text = () => page.locator("#log").innerText();
    await ok("starts at its own size", async () => (await at())[2] === 400); await wait(async () => (await text()).includes("began")); const before = await at();
    await button.click(); const fits = async (w, h) => { const [W, H] = await size(), [x, y, cw, ch] = await at(), s = Math.min(W / w, H / h); return Math.abs(cw - w * s) < 2 && Math.abs(ch - h * s) < 2 && Math.abs(x - (W - cw) / 2) < 2 && Math.abs(y - (H - ch) / 2) < 2; };
    await ok("the canvas is as large as fits, in the middle", () => fits(400, 300)); await page.screenshot({ path: `${out}/full-${name}.png` });
    const colors = async () => [await page.locator("#out").evaluate(e => getComputedStyle(e).backgroundColor), await frame.locator("html").evaluate(e => getComputedStyle(e).backgroundColor)].join(); await ok("black around the canvas, also in a light theme", async () => await page.evaluate(() => document.documentElement.dataset.theme) === "daylight" && await colors() === "rgb(0, 0, 0),rgb(0, 0, 0)");
    const shot = (await page.screenshot()).toString("base64"), edges = await page.evaluate(async s => { const i = new Image(); i.src = "data:image/png;base64," + s; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: i.width, height: i.height }).getContext("2d"); c.drawImage(i, 0, 0); return [[5, 5], [5, i.height - 5], [i.width - 5, i.height - 5], [5, i.height / 2]].map(p => [...c.getImageData(...p, 1, 1).data].join()).join(" "); }, shot); // what is really on the screen
    check(edges === Array(4).fill("0,0,0,255").join(" "), `full screen (${name}): the sides are drawn black`, edges);
    const [x, y, w, h] = await at(); await page.mouse.click(x + w / 4, y + h / 2); await page.keyboard.press("q"); await ok("the mouse and the keyboard reach the program", async () => /at (99|100|101) (149|150|151)/.test(await text()) && (await text()).includes("key q"));
    await page.keyboard.press("Escape"); await ok("Escape goes back", async () => await colors() === "rgb(255, 255, 255),rgb(255, 255, 255)" && (await at()).join() === before.join() && !await page.evaluate(() => document.fullscreenElement || document.querySelector(".full"))); check((await text()).split("began").length === 2, `full screen (${name}): the program is not restarted`, await text());
    await file("wide.py"); await ok("another file runs", async () => (await at())[2] === 600); await page.keyboard.press("ControlOrMeta+Shift+Enter"); await ok("the shortcut, with a wide canvas", () => fits(600, 100)); await page.mouse.move(300, 300); await page.locator("#unfull").click(); await ok("the button goes back", async () => (await at())[2] === 600);
    await file("controls.py"); await ok("controls are shown", async () => await frame.locator("button").isVisible() && (await at())[2] === 400); await button.click();
    await ok("controls stay on the screen, below the canvas", async () => { const b = await frame.locator("button").evaluate(e => e.getBoundingClientRect().toJSON()), [, y, w, h] = await at(), [, H] = await size(); return w > 700 && b.top >= y + h - 1 && b.bottom <= H; }); await page.keyboard.press("Escape"); await wait(async () => (await at())[2] === 400);
    await file("own.py"); await wait(async () => (await at())[2] !== 400); await button.click(); await ok("a program that follows the window fills all of it", async () => (await at()).join() === [0, 0, ...await size()].join()); await page.keyboard.press("Escape"); await ok("and shrinks again", async () => (await at())[2] < 700);
    await page.evaluate(() => { Element.prototype.requestFullscreen = undefined; }); await file("main.py"); await wait(async () => (await at())[2] === 400); await button.click(); await ok("fills the window where there is no full screen", () => fits(400, 300)); await page.keyboard.press("Escape"); await ok("and goes back", async () => (await at())[2] === 400);
    check(!log.length, `full screen (${name}): no page errors`, log.join("\n")); await page.close();
  }
  /** Published folders, unzipped and opened from disk, must do what the preview does. */
  async function publishing(open, name, url) {
    const page = await open({ viewport: { width: 1200, height: 800 }, acceptDownloads: true }), dir = `${out}/published-${name}`; page.setDefaultTimeout(10000);
    const multi = Object.fromEntries(["main.py", "shapes.py", "kit/__init__.py", "kit/box.py", "kit/tools.py"].map(f => [`multi/${f}`, readFileSync(`test/cases/multi/${f}`, "utf8")]));
    const samples = Object.fromEntries(readdirSync("web/samples").filter(f => f.endsWith(".py")).map(f => [f, readFileSync(`web/samples/${f}`, "utf8")]));
    const own = { ...multi, "名 稱/圖#1.py": "from browser import document\nprint('中文', document.title)\n", "bad.py": "x = = 1\n", "one.py": "from two import b\ndef a():\n    return b()\n", "two.py": "from one import a\ndef b():\n    return 1\n", "ring1.py": "import ring2\nn = 5\ndef a():\n    return ring2.b() + 1\nprint(a())\n", "ring2.py": "import ring1\ndef b():\n    return 1\n",
      "wait.py": "import asyncio\nimport late\nfrom late import v as w, new\ndef use():\n    text = f\"\"\"\nimport {w}\nexport {{ x }};\"\"\"\n    print(text, late.v, new)\nuse()\n", "late.py": "import asyncio\nawait asyncio.sleep(0.05)\nv = 7\nnew = 'n'\n",
      "clicks.py": "from p5 import *\ndef setup():\n    createCanvas(400, 300)\ndef draw():\n    background(0, 120, 90)\ndef mousePressed():\n    print('at', round(mouseX), round(mouseY))\ndef keyPressed():\n    print('key', keyCode)\n" };
    await page.goto(url); await page.evaluate(([f, s]) => { localStorage["p5.py.files"] = JSON.stringify(f); }, [{ ...samples, ...own }, readdirSync("web/samples")]); await page.reload();
    const choosePublish = async f => { // a scroll event that arrives late, on a busy computer, closes the menu: then open it again
      const l = page.locator(`#files .file[title="${f}"]`);
      for (let i = 0; ; i++) try { await l.scrollIntoViewIfNeeded(); await page.waitForTimeout(100); await l.click({ button: "right" }); return await page.locator("#menu button", { hasText: "Publish as" }).click({ timeout: 1000 }); } catch (e) { if (i === 5) throw e; }
    };
    const publish = async f => { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), choosePublish(f)]), zip = `${dir}/${d.suggestedFilename()}`; await d.saveAs(zip); await run("unzip", "-qo", zip, "-d", dir); return d.suggestedFilename(); };
    const refused = async f => { await choosePublish(f); return page.locator("#note").innerText(); };
    check(/bad\.py, line 1/.test(await refused("bad.py")), `publish (${name}): refuses a program with an error`); check(/import names from each other/.test(await refused("one.py")), `publish (${name}): refuses names taken in a circle`);
    const visit = async (f, act) => { // opens the published page and returns what it printed
      const stem = path.basename(f, ".py"), p = await open({ viewport: { width: 1200, height: 800 } }), log = [], bad = [];
      p.on("pageerror", e => bad.push(e.message)); p.on("console", m => (m.type() === "error" ? bad : log).push(m.text())); p.on("request", r => { if (!/^(file|data|blob):/.test(r.url())) bad.push(r.url()); });
      await p.goto(pathToFileURL(path.resolve(dir, stem, "index.html")).href); await act?.(p, log); const real = bad.filter(l => !/GL Driver Message|AudioContext was not allowed/.test(l)); check(!real.length, `publish (${name}): ${f} runs from disk without errors or requests`, real.join("\n")); await p.close(); return log.join("\n");
    };
    const zipName = await publish("multi/main.py"), wanted = (await run("python3", "test/cases/multi/main.py")).trim(); check(zipName === "main.zip" && readdirSync(`${dir}/main`).sort().join() === "index.html,lib,main.js,style.css" && readdirSync(`${dir}/main/lib`).sort().join() === "fullscreen.js,runtime.js", `publish (${name}): a folder with the file's name, and only what it needs`, zipName + readdirSync(dir));
    const printed = await visit("main.py", async (p, log) => { await wait(async () => log.join("\n").trim() === wanted); check(await p.locator("#p5py-fullscreen").isHidden(), `publish (${name}): no full-screen button without a canvas`); }); check(printed.trim() === wanted, `publish (${name}): files import each other`, printed + "\n---\n" + wanted);
    for (const [f, text] of [["wait.py", "\nimport 7\nexport { x }; 7 n"], ["ring1.py", "2"], ["名 稱/圖#1.py", "中文 圖#1"]]) { await publish(f); const got = await visit(f, async (p, log) => { await wait(async () => log.length > 0); }); check(got === text, `publish (${name}): ${f}`, got); }
    await publish("clicks.py"); await visit("clicks.py", async (p, log) => {
      const at = () => p.locator("canvas").evaluate(c => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }), button = p.locator("#p5py-fullscreen"); await wait(() => button.isVisible()); const before = await at();
      await button.click(); const ok = await wait(async () => { const [x, y, w, h] = await at(), [W, H] = await p.evaluate(() => [innerWidth, innerHeight]); return Math.abs(h - H) < 2 && Math.abs(w - H * 4 / 3) < 2 && Math.abs(x - (W - w) / 2) < 2 && y === 0; }); check(ok && await p.evaluate(() => !!document.fullscreenElement), `publish (${name}): the canvas fills the screen`, (await at()).join()); check(!log.length, `publish (${name}): the button is not a click on the sketch`, log.join());
      await p.screenshot({ path: `${out}/published-${name}.png` }); const [x, y, w, h] = await at(); await p.mouse.click(x + w / 4, y + h / 2); await p.keyboard.press("Space"); await wait(async () => log.length > 1); check(/^at (99|100|101) (149|150|151),key 32$/.test(log.join()), `publish (${name}): mouse and keyboard in full screen`, log.join());
      await p.keyboard.press("Escape"); check(await wait(async () => (await at()).join() === before.join()), `publish (${name}): Escape goes back`, (await at()).join()); await p.evaluate(() => { Element.prototype.requestFullscreen = undefined; }); await button.click(); check(await wait(async () => (await at())[3] >= 799), `publish (${name}): fills the window where there is no full screen`); await p.keyboard.press("Escape"); check(await wait(async () => (await at()).join() === before.join()), `publish (${name}): and goes back`);
    });
    for (const f of name === "Chrome" ? ["p5_flow.py", "p5_slider.py", "p5_sound_file.py"] : Object.keys(samples)) { await publish(f); await visit(f, async p => { check(await wait(() => p.evaluate(() => [...document.querySelectorAll("canvas")].some(c => c.getClientRects().length && getComputedStyle(c).visibility !== "hidden") || !!document.body.innerText.trim())), `publish (${name}): ${f} shows something`); await p.mouse.click(150, 100); await p.keyboard.press("Space"); await p.waitForTimeout(150); if (f === "p5_flow.py") await p.screenshot({ path: `${out}/published-flow.png` }); }); }
    await page.close();
  }
  async function intro(open) { // index.html: two seconds, then the editor
    const home = new URL("../index.html", import.meta.url).href, editor = new URL("../web/index.html", import.meta.url).href, page = await open({ viewport: { width: 1200, height: 800 } }), log = []; page.on("pageerror", e => log.push(e.message));
    await page.goto("about:blank"); await page.goto(home, { waitUntil: "commit" }); const from = Date.now(); await page.waitForURL(editor, { timeout: 15000, waitUntil: "commit" }); const took = Date.now() - from;
    check(took > 1700 && took < 4000, "intro: opens the editor after two seconds", `${took} ms`); check(await wait(async () => (await page.locator("#files .file").count()) > 0), "intro: the editor works"); await page.goBack(); check(page.url() === "about:blank", "intro: Back does not play it again", page.url());
    await page.goto(home, { waitUntil: "commit" }); await page.locator("a").waitFor(); const at = Date.now(); await page.mouse.click(300, 300); await page.waitForURL(editor, { waitUntil: "commit" }); check(Date.now() - at < 1500, "intro: a click skips it", `${Date.now() - at} ms`); check(!log.length, "intro: no page errors", log.join("\n")); await page.close();
  }
  async function fromDisk(browser, name) { // double-clicking index.html must work: no server, no modules, no fetch
    const page = await browser.newPage(), log = [];
    page.on("console", m => { if (m.type() === "error") log.push(m.text()); }); page.on("pageerror", e => log.push(e.message));
    await page.goto(new URL("../web/index.html", import.meta.url).href);
    const b = page.frameLocator("#view").locator("button");
    check(await wait(async () => { await b.click({ timeout: 500 }); return /Clicked [1-9]/.test(await b.textContent()) && (await page.locator("#log").textContent()).includes("clicked 1"); }, 8000), `disk (${name}): runs without a server`, log.join("\n"));
    check(!log.length, `disk (${name}): no errors`, log.join("\n"));
  }
  async function inChrome() { // installed Chrome can behave differently from Playwright's Chromium
    const chrome = await chromium.launch({ channel: "chrome" }).catch(() => null);
    if (!chrome) return console.log("skip  Chrome is not installed");
    const openChrome = inChinese(chrome); try { await Promise.all([fromDisk(chrome, "Chrome"), publishing(openChrome, "Chrome", new URL("../web/index.html", import.meta.url).href), fullScreen(openChrome, "Chrome", new URL("../web/index.html", import.meta.url).href), saving(chrome, "Chrome", new URL("../web/index.html", import.meta.url).href), importing(chrome, "Chrome", new URL("../web/index.html", import.meta.url).href), p5(chrome, "Chrome", new URL("../web/index.html", import.meta.url).href), sound(chrome, "Chrome", new URL("../web/index.html", import.meta.url).href)]); } finally { await chrome.close(); }
  }
  const openEnglish = inChinese(browser); try { await Promise.all([language(openEnglish, at + "/"), intro(openEnglish), fullScreen(openEnglish, "Chromium", at + "/"), publishing(openEnglish, "Chromium", at + "/"), todo(), editor(), workbench(), p5Page(), samples(), saving(browser, "Chromium", at + "/"), importing(browser, "Chromium", at + "/"), sound(browser, "Chromium", at + "/"), p5(browser, "Chromium", at + "/"), fromDisk(browser, "Chromium"), inChrome()]); } finally { await browser.close(); server.close(); }
}

rejects();
completionTests(check);
{ // every theme must be readable: WCAG contrast of each text colour on the surfaces it appears on
  const css = readFileSync("web/editor.css", "utf8"), lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); }, themes = [...css.matchAll(/\[data-theme=(\w+)\]\{color-scheme[^}]*\}/g)];
  check(themes.length === 7, "seven themes"); for (const [block, id] of themes) {
    const c = Object.fromEntries([...block.matchAll(/--([\w-]+):(#\w{6})/g)].map(m => [m[1], m[2]])), low = [];
    for (const k in c) if (!["shell", "editor", "on-accent"].includes(k) && contrast(c[k], c.editor) < 4.5) low.push(`${k} ${contrast(c[k], c.editor).toFixed(2)}`);
    for (const k of ["fg", "dim", "bad"]) if (contrast(c[k], c.shell) < 4.5) low.push(`${k} on shell ${contrast(c[k], c.shell).toFixed(2)}`);
    if (contrast(c["on-accent"], c.accent) < 4.5) low.push("text on accent"); check(!low.length && Object.keys(c).length === 17, `theme ${id} is readable`, low.join(", ") + " " + Object.keys(c).length);
  }
}
for (const f of readdirSync("web/samples")) check(!/\p{Script=Han}/u.test(readFileSync(`web/samples/${f}`, "utf8")), `sample ${f} is in English`);
{ const intro = readFileSync("index.html", "utf8"), css = readFileSync("web/editor.css", "utf8"); // the intro has a copy of the colours
  for (const [block, id] of css.matchAll(/\[data-theme=(\w+)\]\{color-scheme[^}]*\}/g)) check(intro.includes(`${id}: [${["shell", "fg", "accent"].map(k => `"${new RegExp(`--${k}:(#\\w{6})`).exec(block)[1]}"`).join(", ")}]`), `intro has the colours of ${id}`); }
// Live Server puts its script before </body>; without that tag it goes inside every <svg> and breaks the page.
check(readFileSync("web/index.html", "utf8").split("</body>").length === 2, "index.html has one </body> for Live Server");
const cases = readdirSync("test/cases").map(f => f.endsWith(".py") ? [f.slice(0, -3), `test/cases/${f}`] : [f, `test/cases/${f}/main.py`]);
await Promise.all([...cases.map(c => same(...c)), sourceMap(), types(), browserTests()]);
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
