// p5's type declarations -> typings/p5/__init__.pyi (VS Code, Pyright)
//                        -> web/p5.json              (completion in the web editor)
//                        -> src/p5_names.txt         (names the compiler accepts; "!name" is a function the sketch defines, "~name" needs p5.sound)
// and copies the library itself to web/p5.min.js.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { classes as sound, functions as soundFunctions } from "./p5-sound.mjs";

const root = path.resolve(import.meta.dirname, ".."), lib = path.join(root, "node_modules/p5"), S = ts.SyntaxKind;
const version = JSON.parse(readFileSync(path.join(lib, "package.json"), "utf8")).version;
const src = ts.createSourceFile("p5.d.ts", readFileSync(path.join(lib, "types/p5.d.ts"), "utf8"), ts.ScriptTarget.Latest, true);
const PY_KEYWORDS = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
const HANDLERS = "setup draw mousePressed mouseReleased mouseClicked doubleClicked mouseMoved mouseDragged mouseWheel keyPressed keyReleased keyTyped windowResized deviceMoved deviceTurned deviceShaken".split(" ");
const INTS = new Set("width height frameCount windowWidth windowHeight displayWidth displayHeight keyCode floor ceil hour minute second day month year unchar getRowCount getColumnCount".split(" "));
// Python's own names win over p5's after `from p5 import *`; the compiler has the list.
const BUILTINS = new Set([...readFileSync(path.join(root, "src/tables.rs"), "utf8").matchAll(/pub const (?:BUILTINS|EXCEPTIONS): &\[&str\] = &\[([\s\S]*?)\];/g)].flatMap(m => [...m[1].matchAll(/"(\w+)"/g)].map(x => x[1])));
const dom = JSON.parse(readFileSync(path.join(root, "web/dom.json"), "utf8"));

// ---- collect ----
const consts = new Map(), classes = new Map(), interfaces = new Set(); let P5;
for (const n of src.statements) {
  if (ts.isVariableStatement(n)) for (const d of n.declarationList.declarations) if (!d.name.text.startsWith("__")) consts.set(d.name.text, d.type);
  if (ts.isClassDeclaration(n)) P5 = n;
  if (ts.isModuleDeclaration(n)) for (const m of n.body.statements) {
    if (ts.isClassDeclaration(m)) classes.set(m.name.text.replace(/^__/, ""), m);
    else if (ts.isInterfaceDeclaration(m)) interfaces.add(m.name.text);
  }
}
const isStatic = m => m.modifiers?.some(x => x.kind === S.StaticKeyword), isPrivate = n => !/^[A-Za-z]\w*$/.test(n) || PY_KEYWORDS.has(n);
function group(c) {
  const g = new Map();
  for (const m of c.members) { const n = m.name?.text; if (!n || isPrivate(n) || !ts.isMethodDeclaration(m) && !ts.isPropertyDeclaration(m)) continue; g.has(n) ? g.get(n).push(m) : g.set(n, [m]); }
  return g;
}
function docOf(n) {
  const d = n.jsDoc?.at(-1), t = d && (typeof d.comment === "string" ? d.comment : ts.getTextOfJSDocComment(d.comment));
  return clean(t ?? "");
}
function clean(t) {
  return t.trim().split(/\n\s*\n/)[0].replace(/<[^>]*>/g, "").replace(/`/g, "").replace(/\s+/g, " ").trim();
}
const api = group(P5);
for (const n of [...api.keys()]) if (HANDLERS.includes(n) || n === "p5" || isStatic(api.get(n)[0]) && api.get(n).every(ts.isMethodDeclaration)) api.delete(n);

// ---- p5.sound: compare the hand-written signatures with the library ----
const soundDir = path.join(root, "vendor/p5.sound"), soundText = readFileSync(path.join(soundDir, "p5.sound.js"), "utf8"), soundDocs = {};
{
  const s = ts.createSourceFile("p5.sound.js", soundText, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS), declared = new Map(), found = new Map(), fns = new Set(), old = new Set();
  const walk = n => {
    if (ts.isClassDeclaration(n) && n.name) declared.set(n.name.text, n);
    if (ts.isVariableDeclaration(n) && /^createDeprecatedClass\(/.test(n.initializer?.getText() ?? "")) old.add(n.name.text);
    if (ts.isBinaryExpression(n)) { const l = n.left.getText(), c = /^p5\.(\w+)$/.exec(l), f = /^p5\.prototype\.(\w+)$/.exec(l); if (c) found.set(c[1], n.right); if (f) fns.add(f[1]); }
    ts.forEachChild(n, walk);
  };
  walk(s);
  const classDoc = n => { const at = soundText.search(new RegExp(`@class ${n}\\b`)); return at < 0 ? "" : clean(soundText.slice(soundText.lastIndexOf("/**", at) + 3, at).replace(/^\s*\*/gm, "")); };
  const problems = [...fns].filter(f => !soundFunctions[f]), real = new Map(Object.entries(sound).map(([n, c]) => [c.real ?? n, [n, c]]));
  for (const [n, r] of found) {
    if (old.has(r.getText())) continue;
    if (!real.has(n)) { problems.push(n); continue; }
    const [name, c] = real.get(n), node = ts.isClassExpression(r) ? r : declared.get(r.getText());
    soundDocs[name] = classDoc(n);
    const has = new Set(node.members.filter(ts.isMethodDeclaration).map(m => { soundDocs[`${name}.${m.name.text}`] = docOf(m); return m.name.text; }));
    for (const m of new Set([...has, ...Object.keys(c.m ?? {})])) if (m !== "amp" && has.has(m) !== !!c.m?.[m]) problems.push(`${n}.${m}`);
  }
  for (const n of real.keys()) if (!found.has(n)) problems.push(n);
  for (const n of [...Object.keys(sound), ...Object.keys(soundFunctions)]) if (api.has(n) || classes.has(n)) problems.push(`${n} is also in p5`);
  if (problems.length) throw new Error(`tools/p5-sound.mjs does not match p5.sound: ${problems.join(", ")}`);
  soundDocs["SoundSource.amp"] = soundDocs["Gain.amp"] = soundDocs["SoundNode.amp"];
}

// ---- types ----
const uniq = a => [...new Set(a)], refName = t => t.typeName.getText().replace(/^(p5|P5)\./, "").replace(/^__/, "");
const constOf = t => consts.get(t.exprName.getText().replace(/^(p5|P5)\./, "").replace(/^__/, ""));
function py(t, out = false) {
  if (!t) return "Any";
  const go = x => py(x, out);
  switch (t.kind) {
    case S.StringKeyword: return "_str"; case S.NumberKeyword: return "_float"; case S.BooleanKeyword: return "_bool";
    case S.VoidKeyword: case S.UndefinedKeyword: return "None";
    case S.ParenthesizedType: case S.TypeOperator: return go(t.type);
    case S.ArrayType: return out ? `_list[${go(t.elementType)}]` : `Sequence[${go(t.elementType)}]`;
    case S.TupleType: return "Any";
    case S.LiteralType: return t.literal.kind === S.NullKeyword ? "None" : ts.isStringLiteral(t.literal) ? `Literal[${JSON.stringify(t.literal.text)}]` : ts.isNumericLiteral(t.literal) ? `Literal[${t.literal.text}]` : "_bool";
    case S.TypeQuery: { const c = constOf(t); return c && !ts.isTypeQueryNode(c) ? go(c) : "Any"; }
    case S.FunctionType: return "Callable[..., _object]";
    case S.UnionType: {
      const p = uniq(t.types.map(go).flatMap(x => /\[/.test(x) ? [x] : x.split(" | "))); if (p.includes("Any")) return "Any";
      const lits = p.filter(x => x.startsWith("Literal[")), rest = p.filter(x => !lits.includes(x));
      return [...lits.length ? [`Literal[${lits.map(l => l.slice(8, -1)).join(", ")}]`] : [], ...rest.sort((a, b) => (a === "None") - (b === "None"))].join(" | ");
    }
    case S.TypeReference: {
      const n = refName(t), a = t.typeArguments ?? [];
      if (n === "Promise") return `Awaitable[${go(a[0])}]`;
      if (n === "Array") return out ? `_list[${go(a[0])}]` : `Sequence[${go(a[0])}]`;
      if (n === "Function") return "Callable[..., _object]";
      if (classes.has(n)) return n;
      return dom.types[n] ? `_dom.${n}` : "Any";
    }
  }
  return "Any";
}
const isOptions = t => t && (ts.isTypeLiteralNode(t) || t.kind === S.ObjectKeyword);
const ident = n => (n = n.replace(/\W/g, ""), PY_KEYWORDS.has(n) || n === "self" ? n + "_" : n);
function signature(f, ret) {
  const ps = f.parameters.filter(p => p.name.text !== "this"), last = ps.at(-1);
  let optional = false; // Python wants every parameter after an optional one to be optional too
  const list = ps.map(p => {
    if (p.dotDotDotToken) return `*${ident(p.name.text)}: ${py(p.type.elementType ?? p.type)}`;
    optional ||= !!p.questionToken; return `${ident(p.name.text)}: ${py(p.type)}${optional ? " = ..." : ""}`;
  });
  const slash = a => { const i = a.findIndex(x => x.startsWith("*")); return !a.length || i === 0 ? a : i < 0 ? [...a, "/"] : [...a.slice(0, i), "/", ...a.slice(i)]; };
  const sigs = [{ params: slash(list), ret }];
  if (isOptions(last?.type) && !last.dotDotDotToken) sigs.push({ params: [...slash(list.slice(0, -1)), `**${ident(last.name.text)}: Any`], ret });
  return sigs;
}

// ---- Python stub ----
const L = [];
const quote = (d, pad) => d ? [`${pad}"""${d.replace(/\\/g, "\\\\").replace(/"""/g, "'''")}${d.endsWith('"') ? " " : ""}"""`] : [];
function emit(name, sigs, d, pad, self, dec) {
  sigs = [...new Map(sigs.map(s => [s.params.join(), s])).values()];
  sigs.forEach((s, i) => {
    if (sigs.length > 1) L.push(`${pad}@overload`);
    if (dec) L.push(pad + dec);
    const params = [...self ? ["self"] : [], ...s.params].join(", ").replace(/^self, \//, "self");
    L.push(`${pad}def ${name}(${params}) -> ${s.ret}:`, ...i ? [] : quote(d, pad + "    "), `${pad}    ...`);
  });
}
const ret = (n, f) => { const r = py(f.type, true); return INTS.has(n) ? r.replace("_float", "_int") : r; };
L.push(`# Generated by tools/gen-p5.mjs from p5 ${version}'s type declarations (LGPL-2.1). Do not edit.`,
  "# pyright: reportIncompatibleMethodOverride=false, reportIncompatibleVariableOverride=false, reportOverlappingOverload=false, reportInconsistentOverload=false",
  "from builtins import bool as _bool, float as _float, int as _int, list as _list, map as _map, object as _object, str as _str",
  "from collections.abc import Awaitable, Callable, Iterable, Sequence", "from typing import Any, Literal, Self, overload", "import browser as _dom", "");
const baseOf = c => { const b = c.heritageClauses?.[0]?.types[0].expression.getText().replace(/^p5\./, ""); return classes.has(b) ? b : null; };
const OPERATORS = `    def __add__(self, other: Vector, /) -> Vector: ...
    def __sub__(self, other: Vector, /) -> Vector: ...
    def __mul__(self, other: _float, /) -> Vector: ...
    def __rmul__(self, other: _float, /) -> Vector: ...
    def __truediv__(self, other: _float, /) -> Vector: ...
    def __neg__(self) -> Vector: ...`;
const ordered = [], visit = n => { if (ordered.includes(n)) return; const b = baseOf(classes.get(n)); if (b) visit(b); ordered.push(n); };
[...classes.keys()].forEach(visit);
for (const n of ordered) {
  const c = classes.get(n), b = baseOf(c), start = L.length + 1; L.push(`class ${n}${b ? `(${b})` : ""}:`);
  const news = c.members.filter(ts.isConstructorDeclaration);
  if (news.length) emit("__init__", news.flatMap(f => signature(f, "None")), docOf(c), "    ", true);
  for (const [k, ms] of group(c)) {
    // A name can be both static and not (Vector.add(a, b) and v.add(b)); type checkers get both forms.
    const fs = ms.filter(ts.isMethodDeclaration), own = fs.filter(f => !isStatic(f));
    if (!fs.length) L.push(`    ${k}: ${INTS.has(k) ? "_int" : py(ms[0].type, true)}`);
    else if (own.length === fs.length) emit(k, fs.flatMap(f => signature(f, ret(k, f))), docOf(fs[0]), "    ", true);
    else if (!own.length) emit(k, fs.flatMap(f => signature(f, ret(k, f))), docOf(fs[0]), "    ", false, "@staticmethod");
    else L.push(`    ${k}: Any`);
  }
  if (n === "Vector") L.push(OPERATORS);
  if (L.length === start) L.push("    pass");
}
for (const [n, ms] of api) {
  const fs = ms.filter(ts.isMethodDeclaration);
  if (n === "map") {
    const [s] = signature(fs[0], "_float");
    L.push("@overload", `def map(${s.params.join(", ")}) -> _float:`, ...quote(docOf(fs[0]), "    "), "    ...", "@overload", "def map[T, R](function: Callable[[T], R], iterable: Iterable[T], /) -> _map[R]: ...");
  } else if (fs.length) emit(n, fs.flatMap(f => signature(f, ret(n, f))), docOf(fs[0]), "", false);
  else if (n === "drawingContext") L.push(`${n}: Any`); // 2D or WebGL, depending on createCanvas
  else L.push(`${n}: ${INTS.has(n) ? "_int" : py(consts.get(n) ?? ms[0].type, true)}`);
}
const withSlash = p => p ? `${p}, /` : "";
for (const [n, c] of Object.entries(sound)) {
  L.push(`class ${n}${c.b ? `(${c.b})` : ""}:`, ...quote(soundDocs[n], "    "));
  if (c.new !== undefined) L.push(`    def __init__(self${c.new ? ", " + withSlash(c.new) : ""}) -> None: ...`);
  for (const [k, t] of Object.entries(c.props ?? {})) L.push(`    ${k}: ${t}`);
  for (const [k, [ps, r = "None"]] of Object.entries(c.m ?? {})) L.push(`    def ${k}(self${ps ? ", " + withSlash(ps) : ""}) -> ${r}:`, ...quote(soundDocs[`${n}.${k}`], "        "), "        ...");
}
for (const [n, [ps, r, d]] of Object.entries(soundFunctions)) L.push(`def ${n}(${withSlash(ps)}) -> ${r}:`, ...quote(d, "    "), "    ...");
const soundNames = [...Object.keys(sound).filter(n => !sound[n].real), ...Object.keys(soundFunctions)];
const names = [...new Set([...api.keys(), ...classes.keys(), ...soundNames])].sort(), star = names.filter(n => !BUILTINS.has(n) || n === "map");
L.push(`__all__ = [${star.map(n => JSON.stringify(n)).join(", ")}]`);
mkdirSync(path.join(root, "typings/p5"), { recursive: true });
writeFileSync(path.join(root, "typings/p5/__init__.pyi"), L.join("\n") + "\n");
writeFileSync(path.join(root, "src/p5_names.txt"), [...HANDLERS.map(h => "!" + h), ...names.map(n => soundNames.includes(n) ? "~" + n : n)].join("\n") + "\n");

// ---- editor data: the format of dom.json, with p5's own types named p5_X ----
const short = t => {
  if (!t) return "";
  switch (t.kind) {
    case S.StringKeyword: return "str"; case S.NumberKeyword: return "number"; case S.BooleanKeyword: return "bool";
    case S.ArrayType: { const e = short(t.elementType); return e && e + "[]"; }
    case S.LiteralType: return ts.isStringLiteral(t.literal) ? "str" : "";
    case S.TypeQuery: { const c = constOf(t); return c && !ts.isTypeQueryNode(c) ? short(c) : ""; }
    case S.UnionType: return uniq(t.types.map(short).filter(Boolean))[0] ?? "";
    case S.TypeReference: { const n = refName(t); return n === "Promise" ? `Promise<${short(t.typeArguments?.[0])}>` : classes.has(n) ? `p5_${n}` : dom.types[n] ? n : ""; }
  }
  return "";
};
const show = f => `(${f.parameters.map(p => `${p.dotDotDotToken ? "*" : ""}${p.name.text}${p.questionToken ? "?" : ""}`).join(", ")})`;
function entry(ms) {
  const fs = ms.filter(ts.isMethodDeclaration), d = docOf(ms[0]).slice(0, 220), o = {};
  if (fs.length) { o.k = "f"; o.s = fs.map(show).sort((a, b) => b.length - a.length)[0]; const t = fs.map(f => short(f.type)).find(Boolean); if (t) o.t = t; }
  else { o.k = "p"; o.t = short(consts.get(ms[0].name.text) ?? ms[0].type); }
  if (d) o.d = d; if (isStatic(ms[0])) o.st = 1; return o;
}
const data = { types: {}, globals: {}, handlers: HANDLERS, star };
for (const n of ordered) { const c = classes.get(n), b = baseOf(c); data.types[`p5_${n}`] = { ...b && { b: [`p5_${b}`] }, m: Object.fromEntries([...group(c)].map(([k, ms]) => [k, entry(ms)])) }; }
for (const [n, ms] of api) data.globals[n] = { ...entry(ms), st: undefined };
for (const [n, c] of classes) { const f = c.members.find(ts.isConstructorDeclaration); data.globals[n] = { k: "c", t: `p5_${n}`, s: f ? show(f) : "()", d: docOf(c) || undefined }; }
const plain = ps => `(${ps.replace(/Literal\[[^\]]*\]/g, "").split(", ").filter(Boolean).map(p => p.split(":")[0] + (p.includes("=") ? "?" : "")).join(", ")})`;
const result = r => ({ _float: "number", _int: "number", _bool: "bool", "Sequence[_float]": "number[]", "Awaitable[SoundFile]": "Promise<p5_SoundFile>" })[r];
const about = (k, ps, r, d) => ({ k, s: plain(ps), t: result(r), d: d?.slice(0, 220) || undefined });
for (const [n, c] of Object.entries(sound)) {
  data.types[`p5_${n}`] = { ...c.b && { b: [`p5_${c.b}`] }, m: Object.fromEntries(Object.entries(c.props ?? {}).map(([k, t]) => [k, { k: "p", t: result(t) }]).concat(Object.entries(c.m ?? {}).map(([k, [ps, r]]) => [k, about("f", ps, r, soundDocs[`${n}.${k}`])]))) };
  if (!c.real) data.globals[n] = { ...about("c", c.new, "", soundDocs[n]), t: `p5_${n}` };
}
for (const [n, [ps, r, d]] of Object.entries(soundFunctions)) data.globals[n] = about("f", ps, r, d);
writeFileSync(path.join(root, "web/p5.json"), JSON.stringify(data));
copyFileSync(path.join(lib, "lib/p5.esm.min.js"), path.join(root, "web/p5.min.js"));
copyFileSync(path.join(soundDir, "p5.sound.min.js"), path.join(root, "web/p5.sound.min.js"));
console.log(`p5 ${version}: ${names.length} names, ${classes.size} types, ${soundNames.length} from p5.sound; Python's own ${names.filter(n => !star.includes(n)).join(", ")} kept`);
