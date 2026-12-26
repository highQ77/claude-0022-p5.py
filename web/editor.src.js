// The page: an editor laid out like VS Code. Python on the left, a sandboxed preview on the right,
// problems and console in the panel below.
import { basicSetup } from "codemirror";
import { pickedCompletion } from "@codemirror/autocomplete";
import { indentWithTab } from "@codemirror/commands";
import { python, pythonLanguage } from "@codemirror/lang-python";
import { HighlightStyle, ensureSyntaxTree, indentUnit, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { setDiagnostics } from "@codemirror/lint";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, hoverTooltip, keymap } from "@codemirror/view";
import { styleTags, tags as t } from "@lezer/highlight";
import { completeAt, createAnalyzer } from "./complete.js";
import { findModule, load } from "./py2js.js";
import fullCss from "./publish/fullscreen.css?text";
import fullSource from "./publish/fullscreen.js?text";
import { publish } from "./publish/publish.js";
import { zip } from "./zip.js";
import SAMPLES from "./samples?files"; // { "main.py": source, ... }
import dom from "./dom.json";
import wasm from "./py2js.wasm";
import runtimeSource from "./runtime.js?text";
import p5Types from "./p5.json";
import p5Source from "./p5.js?text";
import p5Library from "./p5.min.js?text";
import soundSource from "./p5.sound.js?text";
import soundLibrary from "./p5.sound.min.js?text";

const P5_FILES = { "p5.js": p5Source, "p5.min.js": p5Library, "p5.sound.js": soundSource, "p5.sound.min.js": soundLibrary };
const $ = id => document.getElementById(id);
/** The page's text in the chosen language. The fixed texts are in index.html. */
const T = (en, zh) => document.documentElement.lang === "en" ? en : zh;
const N = (n, thing) => `${n} ${thing}${n === 1 ? "" : "s"}`; // English only: "2 files"
const NAME = "p5.py"; // what the page calls itself; and the start of its names in localStorage
const py2js = await load(wasm), analyze = createAnalyzer(dom, p5Types);

const cache = new WeakMap(); // one analysis per version of the document
function analysis(state) {
  const tree = ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state);
  if (!cache.has(tree)) cache.set(tree, analyze(tree, state.doc.toString()));
  return cache.get(tree);
}
function source(ctx) {
  const r = completeAt(analyze, t => pythonLanguage.parser.parse(t), ctx.state.doc.toString(), ctx.pos, ctx.explicit, analysis(ctx.state));
  if (!r) return null;
  const options = r.options.map(({ autoImport, deprecated, ...o }) => ({
    ...o, detail: autoImport ? "import from browser" : o.detail === "called by p5" ? T(o.detail, "p5 會自動呼叫") : o.detail?.slice(0, 60), boost: deprecated ? -40 : o.boost, info: o.info ? () => text("div", (deprecated ? T("Deprecated. ", "已棄用。") : "") + o.info) : undefined,
    ...(autoImport && { apply(view, completion, from, to) {
      const e = analysis(view.state).importEdit(autoImport);
      view.dispatch({ changes: [e, { from, to, insert: autoImport }], selection: { anchor: from + autoImport.length + (e.from <= from ? e.insert.length : 0) }, annotations: pickedCompletion.of(completion), userEvent: "input.complete" });
    } }),
  }));
  return { from: r.from, options, validFor: /^\w*$/ };
}
function text(tag, s, cls) { const e = document.createElement(tag); e.textContent = s; if (cls) e.className = cls; return e; }
const hover = hoverTooltip((view, pos) => {
  const h = analysis(view.state).hover(pos); if (!h) return null;
  return { pos: h.from, end: h.to, above: true, create() { const dom = text("div", "", "hover"); dom.append(text("code", h.title)); if (h.doc) dom.append(text("p", (h.deprecated ? T("Deprecated. ", "已棄用。") : "") + h.doc)); return { dom }; } };
});

const SKIP = /^(\..*|__pycache__|node_modules|venv|env|site-packages|dist-packages)$/; // folders that hold no scripts of the user's own
// ---- themes ----
const THEMES = { graphite: ["Graphite", "石墨", 1], daylight: ["Daylight", "晨光", 0], abyss: ["Abyss", "深海", 1], jade: ["Jade", "墨玉", 1], dusk: ["Dusk", "暮紫", 1], paper: ["Rice Paper", "宣紙", 0], contrast: ["High Contrast", "高對比", 1] }; // English, Chinese, dark; colours are in editor.css
/** What the preview needs to match. */
function themeColors() { const s = getComputedStyle(document.documentElement), v = n => s.getPropertyValue(n).trim(); return { "--p5py-bg": v("--editor"), "--p5py-fg": v("--fg"), "--p5py-scheme": s.colorScheme, "--p5py-accent": v("--accent") }; }
function setTheme(id, remember) {
  document.documentElement.dataset.theme = id;
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.documentElement).getPropertyValue("--shell").trim();
  for (const f of $("stage").children) f.contentWindow.postMessage({ py2jsTheme: themeColors() }, "*");
  if (remember) try { localStorage.setItem("p5.py.theme", id); } catch { /* not remembered */ }
}
// The page's defaults follow the editor's theme; a program's own colours win.
/** Runs in the preview, after fullCanvas(): the page turns it on and off. */
function fullPreview() {
  const full = fullCanvas(); let told = 0;
  addEventListener("message", e => { if (e.source === parent && e.data?.py2jsFull !== undefined) full.set(e.data.py2jsFull); });
  for (const k of ["pointermove", "pointerdown"]) addEventListener(k, () => { if (full.on && performance.now() - told > 300) { told = performance.now(); parent.postMessage({ moved: 1 }, "*"); } }, true);
  addEventListener("keydown", e => { if (full.on && e.key === "Escape") parent.postMessage({ leave: 1 }, "*"); }, true);
}
const hook = () => `<!doctype html><html style="${Object.entries(themeColors()).map(c => c.join(":")).join(";")}"><meta charset=utf-8><style>
:root{color-scheme:var(--p5py-scheme);background:var(--p5py-bg);color:var(--p5py-fg);accent-color:var(--p5py-accent)}body{font:16px system-ui}
${fullCss}</style><body><script>
${fullSource}(${fullPreview})();
addEventListener("load",()=>{const t=performance.now(),p5=document.querySelector("script[data-draws]");
(function f(){const c=document.querySelector("canvas");if(!p5||c&&c.style.visibility!=="hidden"&&c.dataset.hidden!=="true"||performance.now()-t>1000)requestAnimationFrame(()=>requestAnimationFrame(()=>parent.postMessage({ready:1},"*")));else requestAnimationFrame(f)})()});
addEventListener("dragover",e=>{if(!e.defaultPrevented&&e.dataTransfer?.types.includes("Files")){e.preventDefault();parent.postMessage({drag:1},"*")}});
addEventListener("drop",e=>{if(!e.defaultPrevented&&e.dataTransfer?.types.includes("Files")){e.preventDefault();(${dropped})(e.dataTransfer,${SKIP}).then(files=>parent.postMessage({files},"*"),x=>parent.postMessage({files:[],failed:x.message},"*"))}});
addEventListener("message",e=>{if(e.source===parent&&e.data?.py2jsTheme)for(const k in e.data.py2jsTheme)document.documentElement.style.setProperty(k,e.data.py2jsTheme[k])});
const send=(k,a)=>parent.postMessage({k,t:a.map(x=>{try{return typeof x==="string"?x:x instanceof Error?x.name+": "+x.message:JSON.stringify(x)??String(x)}catch{return String(x)}}).join(" ")},"*");
for(const k of["log","error"]){const f=console[k];console[k]=(...a)=>{f(...a);send(k,a)}}
addEventListener("error",e=>send("error",[e.error??e.message]));addEventListener("unhandledrejection",e=>send("error",[e.reason]));<\/script>`;

const narrow = matchMedia("(max-width: 760px)"), 
  // The preview has an opaque origin and may have been opened from disk, so it gets the runtime as a data: URL.
  dataUrl = s => "data:text/javascript;base64," + btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join("")),
  runtime = dataUrl(runtimeSource);
const urls = {}; // made when first needed: the libraries are large
const url = name => urls[name] ??= dataUrl(P5_FILES[name].replace(/"\.\/(p5[\w.]*\.js)"/g, '"$1"')); // bare names, so that the import map applies
const importMap = r => {
  const imports = { ...r.p5 && Object.fromEntries(Object.keys(P5_FILES).filter(n => r.sound || !n.includes("sound")).map(n => [n, url(n)])), ...r.modules };
  return Object.keys(imports).length ? `<script type="importmap"${r.p5 && r.code.includes("$p5.$start(") ? " data-draws" : ""}>${JSON.stringify({ imports })}</script>` : "";
};

// ---- editors ----
const c = v => `var(--s-${v})`;
const colors = syntaxHighlighting(HighlightStyle.define([
  { tag: [t.definitionKeyword, t.self, t.bool, t.null, t.operatorKeyword, t.modifier, t.keyword], color: c("key") },
  { tag: [t.controlKeyword, t.moduleKeyword], color: c("ctl") },
  { tag: [t.variableName, t.propertyName, t.definition(t.variableName), t.definition(t.propertyName)], color: c("var") },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.function(t.definition(t.propertyName)), t.meta], color: c("fn") },
  { tag: [t.className, t.definition(t.className), t.typeName], color: c("cls") },
  { tag: [t.string, t.special(t.string)], color: c("str") }, { tag: t.escape, color: c("esc") }, { tag: t.regexp, color: c("re") },
  { tag: t.number, color: c("num") }, { tag: t.comment, color: c("com") },
]));
// `from` is coloured like `import`, as VS Code does. The configured language shares pythonLanguage's data.
const pythonColors = pythonLanguage.configure({ props: [styleTags({ from: t.moduleKeyword })] });
const words = new Compartment(); // the editor's own texts, such as its search panel
const phrases = () => [EditorView.contentAttributes.of({ "aria-label": T("Python source", "Python 原始碼") }), document.documentElement.lang === "en" ? [] : EditorState.phrases.of({
  "Find": "尋找", "Replace": "取代", "next": "下一個", "previous": "上一個", "all": "全選", "match case": "區分大小寫", "regexp": "正規表示式", "by word": "全字拼寫", "replace": "取代", "replace all": "全部取代", "close": "關閉",
  "current match": "目前相符的項目", "on line": "在行", "replaced match on line $": "已取代第 $ 行的相符項目", "replaced $ matches": "已取代 $ 個相符項目", "Go to line": "移至行", "go": "移至", "Completions": "建議", "Diagnostics": "問題", "No diagnostics": "沒有問題",
  "Folded lines": "已摺疊的行", "Unfolded lines": "已展開的行", "to": "到", "folded code": "已摺疊的程式碼", "unfold": "展開", "Fold line": "摺疊", "Unfold line": "展開", "Selection deleted": "已刪除選取範圍",
})];
let extensions = [
  // before basicSetup, whose own binding for Mod-Enter inserts a line
  keymap.of([{ key: "Mod-Enter", run: () => (run(), true) }, indentWithTab]),
  basicSetup, pythonColors, python().support, pythonLanguage.data.of({ autocomplete: source }), hover, indentUnit.of("    "), colors,
  words.of(phrases()),
  EditorView.updateListener.of(u => {
    if (u.docChanged && current) { files.get(current).text = u.state.doc.toString(); save(); clearTimeout(timer); timer = setTimeout(() => run(), 300); }
    if (u.docChanged || u.selectionSet) showPosition();
  }),
];
let timer;
const view = new EditorView({ parent: $("py"), state: EditorState.create({ extensions }) });
function showPosition() {
  const h = view.state.selection.main.head, l = view.state.doc.lineAt(h);
  $("pos").textContent = T(`Ln ${l.number}, Col ${h - l.from + 1}`, `第 ${l.number} 行，第 ${h - l.from + 1} 欄`);
}
function goTo(line, column = 1) {
  const l = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines)));
  view.dispatch({ selection: { anchor: Math.min(l.to, l.from + column - 1) }, scrollIntoView: true }); view.focus();
}

// ---- files: kept in this browser ----
try { for (const k of Object.keys(localStorage)) if (k.startsWith("py2js.")) localStorage.removeItem(k); } catch { /* storage is blocked */ } // left by versions before the page was called p5.py
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("p5.py." + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("p5.py." + k, v); return true; } catch { return false; /* storage is full or blocked: keep working in memory */ } } };
const files = new Map(Object.entries(store.get("files", { "main.py": SAMPLES["main.py"] })).map(([n, text]) => [n, { text, state: null, bad: false }]));
// Samples as they were before they were in English: a copy that was never edited gets the new text.
const OLD_SAMPLES = { "main.py": [16496910], "p5_3d.py": [267580204], "p5_balls.py": [2989767637], "p5_clock.py": [1836342986], "p5_flow.py": [1744196709], "p5_paint.py": [4202017483, 3178575441], "p5_slider.py": [2054341215, 3091746152], "p5_snake.py": [4052508238, 580727581], "p5_sound_bounce.py": [517110087, 3931199501], "p5_sound_drums.py": [1565461660, 3125295781], "p5_sound_file.py": [2615416346, 2504809857], "p5_sound_music.py": [3651788687, 1868493789], "p5_sound_piano.py": [2538709981], "p5_sound_theremin.py": [1092674747, 602156038], "p5_sound_wind.py": [66366173, 506104917], "p5_tree.py": [2731578721] };
const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return h; };
for (const n in OLD_SAMPLES) if (files.has(n) && OLD_SAMPLES[n].includes(hash(files.get(n).text))) files.get(n).text = SAMPLES[n];
let current = null, open = [];
let unsaved = false;
function save() {
  const was = unsaved; unsaved = !store.set("files", JSON.stringify(Object.fromEntries([...files].map(([n, f]) => [n, f.text]))));
  if (unsaved && !was) note(unsavedText(), true);
  return !unsaved;
}
const unsavedText = () => T("The browser's storage is full. Your latest changes are not saved and will be lost on reload. Please delete some files.", "瀏覽器的儲存空間不足，目前的變更沒有存下來，重新整理後會消失。請刪除一些檔案。");
let noteTimer;
function note(message, stay = false, action = null) { // action: [label, function]
  clearTimeout(noteTimer); const box = text("div", ""), close = () => $("note").replaceChildren();
  box.append(text("p", message)); if (action) box.append(button("act", null, () => { close(); action[1](); }, action[0]));
  box.append(button("", T("Close notification", "關閉通知"), close, icon("close"))); $("note").replaceChildren(box);
  if (!stay) noteTimer = setTimeout(close, 8000);
}
const dirOf = p => p.slice(0, p.lastIndexOf("/") + 1), baseOf = p => p.slice(p.lastIndexOf("/") + 1);
const folders = new Set(store.get("folders", [])); // folders made or emptied by the user, as "a/b/"; others exist through their files
const saveFolders = () => store.set("folders", JSON.stringify([...folders]));
function allFolders() {
  const all = new Set(); for (const p of [...files.keys(), ...folders]) for (let d = dirOf(p); d; d = dirOf(d.slice(0, -1))) all.add(d);
  return [...all].sort(byName);
}
const closed = new Set(store.get("closed", [])); // folders shown collapsed, as "a/b/"
function show(name) {
  if (current && files.has(current)) files.get(current).state = view.state;
  current = name; if (!open.includes(name)) open.push(name);
  for (let d = dirOf(name); d; d = dirOf(d.slice(0, -1))) closed.delete(d);
  const f = files.get(name); $("py").hidden = false; $("empty").hidden = true;
  view.setState(f.state ?? EditorState.create({ doc: f.text, extensions }));
  showPosition(); run(true); view.focus();
  if (narrow.matches) toggle("no-side", true);
}
/** No file is open, or there are none. */
function showNothing() {
  if (current && files.has(current)) files.get(current).state = view.state;
  clearTimeout(timer); current = null; open = [];
  view.setState(EditorState.create({ extensions })); $("py").hidden = true; $("empty").hidden = false;
  $("state").className = $("state").textContent = $("pos").textContent = ""; $("errors").textContent = 0; $("count").hidden = true;
  report = noProblems; report(); setPreview(hook()); drawFiles();
}
function closeTab(name) {
  const i = open.indexOf(name); open = open.filter(n => n !== name);
  if (!open.length) return showNothing();
  if (name === current) show(open[Math.min(i, open.length - 1)]); else drawFiles();
}
function button(cls, label, onclick, ...children) { const b = text("button", "", cls); if (label) b.setAttribute("aria-label", label); b.append(...children); b.onclick = onclick; return b; }
const icon = id => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS(s.namespaceURI, "use"); u.setAttribute("href", "#i-" + id); s.append(u); return s; };
const byName = new Intl.Collator("en", { numeric: true }).compare; // s2 before s10
const saver = (label, f) => { const b = button("x dl", label, f, icon("save")); b.title = label; return b; };
/** The explorer's rows: in each folder, first the folders, then the files. */
function rows() {
  const tree = { dirs: new Map(), files: [] }, out = [];
  const folder = p => { let at = tree; for (const d of p.split("/").slice(0, -1)) { if (!at.dirs.has(d)) at.dirs.set(d, { dirs: new Map(), files: [] }); at = at.dirs.get(d); } return at; };
  for (const d of allFolders()) folder(d);
  for (const n of [...files.keys()].sort(byName)) folder(n).files.push(n);
  const row = (item, dir, depth, ...children) => { const li = document.createElement("li"); li.dataset.item = item; li.dataset.dir = dir; if (into !== null && into !== "" && dir.startsWith(into)) li.className = "into"; li.style.setProperty("--depth", depth); li.append(...children); out.push(li); };
  (function walk(at, prefix, depth) {
    for (const [d, inner] of at.dirs) {
      const path = prefix + d + "/", b = button("dir", null, () => {
        closed.delete(path) || closed.add(path); store.set("closed", JSON.stringify([...closed])); drawFiles();
        [...$("files").querySelectorAll(".dir")].find(x => x.title === path)?.focus();
      }, icon("chevron"), d);
      b.title = path; b.setAttribute("aria-expanded", !closed.has(path));
      row(path, path, depth, b, saver(T(`Download folder ${path} as .zip`, `打包下載資料夾 ${path}`), () => saveFolder(path)), button("x", T(`Delete folder ${path}`, `刪除資料夾 ${path}`), () => deleteFolder(path), icon("close")));
      if (!closed.has(path)) walk(inner, path, depth + 1);
    }
    for (const n of at.files) { 
      const b = button("file" + (files.get(n).bad ? " err" : "") + (selected.has(n) ? " sel" : ""), null, e => clickFile(e, n), text("i", "PY", "ic py"), baseOf(n)); b.title = n; b.setAttribute("aria-current", n === current);
      if (selected.has(n)) b.setAttribute("aria-description", T("selected", "已選取"));
      row(n, prefix, depth, b, saver(selected.has(n) && selected.size > 1 ? T(`Download the ${selected.size} selected files as .zip`, `打包下載選取的 ${selected.size} 個檔案`) : T(`Download ${n}`, `下載 ${n}`), () => saveFiles(selected.has(n) ? [...selected] : [n])), button("x", selected.has(n) && selected.size > 1 ? T(`Delete the ${selected.size} selected files`, `刪除選取的 ${selected.size} 個檔案`) : T(`Delete ${n}`, `刪除 ${n}`), () => removeFiles(selected.has(n) ? [...selected] : [n]), icon("close")));
    }
  })(tree, "", 0);
  return out;
}
const selected = new Set(); // files marked with Ctrl/⌘- or Shift-click, to delete together
let anchor = null;
const focusFile = n => [...$("files").querySelectorAll(".file")].find(b => b.title === n)?.focus();
function clickFile(e, n) {
  if (e.shiftKey) {
    const all = [...$("files").querySelectorAll(".file")].map(b => b.title), a = Math.max(0, all.indexOf(anchor ?? current)), b = all.indexOf(n);
    selected.clear(); for (const f of all.slice(Math.min(a, b), Math.max(a, b) + 1)) selected.add(f);
  } else if (mac ? e.metaKey : e.ctrlKey) { selected.delete(n) || selected.add(n); anchor = n; }
  else { selected.clear(); anchor = n; return show(n); }
  drawFiles(); focusFile(n);
}
$("files").onkeydown = e => {
  if (e.key === "Escape" && selected.size) { const n = document.activeElement.title; selected.clear(); drawFiles(); focusFile(n); }
  if (e.key === "F2" && e.target.matches(".file,.dir")) { e.preventDefault(); return renameItem(e.target.title); }
  if (e.key !== "Delete" && !(e.key === "Backspace" && (e.metaKey || selected.size))) return;
  const n = e.target.classList.contains("file") ? e.target.title : null, gone = selected.size ? [...selected] : n ? [n] : [];
  if (gone.length) { e.preventDefault(); removeFiles(gone); }
};
/** Delete files at once; the notification can bring them back. `folder`: the folder that goes with them. */
function removeFiles(names, folder) {
  const gone = names.map(n => [n, files.get(n), open.includes(n)]), was = current;
  if (names.includes(current)) files.get(current).state = view.state;
  for (const n of names) { files.delete(n); selected.delete(n); }
  const dirs = folder ? [...folders].filter(d => d.startsWith(folder)).concat(folder) : [];
  for (const d of dirs) folders.delete(d);
  if (folder) { if (dirOf(folder.slice(0, -1))) folders.add(dirOf(folder.slice(0, -1))); } else for (const n of names) if (dirOf(n)) folders.add(dirOf(n)); // an emptied folder stays
  save(); saveFolders(); open = open.filter(n => files.has(n));
  if (files.has(current) || !current) drawFiles(); else { const next = open.at(-1) ?? [...files.keys()].sort(byName)[0]; if (next) show(next); else showNothing(); }
  note(folder ? T(`Deleted folder ${folder.slice(0, -1)}${names.length ? ` and the ${N(names.length, "file")} in it` : ""}.`, `已刪除資料夾 ${folder.slice(0, -1)}${names.length ? `與其中 ${names.length} 個檔案` : ""}。`) : names.length === 1 ? T(`Deleted ${names[0]}.`, `已刪除 ${names[0]}。`) : T(`Deleted ${N(names.length, "file")}.`, `已刪除 ${names.length} 個檔案。`), true, [T("Undo", "復原"), () => {
    for (const [n, f, tab] of gone) if (!files.has(n)) { files.set(n, f); if (tab && !open.includes(n)) open.push(n); }
    for (const d of dirs) folders.add(d);
    save(); saveFolders(); if (was && names.includes(was)) show(was); else drawFiles();
  }]);
}
// ---- saving to the computer: one file as it is, several as a .zip that keeps the folders ----
function download(name, blob) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.hidden = true;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function saveFiles(names) {
  if (names.length === 1) return download(baseOf(names[0]), new Blob([files.get(names[0]).text], { type: "text/x-python" }));
  download("scripts.zip", zip([...names].sort(byName).map(n => [n, files.get(n).text])));
}
/** `path` "" is everything. In the .zip a folder is at the top, whatever it is in here. */
/** A folder named after the file, with a web page that needs nothing else. */
function publishFile(file) {
  const src = file === current ? view.state.doc.toString() : files.get(file).text, r = build(src, file), name = baseOf(file).slice(0, -3);
  if (!r.ok) return note(T(`${file} cannot be published yet. ${r.file}, line ${r.line}: ${r.message}`, `${file} 還不能發佈。${r.file} 第 ${r.line} 行：${r.message}`), true);
  const c = themeColors(), pages = publish({
    name, files: r.codes, ids: new Map([...r.ids].map(([f, id]) => [id, f])), colors: { bg: c["--p5py-bg"], fg: c["--p5py-fg"], scheme: c["--p5py-scheme"], accent: c["--p5py-accent"] },
    p5: r.p5 && { bridge: p5Source, library: p5Library }, sound: r.sound && { bridge: soundSource, library: soundLibrary },
  });
  if (pages.circular) return note(T(`${file} cannot be published: ${pages.circular.join(" and ")} import names from each other. Use "import module" in one of them.`, `${file} 無法發佈：${pages.circular.join(" 與 ")} 互相匯入名稱。請把其中一個改成「import 模組」。`), true);
  download(`${name}.zip`, zip(pages));
  note(T(`Published ${name}.zip. Unzip it and open ${name}/index.html.`, `已發佈 ${name}.zip。解壓縮後開啟 ${name}/index.html。`));
}
function saveFolder(path) {
  const cut = dirOf(path.slice(0, -1)).length, names = [...files.keys()].filter(n => n.startsWith(path)), dirs = allFolders().filter(d => d.startsWith(path));
  if (!names.length && !dirs.length) return note(T("There are no files to download.", "沒有檔案可以打包。"));
  const empty = dirs.filter(d => !names.some(n => n.startsWith(d)) && !dirs.some(e => e !== d && e.startsWith(d)));
  download(`${path ? baseOf(path.slice(0, -1)) : NAME}.zip`, zip([...empty, ...names].sort(byName).map(n => [n.slice(cut), files.get(n)?.text])));
}

// ---- moving files and folders ----
/** Rename files, as [from, to] pairs; files already at `to` must have been dealt with. */
function rename(pairs) {
  if (current) files.get(current).state = view.state;
  const moved = pairs.map(([from, to]) => [from, to, files.get(from)]), name = n => pairs.find(p => p[0] === n)?.[1] ?? n;
  for (const [from] of moved) files.delete(from);
  for (const [, to, f] of moved) files.set(to, f);
  open = open.map(name); if (current) current = name(current);
  selected.clear(); anchor = null;
}
/** After files moved: save, and run the open file again, whose imports may have moved. */
function redraw() { save(); saveFolders(); store.set("closed", JSON.stringify([...closed])); if (current) { const f = files.get(current); if (f.state && view.state !== f.state) view.setState(f.state); run(true); } else drawFiles(); }
function renameItem(item) {
  const folder = item.endsWith("/"), path = item.replace(/\/$/, ""), dir = dirOf(path), old = baseOf(path);
  ask(T(`New name for ${old}`, `${old} 的新名稱`), old, n => {
    n = n.trim(); if (!folder && !n.endsWith(".py")) n += ".py"; if (n === old) return;
    if (folder ? !validFolder(n) : !/^[A-Za-z_]\w*\.py$/.test(n)) return folder ? T("Please enter a valid name", "請輸入有效的名稱") : T("Use English letters, digits or underscores", "請用英文字母、數字或底線命名");
    const to = dir + n + (folder ? "/" : ""); if (files.has(to) || folder && allFolders().includes(to)) return T(`${n} already exists`, `${n} 已經存在`);
    const change = (a, b) => {
      const name = p => p.startsWith(a) ? b + p.slice(a.length) : p;
      if (!folder) rename([[a, b]]);
      else { rename([...files.keys()].filter(p => p.startsWith(a)).map(p => [p, name(p)])); for (const set of [folders, closed]) { const all = [...set].map(name); set.clear(); for (const p of all) set.add(p); } }
      redraw();
    };
    change(item, to); note(T(`Renamed ${old} to ${n}.`, `已將 ${old} 改名為 ${n}。`), true, [T("Undo", "復原"), () => { if (!files.has(item) && (folder ? allFolders().includes(to) : files.has(to))) change(to, item); }]);
  });
  q.setSelectionRange(0, folder ? old.length : old.length - 3);
}
/** Choose where to move files and folders. */
function askMove(what) {
  const parent = i => dirOf(i.replace(/\/$/, "")), to = ["", ...allFolders()].filter(d => what.some(i => parent(i) !== d) && !what.some(i => i.endsWith("/") && d.startsWith(i)));
  if (!to.length) return note(T("There is no other folder to move to. Add a folder first.", "沒有其他資料夾可以移動過去，請先新增資料夾。"));
  choose(T(`Move ${what.length === 1 ? what[0].replace(/\/$/, "") : N(what.length, "file")} to`, `把${what.length === 1 ? ` ${what[0].replace(/\/$/, "")} ` : ` ${what.length} 個檔案`}移動到`), to.map(d => [d ? d.slice(0, -1) : T("Top level", "最上層"), () => moveTo(what, d)]));
}
/** Move files and folders ("a/b/") into the folder `dir` ("" is the top). */
function moveTo(items, dir) {
  items = items.filter(i => i.endsWith("/") ? !dir.startsWith(i) && dirOf(i.slice(0, -1)) !== dir : dirOf(i) !== dir);
  const inside = p => { const i = items.find(i => i === p || i.endsWith("/") && p.startsWith(i)); return i && dir + p.slice(dirOf(i.replace(/\/$/, "")).length); };
  const pairs = [...files.keys()].map(p => [p, inside(p)]).filter(p => p[1]), dirs = [...new Set([...folders, ...items.filter(i => i.endsWith("/"))])].map(d => [d, inside(d)]).filter(d => d[1]);
  if (!pairs.length && !dirs.length) return;
  const clash = pairs.filter(([, to]) => files.has(to) && !pairs.some(p => p[0] === to));
  const go = both => {
    const before = [...folders], replaced = [];
    for (const p of clash) if (both) { let i = 2; const stem = p[1].slice(0, -3); while (files.has(p[1] = `${stem}_${i}.py`) || pairs.some(q => q !== p && q[1] === p[1])) i++; } else { replaced.push([p[1], files.get(p[1])]); open = open.filter(n => n !== p[1]); if (current === p[1]) current = p[0]; }
    if (current && !open.includes(current)) open.push(current);
    for (const i of items) if (dirOf(i.replace(/\/$/, ""))) folders.add(dirOf(i.replace(/\/$/, ""))); // an emptied folder stays
    for (const [from, to] of dirs) { folders.delete(from); folders.add(to); }
    if (dir) folders.add(dir);
    for (let d = dir; d; d = dirOf(d.slice(0, -1))) closed.delete(d);
    rename(pairs); redraw();
    note(T(`Moved ${items.length === 1 ? items[0].replace(/\/$/, "") : N(items.length, "item")} to ${dir ? dir.slice(0, -1) : "the top level"}.`, `已移動 ${items.length === 1 ? items[0].replace(/\/$/, "") : `${items.length} 個項目`}到${dir ? ` ${dir.slice(0, -1)}` : "最上層"}。`), true, [T("Undo", "復原"), () => {
      rename(pairs.filter(([from, to]) => files.has(to) && !files.has(from)).map(([from, to]) => [to, from]));
      for (const [n, f] of replaced) if (!files.has(n)) files.set(n, f);
      folders.clear(); for (const d of before) folders.add(d); redraw();
    }]);
  };
  if (!clash.length) return go();
  choose(T(`${dir ? dir.slice(0, -1) : "The top level"} already has ${N(clash.length, "file")} with the same name, such as ${baseOf(clash[0][1])}`, `${dir ? dir.slice(0, -1) : "最上層"} 已有 ${clash.length} 個同名檔案，例如 ${baseOf(clash[0][1])}`), [[T("Keep both, and rename the moved files", "保留兩者，移動的檔案另取新名"), () => go(true)], [T("Replace the existing files", "取代原有的檔案"), () => go(false)], [T("Cancel", "取消"), () => {}]]);
}
let into = null; // the folder under the pointer while dragging
{
  const list = $("files"), side = $("side"); let from = null, items = null, x, y, hovered, since;
  const over = () => {
    const at = document.elementFromPoint(x, y), li = at?.closest("#files li"), next = li ? li.dataset.dir : side.contains(at) ? "" : null;
    if (li?.dataset.item !== hovered) { hovered = li?.dataset.item; since = performance.now(); }
    into = next; list.classList.toggle("into", into === "");
    for (const l of list.children) l.classList.toggle("into", !!into && l.dataset.dir.startsWith(into));
  };
  const tick = () => { // near an edge the list scrolls; a closed folder opens after a moment
    if (!items) return;
    const b = side.getBoundingClientRect(); if (x > b.left && x < b.right) { if (y < b.top + 50) side.scrollTop -= 6; else if (y > b.bottom - 30) side.scrollTop += 6; }
    if (hovered && closed.has(hovered) && performance.now() - since > 600) { closed.delete(hovered); drawFiles(); }
    over(); requestAnimationFrame(tick);
  };
  const end = drop => {
    const what = items, to = into; from = items = null; into = null; hovered = undefined; $("ghost").hidden = true; document.documentElement.classList.remove("moving"); list.classList.remove("into");
    if (!what) return;
    addEventListener("click", stop, true); setTimeout(() => removeEventListener("click", stop, true)); // the release is not a click
    drawFiles(); if (drop && to !== null) moveTo(what, to);
  };
  const stop = e => { e.stopPropagation(); e.preventDefault(); };
  list.onpointerdown = e => { const li = e.target.closest("li"); if (e.button || mac && e.ctrlKey || e.pointerType === "touch" || !li || e.target.closest(".x")) return; from = { x: e.clientX, y: e.clientY, item: li.dataset.item }; };
  addEventListener("pointermove", e => {
    if (!from) return; [x, y] = [e.clientX, e.clientY];
    if (!items) {
      if (Math.hypot(x - from.x, y - from.y) < 5) return;
      items = selected.has(from.item) ? [...selected] : [from.item]; list.setPointerCapture(e.pointerId); document.documentElement.classList.add("moving");
      $("ghost").textContent = items.length > 1 ? T(N(items.length, "file"), `${items.length} 個檔案`) : baseOf(from.item.replace(/\/$/, "")); $("ghost").hidden = false; requestAnimationFrame(tick);
    }
    $("ghost").style.left = x + 12 + "px"; $("ghost").style.top = y + 8 + "px"; over();
  });
  addEventListener("pointerup", () => end(true)); addEventListener("pointercancel", () => end(false));
  addEventListener("keydown", e => { if (e.key === "Escape" && items) { stop(e); end(false); } }, true);
}
function drawFiles() {
  $("files").replaceChildren(...rows());
  $("tabs").replaceChildren(...open.map(n => {
    const d = text("div", "", n === current ? "tab on" : "tab"), b = button("name", null, () => show(n), text("i", "PY", "ic py"), baseOf(n)); b.title = n;
    if (open.some(o => o !== n && baseOf(o) === baseOf(n))) b.append(text("small", dirOf(n).slice(0, -1) || NAME));
    if (n === current) b.setAttribute("aria-current", "true");
    d.append(b, button("x", T(`Close ${n}`, `關閉 ${n}`), () => closeTab(n), icon("close"))); d.onauxclick = e => { if (e.button === 1) closeTab(n); }; d.oncontextmenu = e => tabMenu(e, n);
    return d;
  }));
  $("tabs").querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  $("crumbs").textContent = current ? [NAME, ...current.split("/")].join(" › ") : "";
  $("center").lastElementChild.textContent = document.title = current ? `${current} — ${NAME}` : NAME;
}

// ---- compile and run ----
let swap = null; // shows the frame that is loading
/** Load a page into a new frame on top of the old one, which stays visible until the new page has drawn. */
function setPreview(page) {
  $("log").replaceChildren();
  let old = $("view");
  if (swap) { const shown = old.previousElementSibling; clearTimeout(swap.timer); old.remove(); old = shown; } // replaced before it was shown
  const frame = old.cloneNode(); frame.srcdoc = page; frame.className = "loading"; old.removeAttribute("id"); frame.id = "view"; old.after(frame);
  swap = { show() { clearTimeout(swap.timer); swap = null; frame.className = ""; setTimeout(() => old.remove(), 100); } /* the old page stays underneath until the new one is on screen */ };
  swap.timer = setTimeout(swap.show, 1500); // a program that is slow to draw, or busy
}
/** Compile the open file and the files it imports. */
function build(src, entry = current) {
  // Imports start from the open file's folder, then try the ones above it: the file may belong to a package.
  const roots = []; for (let d = dirOf(entry); d; d = dirOf(d.slice(0, -1))) roots.push(d); roots.push("");
  const find = (spec, file) => { for (const d of roots) { const to = file.startsWith(d) && findModule(spec, file.slice(d.length), n => files.has(d + n)); if (to) return d + to; } };
  const modules = {}, ids = new Map(), queue = [], out = { ok: true, modules, ids, codes: [] }; // codes: [file, code], the main one first
  const compile = (file, src, main) => {
    const r = py2js(src, { main, filename: file, runtime, p5: "p5.js" });
    if (!r.ok) return Object.assign(out, r, { file });
    out.p5 ||= r.p5; out.sound ||= r.sound;
    for (const spec of r.imports) {
      const to = find(spec, file);
      if (!to) {
        const name = spec.replace(/^[./]+/, "").replaceAll("/", "."), lines = src.split("\n"), i = Math.max(0, lines.findIndex(l => /^\s*(from|import)\b/.test(l) && l.split(/[\s,.]+/).join(".").concat(".").includes(`.${name}.`)));
        const moved = [...files.keys()].find(f => baseOf(f) === name.split(".").at(-1) + ".py" && f !== file);
        return Object.assign(out, { ok: false, file, line: i + 1, column: Math.max(0, lines[i].indexOf(name)) + 1, message: `No module named '${name}' in the explorer${moved ? `; did you mean '${moved.slice(0, -3).replaceAll("/", ".")}'?` : ""}` });
      }
      if (!ids.has(to)) { ids.set(to, "module-" + ids.size); queue.push(to); }
      r.code = r.code.replace(`from ${JSON.stringify(spec + ".js")};`, () => `from "${ids.get(to)}";`);
    }
    out.codes.push([file, r.code]);
    if (main) out.code = r.code; else modules[ids.get(file)] = dataUrl(r.code);
  };
  compile(entry, src, true);
  while (out.ok && queue.length) { const f = queue.shift(); compile(f, files.get(f).text, false); if (out.ok) files.get(f).bad = false; }
  return out;
}
const noProblems = () => $("problems").replaceChildren(text("p", T("No problems have been detected.", "未在檔案中偵測到任何問題。")));
let report = noProblems; // shows the last result
/** `switched`: another file was opened, so a program with an error must not leave the old one running. */
function run(switched = false) {
  clearTimeout(timer); if (!current) return;
  const src = view.state.doc.toString(), began = performance.now(), r = build(src), here = r.ok || r.file === current;
  $("state").className = r.ok ? "" : "bad";
  const ms = (performance.now() - began).toFixed(1);
  $("errors").textContent = $("count").textContent = r.ok ? 0 : 1; $("count").hidden = r.ok;
  files.get(current).bad = !r.ok && here; if (!here) files.get(r.file).bad = true; drawFiles();
  let marks = [];
  if (r.ok) report = () => { $("state").textContent = T(`Compiled in ${ms} ms`, `編譯 ${ms} ms`); noProblems(); };
  else {
    const doc = here ? view.state.doc : EditorState.create({ doc: files.get(r.file).text }).doc, line = doc.line(Math.min(r.line, doc.lines)), units = [...line.text].slice(0, r.column - 1).join("").length, from = line.from + units;
    if (here) marks = [{ from, to: Math.min(line.to, from + Math.max(1, /^\w*/.exec(line.text.slice(units))[0].length)), severity: "error", message: r.message }];
    report = () => {
      $("state").textContent = (here ? "" : r.file + " ") + T(`Line ${r.line}: ${r.message}`, `第 ${r.line} 行：${r.message}`);
      $("problems").replaceChildren(button("", null, () => { if (current !== r.file) show(r.file); goTo(r.line, units + 1); }, icon("error"), text("span", r.message), text("small", `${r.file} [${T(`Ln ${r.line}, Col ${units + 1}`, `第 ${r.line} 行，第 ${units + 1} 欄`)}]`)));
    };
  }
  report(); view.dispatch(setDiagnostics(view.state, marks));
  if (!r.ok) { if (switched) setPreview(hook()); return; }
  setPreview(`${hook()}${importMap(r)}<script type="module">${r.code.replaceAll("</script", "<\\/script")}<\/script>`);
}
addEventListener("message", e => {
  if (e.source !== $("view").contentWindow) return;
  if (e.data.moved) return wake(); if (e.data.leave) return setFull(false);
  if (e.data.ready) { e.source.postMessage({ py2jsTheme: themeColors(), py2jsFull: full }, "*"); return swap?.show(); } // the theme may have changed while it loaded
  // Files dragged onto the preview, and the program there does not want them. The preview keeps getting the drag:
  // if the cover took over halfway, the drop could reach neither.
  if (e.data.drag) return cover(true);
  if (e.data.files) { if ($("drop").hidden) return; $("drop").hidden = true; return e.data.failed ? note(T("The preview cannot read folders. Drop it on the explorer or the editor on the left.", "預覽區無法讀取資料夾，請把它拖到左邊的檔案總管或編輯區。"), true) : void importFiles(e.data.files); }
  const log = $("log"), end = log.scrollHeight - log.scrollTop - log.clientHeight < 20;
  log.append(text("div", e.data.t, e.data.k)); if (log.childElementCount > 1000) log.firstChild.remove(); if (end) log.scrollTop = log.scrollHeight;
});

// ---- import: from a file dialog, or dropped on the page ----
const wanted = path => path.endsWith(".py") && !path.split("/").slice(1, -1).some(d => SKIP.test(d));
// The inputs are part of the page: Safari may drop one made on the fly while its dialog is open, and then nothing happens.
for (const id of ["pick-files", "pick-folder"]) $(id).onchange = e => {
  const list = [...e.target.files].map(f => [f.webkitRelativePath || f.name, f]);
  e.target.value = ""; // so that choosing the same files again counts as a change
  importFiles(list);
};
/** Everything dropped, as [path, File]. Also runs inside the preview, so it uses nothing from outside. A page opened from disk may only read folders through handles, which not every browser has
 * and which crash Chromium in a sandboxed frame such as the preview. */
async function dropped(data, skip) {
  const out = [], roots = [...data.items].filter(i => i.kind === "file").map(i => {
    const entry = i.webkitGetAsEntry?.(); return entry?.isDirectory ? { entry, handle: self === parent ? i.getAsFileSystemHandle?.() : null } : { file: i.getAsFile() }; // before any await: the data is gone afterwards
  });
  const byHandle = async (dir, path) => { for await (const h of dir.values()) if (h.kind === "directory") { if (!skip.test(h.name)) await byHandle(h, `${path}${h.name}/`); } else out.push([path + h.name, h.name.endsWith(".py") ? await h.getFile() : null]); };
  const byEntry = async (dir, path) => {
    const reader = dir.createReader();
    for (let some; (some = await new Promise((ok, no) => reader.readEntries(ok, no))).length;) for (const e of some)
      if (e.isDirectory) { if (!skip.test(e.name)) await byEntry(e, `${path}${e.name}/`); } else out.push([path + e.name, e.name.endsWith(".py") ? await new Promise((ok, no) => e.file(ok, no)) : null]);
  };
  for (const r of roots) {
    if (r.file) { out.push([r.file.name, r.file]); continue; }
    const handle = await r.handle?.catch(() => null);
    await (handle ? byHandle(handle, handle.name + "/") : byEntry(r.entry, r.entry.name + "/"));
  }
  return out;
}
async function importFiles(list) {
  const found = list.filter(([p]) => wanted(p)), got = [], unreadable = [];
  if (!found.length) return note(T("No .py files were found.", "沒有找到 .py 檔案。"));
  for (let i = 0; i < found.length; i += 50) await Promise.all(found.slice(i, i + 50).map(async ([p, f]) => {
    try { got.push([p, new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer()).replace(/\r\n?/g, "\n")]); } catch { unreadable.push(p); }
  }));
  got.sort(([a], [b]) => a < b ? -1 : 1);
  const clash = got.filter(([p, s]) => files.has(p) && files.get(p).text !== s);
  const finish = how => {
    const added = [];
    for (let [p, s] of got) {
      if (clash.some(c => c[0] === p)) {
        if (how === "skip") continue;
        if (how === "both") { let i = 2; const stem = p.slice(0, -3); while (files.has(p = `${stem}_${i}.py`)) i++; }
      }
      const same = files.get(p)?.text === s; if (!same) files.set(p, { text: s, state: null, bad: false });
      added.push(p);
    }
    for (const p of added) files.get(p).bad = !py2js(files.get(p).text, { filename: p }).ok;
    const bad = added.filter(p => files.get(p).bad).length, saved = save(), depth = p => p.split("/").length;
    note([
      T(`Imported ${N(added.length, "file")}.`, `已匯入 ${added.length} 個檔案。`), clash.length && how === "skip" && T(`Skipped ${N(clash.length, "file")} with the same name.`, `略過 ${clash.length} 個同名檔案。`),
      bad && T(`${N(bad, "file")} with syntax that is not supported yet, shown in red in the explorer.`, `${bad} 個檔案含有目前不支援的語法，在檔案總管以紅色標示。`),
      unreadable.length && T(`${N(unreadable.length, "file")} could not be read (not UTF-8): ${unreadable.slice(0, 5).join(", ")}${unreadable.length > 5 ? "…" : ""}`, `${unreadable.length} 個檔案不是 UTF-8 編碼，無法讀取：${unreadable.slice(0, 5).join("、")}${unreadable.length > 5 ? "…" : ""}`),
      !saved && unsavedText(),
    ].filter(Boolean).join("\n"), !!(bad || unreadable.length || !saved));
    if (!added.length) return drawFiles();
    const first = added.filter(p => /^(main|__main__|app)\.py$/.test(baseOf(p))).sort((a, b) => depth(a) - depth(b))[0] ?? added[0];
    if (current === first) current = null; // its old editor state must not come back
    const single = added.filter(p => !p.includes("/")); // files chosen one by one all get a tab; a folder's do not
    if (single.length <= 12) for (const p of single) if (!open.includes(p)) open.push(p);
    toggle("no-side", narrow.matches); show(first);
  };
  if (!clash.length) return finish();
  choose(T(`${N(clash.length, "file")} already here with different contents, such as ${clash[0][0]}`, `${clash.length} 個檔案已存在且內容不同，例如 ${clash[0][0]}`), [[T("Keep both, and rename the imported files", "保留兩者，匯入的檔案另取新名"), () => finish("both")], [T("Replace with the imported files", "用匯入的檔案取代"), () => finish("replace")], [T("Skip these files", "略過這些檔案"), () => finish("skip")]]);
}
let coverTimer;
/** Show where to drop. Called again and again during a drag; when that stops, the drag has left or ended. */
function cover(seeThrough) { if (quick.open) return; $("drop").hidden = false; $("drop").style.pointerEvents = seeThrough ? "none" : ""; $("drop").textContent = seeThrough ? T("Drop to import .py files; drop folders on the left", "放開以匯入 .py 檔案；資料夾請拖到左邊") : T("Drop to import .py files or folders", "放開以匯入 .py 檔案或資料夾"); clearTimeout(coverTimer); coverTimer = setTimeout(() => { $("drop").hidden = true; }, 1000); }
const dropFailed = message => note(T(`The dropped folder could not be read (${message}). Use the Import Folder button instead.`, `無法讀取拖放的資料夾（${message}）。請改用「匯入資料夾」按鈕。`), true);
{
  const files = f => e => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); e.stopPropagation(); f(e); } };
  // The cover takes the events that the editor would otherwise get.
  addEventListener("dragenter", files(() => cover(false)), true); addEventListener("dragover", files(() => cover(false)), true);
  addEventListener("drop", files(e => { $("drop").hidden = true; if (!quick.open) dropped(e.dataTransfer, SKIP).then(importFiles).catch(x => dropFailed(x.message)); }), true);
  $("drop").ondragleave = () => { $("drop").hidden = true; };
}
function deleteFolder(path) {
  const inside = [...files.keys()].filter(n => n.startsWith(path));
  if (!inside.length) return removeFiles([], path);
  ask(T(`Type ${path.slice(0, -1)} to delete it and the ${N(inside.length, "file")} in it`, `輸入 ${path.slice(0, -1)} 確認刪除其中 ${inside.length} 個檔案`), "", n => {
    if (n.trim().replace(/\/$/, "") !== path.slice(0, -1)) return T("The folder name does not match", "資料夾名稱不符");
    removeFiles(inside, path);
  });
}

// ---- layout ----
const root = document.documentElement;
if (!THEMES[root.dataset.theme]) root.dataset.theme = "graphite"; setTheme(root.dataset.theme, false);
function panelTab(id) { for (const p of ["problems", "log"]) { $(p).hidden = p !== id; const b = $("t-" + p); b.setAttribute("aria-selected", p === id); b.tabIndex = p === id ? 0 : -1; } document.querySelector("[data-cmd=clear]").hidden = id !== "log"; }
function toggle(cls, force) {
  root.classList.toggle(cls, force); store.set("layout", JSON.stringify([...root.classList].filter(c => c !== "moving")));
  document.querySelector("#activity [data-cmd=sidebar]").setAttribute("aria-pressed", !root.classList.contains("no-side"));
}
for (const id of ["problems", "log"]) {
  $("t-" + id).onclick = () => panelTab(id);
  $("t-" + id).onkeydown = e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { const o = id === "log" ? "problems" : "log"; panelTab(o); $("t-" + o).focus(); } };
}
for (const s of document.querySelectorAll(".sash")) {
  const v = s.classList.contains("v"), prop = s.dataset.size, box = () => (v ? $("right") : $("panel")).getBoundingClientRect();
  let grab = 0; // from the pointer to the edge, so that the edge does not jump
  const size = px => { const max = v ? $("work").clientWidth - 200 : innerHeight - 220; root.style.setProperty(prop, Math.round(Math.max(v ? 180 : 80, Math.min(max, px))) + "px"); };
  s.onpointerdown = e => { s.setPointerCapture(e.pointerId); s.classList.add("drag"); grab = v ? box().left - e.clientX : box().top - e.clientY; e.preventDefault(); };
  // A captured pointer still reports here while it is over the preview frame.
  s.onpointermove = e => { if (s.classList.contains("drag")) size(v ? box().right - e.clientX - grab : box().bottom - e.clientY - grab); };
  s.onpointerup = s.onpointercancel = () => s.classList.remove("drag");
  s.onkeydown = e => { const d = { ArrowLeft: 20, ArrowUp: 20, ArrowRight: -20, ArrowDown: -20 }[e.key]; if (d) { size((v ? box().width : box().height) + d); e.preventDefault(); } };
}

// ---- command palette ----
const NEW_FILE = `from browser import document
from p5 import *

def setup():
    createCanvas(400, 300)

def draw():
    background(220)
`;
const mac = /Mac|iPhone|iPad/.test(navigator.platform), keys = k => mac ? k.replace("Ctrl+", "⌘").replace("Shift+", "⇧") : k;
const validFolder = n => n && !/^\.+$/.test(n) && !/[/\\]/.test(n);
/** `dir`: the folder to suggest. */
function newFolder(dir = "") {
  ask(T("Folder name, such as games or games/2d", "資料夾名稱，例如 games 或 games/2d"), dir, n => {
    const parts = n.trim().replace(/\/$/, "").split("/").map(p => p.trim()), path = parts.join("/") + "/";
    if (!parts.every(validFolder)) return T("Please enter a valid name", "請輸入有效的名稱"); if (allFolders().includes(path)) return T(`${path.slice(0, -1)} already exists`, `${path.slice(0, -1)} 已經存在`);
    folders.add(path); for (let d = dirOf(path.slice(0, -1)); d; d = dirOf(d.slice(0, -1))) closed.delete(d);
    saveFolders(); toggle("no-side", false); drawFiles(); [...$("files").children].find(l => l.dataset.item === path)?.scrollIntoView({ block: "nearest" });
  });
}
function newFile(dir = "") {
  ask(T("File name, such as game.py or folder/game.py", "檔案名稱，例如 game.py 或 資料夾/game.py"), dir, n => {
    n = n.trim(); if (!n.endsWith(".py")) n += ".py";
    if (!/^([^/\\]*[^/\\.][^/\\]*\/)*[A-Za-z_]\w*\.py$/.test(n)) return T("Use English letters, digits or underscores", "請用英文字母、數字或底線命名"); if (files.has(n)) return T(`${n} already exists`, `${n} 已經存在`);
    files.set(n, { text: NEW_FILE, state: null, bad: false }); save(); show(n);
    view.dispatch({ selection: { anchor: view.state.doc.length - 1 } }); // at the end of draw()
  });
}
/** Put the samples in their own folder. Files that are there already stay as they are. */
function loadSamples() {
  const dir = "samples/", gone = Object.keys(SAMPLES).filter(n => !files.has(dir + n)), first = [...$("files").children].length === 0;
  for (const n of gone) files.set(dir + n, { text: SAMPLES[n], state: null, bad: false });
  const saved = save(); closed.delete(dir); store.set("closed", JSON.stringify([...closed])); toggle("no-side", false);
  if (first && !current) show(dir + "main.py"); else drawFiles();
  [...$("files").children].find(l => l.dataset.item === dir)?.scrollIntoView({ block: "start" });
  if (saved) note(gone.length ? T(`Loaded ${N(gone.length, "sample")} into the samples folder.`, `已載入 ${gone.length} 個範例到 samples 資料夾。`) : T("All samples are already in the samples folder.", "範例都已經在 samples 資料夾裡了。"));
}
const commands = () => ({ // made when needed, in the current language
  run: [T("Run: Run Again", "執行：重新執行"), keys("Ctrl+Enter"), () => run()],
  newFolder: [T("File: New Folder", "檔案：新增資料夾"), "", () => newFolder()],
  move: [T("File: Move to Folder", "檔案：移動到資料夾"), "", () => { const what = selected.size ? [...selected] : current ? [current] : []; if (what.length) askMove(what); }],
  rename: [T("File: Rename Current File", "檔案：重新命名目前的檔案"), "", () => current && renameItem(current)],
  new: [T("File: New File", "檔案：新增檔案"), "", () => newFile()],
  importFiles: [T("File: Import Files", "檔案：匯入檔案（可複選）"), "", () => $("pick-files").click()],
  importFolder: [T("File: Import Folder", "檔案：匯入資料夾"), "", () => $("pick-folder").click()],
  save: [T("File: Download Current File (.py)", "檔案：下載目前的檔案 (.py)"), keys("Ctrl+S"), () => current && saveFiles([current])],
  publish: [T("File: Publish Current File as a Web Page (.zip)", "檔案：將目前的檔案發佈成網頁 (.zip)"), "", () => current && publishFile(current)],
  saveSelected: [T("File: Download Selected Files (.zip)", "檔案：打包下載選取的檔案 (.zip)"), "", () => selected.size ? saveFiles([...selected]) : note(T(`First select files in the explorer with ${mac ? "⌘" : "Ctrl"}-click or Shift-click.`, `請先在檔案總管用 ${mac ? "⌘" : "Ctrl"} 或 Shift 點選檔案。`))],
  saveFolder: [T("File: Download Folder (.zip)", "檔案：打包下載資料夾 (.zip)"), "", () => {
    const all = allFolders(); if (!all.length) return note(T("There are no folders yet.", "還沒有資料夾。"));
    choose(T("Choose a folder to download", "選擇要打包的資料夾"), all.map(d => [d.slice(0, -1), () => saveFolder(d)]));
  }],
  saveAll: [T("File: Download All Files (.zip)", "檔案：打包下載全部檔案 (.zip)"), "", () => saveFolder("")],
  delete: [T("File: Delete Current File", "檔案：刪除目前的檔案"), "", () => current && removeFiles([current])],
  samples: [T("File: Load Samples", "檔案：載入範例"), "", () => loadSamples()],
  goto: [T("Go to Line", "移至行"), "", () => current && ask(T(`Line number, 1 to ${view.state.doc.lines}`, `輸入 1 到 ${view.state.doc.lines} 的行號`), "", n => { if (!/^\d+$/.test(n.trim())) return T("Please enter a number", "請輸入數字"); goTo(+n); })],
  sidebar: [T("View: Toggle Explorer", "檢視：切換檔案總管"), keys("Ctrl+B"), () => toggle("no-side")],
  split: [T("View: Toggle Preview", "檢視：切換預覽"), "", () => toggle("no-right")],
  full: [T("View: Toggle Full Screen Preview", "檢視：切換全螢幕預覽"), keys("Ctrl+Shift+Enter"), () => setFull(!full)],
  panel: [T("View: Toggle Panel", "檢視：切換面板"), keys("Ctrl+J"), () => toggle("no-panel")],
  problems: [T("View: Show Problems", "檢視：顯示問題"), "", () => { toggle("no-panel", false); panelTab("problems"); }],
  log: [T("View: Show Console", "檢視：顯示主控台"), "", () => { toggle("no-panel", false); panelTab("log"); }],
  clear: [T("Console: Clear", "主控台：清除"), "", () => $("log").replaceChildren()],
  theme: [T("Preferences: Color Theme", "喜好設定：佈景主題"), "", () => pickTheme()],
  language: [T("Preferences: Switch to Chinese (中文)", "喜好設定：切換為英文 (English)"), "", () => setLanguage(T("zh-Hant", "en"))],
  palette: [T("Show All Commands", "顯示所有命令"), "F1", () => palette()],
});
const quick = $("quick"), q = $("q");
let items = [], chosen = 0, accept = null, onChoose = null; // onChoose: called when another item is reached
function draw() {
  $("qlist").replaceChildren(...items.map(([label, key, , theme], i) => {
    const li = text("li", ""); li.id = "q" + i; li.setAttribute("role", "option"); li.setAttribute("aria-selected", i === chosen); if (theme) { const w = text("i", "", "swatch"); w.dataset.theme = theme; li.className = "theme"; li.append(w); li.onpointermove = () => { if (chosen !== i) { chosen = i; draw(); } }; } li.append(text("span", label)); if (key) li.append(text("kbd", key)); li.onclick = () => { chosen = i; accept(); }; return li;
  }));
  items.length ? q.setAttribute("aria-activedescendant", "q" + chosen) : q.removeAttribute("aria-activedescendant");
  $("q" + chosen)?.scrollIntoView({ block: "nearest" }); onChoose?.();
}
function openQuick(placeholder, value) { q.placeholder = placeholder; q.setAttribute("aria-label", placeholder); q.value = value; q.readOnly = false; chosen = 0; if (!quick.open) quick.showModal(); q.focus(); q.setSelectionRange(value.length, value.length); }
function palette() {
  const all = [...[...files.keys()].sort(byName).map(n => [n, T("file", "檔案"), () => show(n)]), ...Object.entries(commands()).filter(([k]) => k !== "palette").map(([, v]) => v)];
  const filter = () => { const s = q.value.trim().toLowerCase(); items = all.filter(i => i[0].toLowerCase().includes(s)); chosen = 0; draw(); };
  accept = () => { const i = items[chosen]; if (i) { quick.close(); i[2](); } };
  q.oninput = filter; openQuick(T("Type a file or command name", "輸入檔案或命令名稱"), ""); filter();
}
/** The list of themes; the page shows each one as it is reached, and goes back if none is chosen. */
function pickTheme() {
  const ids = Object.keys(THEMES), was = root.dataset.theme; let done = false;
  items = ids.map(id => [T(THEMES[id][0], THEMES[id][1]), (THEMES[id][2] ? T("Dark", "深色") : T("Light", "淺色")) + (id === was ? T(" · in use", "　使用中") : ""), null, id]); q.oninput = null;
  openQuick(T("Choose a color theme", "選擇佈景主題"), ""); q.readOnly = true; quick.classList.add("clear"); chosen = Math.max(0, ids.indexOf(was));
  onChoose = () => setTheme(ids[chosen], false); draw();
  accept = () => { done = true; setTheme(ids[chosen], true); quick.close(); };
  quick.addEventListener("close", () => { onChoose = null; quick.classList.remove("clear"); if (!done) setTheme(was, false); }, { once: true });
}
/** Ask for one line of text; done() returns a message to refuse it. */
function ask(placeholder, value, done) {
  items = []; q.oninput = () => { items = []; draw(); };
  accept = () => { const no = done(q.value); if (no) { items = [[no, ""]]; draw(); } else quick.close(); };
  openQuick(placeholder, value); draw();
}
/** Pick one of a few answers; Escape does nothing. */
function choose(question, answers) {
  items = answers.map(([label, run]) => [label, "", run]); q.oninput = null;
  accept = () => { quick.close(); items[chosen][2](); };
  openQuick(question, ""); q.readOnly = true; draw();
}
q.onkeydown = e => {
  if (e.isComposing) return;
  if (e.key === "Enter") { e.preventDefault(); accept(); }
  else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length) { e.preventDefault(); chosen = (chosen + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length; draw(); }
};
quick.onclick = e => { if (e.target === quick) quick.close(); };
quick.onclose = () => { if (document.activeElement === document.body || quick.contains(document.activeElement)) view.focus(); };
// ---- the preview in full screen ----
let full = false, idleTimer;
/** Show the way out for a moment. */
function wake() { clearTimeout(idleTimer); $("out").classList.remove("idle"); idleTimer = setTimeout(() => $("out").classList.add("idle"), 2000); }
function setFull(on) {
  if (on === full) return; full = on;
  if (on) { toggle("no-right", false); $("out").requestFullscreen?.().catch(() => { /* it still fills the window, as on iPhone */ }); }
  else if (document.fullscreenElement) document.exitFullscreen();
  $("out").classList.toggle("full", on); wake();
  for (const f of $("stage").children) f.contentWindow.postMessage({ py2jsFull: on }, "*");
  on ? $("view").focus() : view.focus(); // the keyboard goes to the program
}
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) setFull(false); });
$("out").addEventListener("pointermove", () => { if (full) wake(); });
/** Nothing restarts: the program in the preview goes on. */
function setLanguage(lang) {
  pageLanguage(lang); try { localStorage.setItem("p5.py.lang", lang); } catch { /* not remembered */ }
  const effects = words.reconfigure(phrases()); extensions = extensions.map(e => e.compartment === words ? words.of(phrases()) : e);
  for (const f of files.values()) if (f.state) f.state = f.state.update({ effects }).state;
  view.dispatch({ effects }); $("note").replaceChildren(); report(); if (current) showPosition(); drawFiles();
}
// ---- right-click menus ----
const menu = $("menu"); let menuBack = null;
function closeMenu(refocus) { if (menu.hidden) return; menu.hidden = true; for (const l of $("files").querySelectorAll(".ctx")) l.classList.remove("ctx"); if (refocus) (menuBack?.isConnected ? menuBack : view).focus(); }
/** Items are [label, function, shortcut], or null for a line. */
function openMenu(e, items) {
  e.preventDefault(); e.stopPropagation(); closeMenu(); menuBack = document.activeElement;
  menu.replaceChildren(...items.map(i => {
    if (!i) return document.createElement("hr");
    const b = button("", null, () => { closeMenu(true); i[1](); }, text("span", i[0])); if (i[2]) b.append(text("kbd", i[2]));
    b.setAttribute("role", "menuitem"); b.tabIndex = -1; b.onpointermove = () => b.focus(); return b;
  }));
  menu.hidden = false;
  const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : (r => ({ x: r.left + 30, y: r.bottom }))(e.target.getBoundingClientRect()), box = menu.getBoundingClientRect(); // from the keyboard there is no position
  menu.style.left = Math.max(4, Math.min(at.x, innerWidth - box.width - 4)) + "px"; menu.style.top = Math.max(4, Math.min(at.y, innerHeight - box.height - 4)) + "px";
  menu.firstChild.focus({ preventScroll: true });
}
menu.onkeydown = e => {
  const all = [...menu.querySelectorAll("button")], i = all.indexOf(document.activeElement), go = { ArrowDown: i + 1, ArrowUp: i - 1 + all.length, Home: 0, End: all.length - 1 }[e.key];
  if (go !== undefined) { e.preventDefault(); all[go % all.length].focus(); } else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
};
menu.oncontextmenu = e => e.preventDefault();
addEventListener("pointerdown", e => { if (!menu.contains(e.target)) closeMenu(); }, true);
addEventListener("blur", () => closeMenu()); addEventListener("resize", () => closeMenu()); $("side").addEventListener("scroll", () => closeMenu());
$("side").oncontextmenu = e => {
  const li = e.target.closest("#files li"), item = li?.dataset.item, many = selected.has(item) && selected.size > 1 ? [...selected] : null;
  const run = k => commands()[k][2];
  openMenu(e, !li ? [
    [T("New File", "新增檔案"), run("new")], [T("New Folder", "新增資料夾"), run("newFolder")], null, [T("Import Files…", "匯入檔案…"), run("importFiles")], [T("Import Folder…", "匯入資料夾…"), run("importFolder")], null,
    [T("Download All Files (.zip)", "打包下載全部檔案 (.zip)"), run("saveAll")], null, [T("Load Samples", "載入範例"), run("samples")],
  ] : many ? [
    [T(`Download ${many.length} Files (.zip)`, `打包下載 ${many.length} 個檔案 (.zip)`), () => saveFiles(many)], null, [T("Move to Folder…", "移動到資料夾…"), () => askMove(many)], null, [T(`Delete ${many.length} Files`, `刪除 ${many.length} 個檔案`), () => removeFiles(many)],
  ] : item.endsWith("/") ? [
    [T("New File Here", "在此新增檔案"), () => newFile(item)], [T("New Folder Here", "在此新增資料夾"), () => newFolder(item)], null, [T("Download Folder (.zip)", "打包下載資料夾 (.zip)"), () => saveFolder(item)], null,
    [T("Rename…", "重新命名…"), () => renameItem(item)], [T("Move to Folder…", "移動到資料夾…"), () => askMove([item])], null, [T("Delete Folder", "刪除資料夾"), () => deleteFolder(item)],
  ] : [
    [T("Open", "開啟"), () => show(item)], null, [T("Download (.py)", "下載 (.py)"), () => saveFiles([item]), item === current ? commands().save[1] : ""], [T("Publish as a Web Page (.zip)", "發佈成網頁 (.zip)"), () => publishFile(item)], [T("Download All Files (.zip)", "打包下載全部檔案 (.zip)"), run("saveAll")], null,
    [T("Rename…", "重新命名…"), () => renameItem(item)], [T("Move to Folder…", "移動到資料夾…"), () => askMove([item])], null, [T("Delete", "刪除"), () => removeFiles([item])],
  ]);
  for (const l of $("files").children) if (many ? many.includes(l.dataset.item) : l === li) l.classList.add("ctx");
};
function tabMenu(e, n) {
  openMenu(e, [
    [T("Close", "關閉"), () => closeTab(n)], ...open.length > 1 ? [[T("Close Other Tabs", "關閉其他分頁"), () => { open = [n]; show(n); }]] : [], [T("Close All Tabs", "關閉全部分頁"), () => showNothing()], null,
    [T("Download (.py)", "下載 (.py)"), () => saveFiles([n]), n === current ? commands().save[1] : ""], [T("Publish as a Web Page (.zip)", "發佈成網頁 (.zip)"), () => publishFile(n)], [T("Rename…", "重新命名…"), () => renameItem(n)], [T("Move to Folder…", "移動到資料夾…"), () => askMove([n])],
  ]);
}

for (const b of document.querySelectorAll("[data-cmd]")) b.onclick = () => commands()[b.dataset.cmd][2]();
$("center").onclick = palette;
addEventListener("keydown", e => {
  const mod = mac ? e.metaKey : e.ctrlKey, k = e.key.toLowerCase();
  if (full && e.key === "Escape") return setFull(false);
  const cmd = mod && e.shiftKey && k === "enter" ? "full" : e.key === "F1" || mod && e.shiftKey && k === "p" ? "palette" : mod && !e.shiftKey && !e.altKey ? { b: "sidebar", j: "panel", p: "palette", s: "save" }[k] : null;
  if (cmd) { e.preventDefault(); if (!quick.open) commands()[cmd][2](); }
}, true);

for (const k of ["text", "en", "zh"]) delete $("state").dataset[k]; // "Loading" is over
for (const cl of store.get("layout", [])) root.classList.add(cl);
toggle("no-side", narrow.matches || root.classList.contains("no-side")); panelTab("log");
if (files.size) show(files.has("main.py") ? "main.py" : [...files.keys()].sort(byName)[0]); else showNothing();
