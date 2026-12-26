// lib.dom.d.ts -> typings/browser/__init__.pyi (VS Code, Pyright)
//              -> web/dom.json                 (completion in the web editor)
//              -> src/browser_names.txt        (names the compiler accepts)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, ".."), lib = path.dirname(createRequire(import.meta.url).resolve("typescript"));
const S = ts.SyntaxKind;
const PY_KEYWORDS = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
// WebIDL integers that TypeScript flattens to `number`; only used where a value is read.
const INTS = new Set(`length size status button buttons detail keyCode charCode tabIndex selectedIndex nodeType readyState childElementCount
clientWidth clientHeight clientTop clientLeft offsetWidth offsetHeight offsetTop offsetLeft scrollWidth scrollHeight naturalWidth naturalHeight
innerWidth innerHeight outerWidth outerHeight videoWidth videoHeight availWidth availHeight colorDepth cellIndex rowIndex sectionRowIndex index
colSpan rowSpan maxLength minLength rows cols selectionStart selectionEnd lastModified hardwareConcurrency maxTouchPoints pointerId identifier
setTimeout setInterval requestAnimationFrame rangeCount bufferedAmount loaded total errorCode`.split(/\s+/));
// JavaScript itself, not described by the DOM library.
const JS_GLOBALS = "Array ArrayBuffer Atomics BigInt Boolean DataView Date Error Float32Array Float64Array Function Int16Array Int32Array Int8Array Intl JSON Map Math Number Object Promise Proxy RangeError Reflect RegExp Set SharedArrayBuffer String Symbol SyntaxError TypeError Uint16Array Uint32Array Uint8Array Uint8ClampedArray WeakMap WeakRef WeakSet WebAssembly decodeURI decodeURIComponent encodeURI encodeURIComponent globalThis isFinite isNaN parseFloat parseInt queueMicrotask".split(" ");

// ---- collect ----
const interfaces = new Map(), aliases = new Map(), vars = new Map(), functions = new Map();
for (const f of ["lib.dom.d.ts", "lib.dom.iterable.d.ts"]) {
  const src = ts.createSourceFile(f, readFileSync(path.join(lib, f), "utf8"), ts.ScriptTarget.Latest, true);
  for (const n of src.statements) {
    if (ts.isInterfaceDeclaration(n)) {
      const i = interfaces.get(n.name.text) ?? interfaces.set(n.name.text, { name: n.name.text, params: n.typeParameters ?? [], bases: [], members: [], doc: docOf(n) }).get(n.name.text);
      for (const h of n.heritageClauses ?? []) i.bases.push(...h.types);
      i.members.push(...n.members);
    } else if (ts.isTypeAliasDeclaration(n)) aliases.set(n.name.text, n);
    else if (ts.isVariableStatement(n)) for (const d of n.declarationList.declarations) vars.set(d.name.text, { type: d.type, doc: docOf(n) });
    else if (ts.isFunctionDeclaration(n)) functions.set(n.name.text, [...functions.get(n.name.text) ?? [], n]);
  }
}
function docOf(n) {
  const d = n.jsDoc?.at(-1); if (!d) return null;
  let text = typeof d.comment === "string" ? d.comment : ts.getTextOfJSDocComment(d.comment) ?? "";
  const mdn = /\[MDN Reference\]\((.*?)\)/.exec(text)?.[1];
  text = text.replace(/\[MDN Reference\].*/s, "").replace(/\*\*|`/g, "").replace(/\s+/g, " ").trim();
  const tag = (d.tags ?? []).find(t => t.tagName.text === "deprecated");
  return { text, mdn, deprecated: !!tag };
}
const nameOf = n => n && (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n)) ? n.text : null;
const ctorType = name => { const t = vars.get(name)?.type; return t && ts.isTypeLiteralNode(t) ? t : null; };
const isClassVar = name => !!ctorType(name)?.members.some(m => nameOf(m.name) === "prototype");
const callSig = i => i.members.length && i.members.every(ts.isCallSignatureDeclaration) ? i.members[0] : null;
const baseNames = i => i.bases.map(b => b.expression.text).filter(b => interfaces.has(b));
/** WebIDL dictionaries: plain option objects, never instances of anything. */
const isDict = memo(name => {
  const i = interfaces.get(name);
  if (!i || isClassVar(name) || /(EventMap|NameMap)$/.test(name)) return false;
  return i.members.every(m => ts.isPropertySignature(m) && !m.modifiers?.length || ts.isAccessor(m)) && baseNames(i).every(isDict)
    && (i.members.some(m => m.questionToken || ts.isAccessor(m)) || i.bases.length > 0 && baseNames(i).length > 0 || /(Init|Options|Dictionary|Configuration)$/.test(name));
});
function memo(f) { const m = new Map(); return k => { if (!m.has(k)) { m.set(k, false); m.set(k, f(k)); } return m.get(k); }; }
/** name -> type node for event maps and tag name maps, including inherited entries. */
const mapOf = memo(name => {
  const i = interfaces.get(name), out = new Map();
  for (const b of baseNames(i)) for (const [k, v] of mapOf(b)) out.set(k, v);
  for (const m of i.members) if (ts.isPropertySignature(m)) out.set(nameOf(m.name), m.type);
  return out;
});
const isMap = name => interfaces.has(name) && /(EventMap|NameMap)$/.test(name);

// ---- types ----
const uniq = a => [...new Set(a)];
/** env: type parameter name -> Python text, or { map, key } while expanding `K extends keyof Map`. */
function py(t, env = {}, out = false) {
  if (!t) return "Any";
  const go = x => py(x, env, out);
  switch (t.kind) {
    case S.StringKeyword: case S.TemplateLiteralType: return "str";
    case S.NumberKeyword: return "float";
    case S.BigIntKeyword: return "int";
    case S.BooleanKeyword: return "bool";
    case S.VoidKeyword: case S.UndefinedKeyword: return "None";
    case S.NeverKeyword: return "Never";
    case S.ParenthesizedType: case S.TypeOperator: return go(t.type);
    case S.ArrayType: return out ? `list[${go(t.elementType)}]` : `Sequence[${go(t.elementType)}]`;
    case S.TupleType: return `tuple[${t.elements.map(go).join(", ")}]`;
    case S.LiteralType: {
      const l = t.literal;
      if (l.kind === S.NullKeyword) return "None";
      if (l.kind === S.TrueKeyword || l.kind === S.FalseKeyword) return "bool";
      if (ts.isStringLiteral(l)) return `Literal[${JSON.stringify(l.text)}]`;
      return /^\d+$/.test(l.text) ? `Literal[${l.text}]` : "float";
    }
    case S.UnionType: {
      const parts = uniq(t.types.map(go).flatMap(x => /^[^[]*$/.test(x) ? x.split(" | ") : [x]));
      if (parts.includes("Any")) return parts.includes("None") && out ? "Any | None" : "Any";
      const lits = parts.filter(p => /^Literal\[[^|]*\]$/.test(p)), rest = parts.filter(p => !lits.includes(p));
      if (lits.length) rest.unshift(`Literal[${lits.map(l => l.slice(8, -1)).join(", ")}]`);
      return rest.sort((a, b) => (a === "None") - (b === "None")).join(" | ");
    }
    case S.IntersectionType: return go(t.types.find(x => ts.isTypeReferenceNode(x)) ?? t.types[0]);
    case S.FunctionType: return callable(t, env);
    case S.IndexedAccessType: {
      const o = t.objectType.typeName?.text, k = t.indexType.typeName?.text;
      return env[k]?.map === o && o ? go(env[k].value) : "Any";
    }
    case S.TypeReference: {
      const n = t.typeName.text, args = t.typeArguments ?? [];
      if (n in env) return typeof env[n] === "string" ? env[n] : `Literal[${env[n].keys.map(k => JSON.stringify(k)).join(", ")}]`;
      switch (n) {
        case "Promise": case "PromiseLike": return `Awaitable[${go(args[0])}]`;
        case "Array": case "ReadonlyArray": return out ? `list[${go(args[0])}]` : `Sequence[${go(args[0])}]`;
        case "Iterable": return `Iterable[${go(args[0])}]`;
        case "Record": return `dict[${go(args[0])}, ${go(args[1])}]`;
        case "Date": case "Function": case "Object": return "Any";
        case "EventListenerOrEventListenerObject": case "EventListener": return "_Handler[Event]";
      }
      if (aliases.has(n)) {
        const a = aliases.get(n);
        if (a.typeParameters) return "Any";
        if (n.startsWith("GL") || a.type.kind === S.NumberKeyword) return "float";
        return n;
      }
      const i = interfaces.get(n);
      if (!i || isMap(n)) return "Any";
      if (callSig(i)) return callable(callSig(i), env);
      if (!i.params.length || isDict(n)) return n;
      return `${n}[${i.params.map((p, x) => args[x] ? go(args[x]) : p.default ? go(p.default) : p.constraint ? go(p.constraint) : "Any").join(", ")}]`;
    }
  }
  return "Any";
}
const realParams = f => f.parameters.filter(p => p.name.text !== "this");
/** JavaScript ignores surplus arguments, so callbacks may take fewer. */
function callable(f, env) {
  const ps = realParams(f).filter(p => !p.dotDotDotToken).map(p => py(p.type, env, true));
  if (f.type?.kind === S.TypePredicate) return "Any";
  const raw = py(f.type, env), ret = raw === "None" || raw === "Any" ? "object" : raw;
  if (ps.length === 1) return ret === "object" ? `_Handler[${ps[0]}]` : `Callable[[${ps[0]}], ${ret}] | Callable[[], ${ret}]`;
  if (!ps.length) return `Callable[[], ${ret}]`;
  return ps.map((_, i) => `Callable[[${ps.slice(0, ps.length - i).join(", ")}], ${ret}]`).concat(`Callable[[], ${ret}]`).join(" | ");
}
/** The dictionary type a parameter accepts, if any. */
function dictOf(t) {
  if (!t) return null;
  if (ts.isUnionTypeNode(t)) return t.types.map(dictOf).find(Boolean) ?? null;
  return ts.isTypeReferenceNode(t) && isDict(t.typeName.text) ? t.typeName.text : null;
}
/** Expand a signature into Python ones: [{ params, ret }]. */
function signatures(f, retOf = null, base = {}) {
  let envs = [base];
  for (const p of f.typeParameters ?? []) {
    const n = p.name.text, c = p.constraint, m = c?.kind === S.TypeOperator && c.type.typeName?.text;
    if (m && isMap(m)) {
      if (/Deprecated/.test(m)) return [];
      const groups = new Map();
      for (const [k, v] of mapOf(m)) { const t = py(v, {}, true); groups.has(t) ? groups.get(t).keys.push(k) : groups.set(t, { map: m, keys: [k], value: v }); }
      envs = envs.flatMap(e => [...groups.values()].map(g => ({ ...e, [n]: g })));
    } else envs = envs.map(e => ({ ...e, [n]: py(p.default ?? c, e, true) }));
  }
  return envs.flatMap(env => {
    const ps = realParams(f), last = ps.at(-1), d = last && !last.dotDotDotToken ? dictOf(last.type) : null;
    const one = (p, i, required) => p.dotDotDotToken ? `*${ident(p.name.text)}: ${py(p.type.elementType ?? p.type, env)}`
      : `${ident(p.name.text)}: ${py(p.type, env)}${p.questionToken && !required ? " = ..." : ""}`;
    const slash = a => { const i = a.findIndex(x => x.startsWith("*")); return !a.length || i === 0 ? a : i < 0 ? [...a, "/"] : [...a.slice(0, i), "/", ...a.slice(i)]; };
    const ret = retOf ?? py(f.type, env, true), sig = [{ params: slash(ps.map((p, i) => one(p, i))), ret }];
    // Keyword arguments become the trailing options object, so everything before it is required.
    if (d) sig.push({ params: [...slash(ps.slice(0, -1).map((p, i) => one(p, i, true))), `**${ident(last.name.text)}: Unpack[${d}]`], ret });
    return sig;
  });
}
const ident = n => PY_KEYWORDS.has(n) || n === "self" ? n + "_" : n;

// ---- Python stub ----
const L = [];
const doc = (d, pad) => {
  if (!d?.text && !d?.mdn) return [];
  const t = [d.text, d.mdn].filter(Boolean).join("\n\n" + pad).replace(/\\/g, "\\\\").replace(/"""/g, "'''");
  return [`${pad}"""${t}${t.endsWith('"') ? " " : ""}"""`];
};
function emitDefs(name, sigs, d, pad, { self = true, dec = [] } = {}) {
  sigs = [...new Map(sigs.map(s => [s.params.join(), s])).values()];
  sigs.forEach((s, i) => {
    if (sigs.length > 1) L.push(`${pad}@overload`);
    for (const x of dec) L.push(pad + x);
    if (d?.deprecated) L.push(`${pad}@deprecated("deprecated")`);
    const head = `${pad}def ${name}(${[...self ? [self === true ? "self" : self] : [], ...s.params].join(", ").replace(/^(self|cls), \//, "$1")}) -> ${s.ret}:`;
    const body = i === 0 ? doc(d, pad + "    ") : [];
    if (body.length) L.push(head, ...body, `${pad}    ...`); else L.push(`${head} ...`);
  });
}
const order = [], seen = new Set();
/** C3 linearization, or null if Python would reject these bases. */
const mros = new Map();
function mro(name, bases) {
  const seqs = [...bases.map(b => [...mros.get(b)]), [...bases]], out = [name];
  for (;;) {
    const live = seqs.filter(s => s.length); if (!live.length) return out;
    const h = live.map(s => s[0]).find(h => !live.some(s => s.indexOf(h) > 0)); if (!h) return null;
    out.push(h); for (const s of seqs) if (s[0] === h) s.shift();
  }
}
const bases = new Map();
function visit(name) {
  if (seen.has(name)) return; seen.add(name);
  const i = interfaces.get(name); if (isMap(name) || callSig(i)) return;
  let bs = uniq(baseNames(i)).filter(b => !isMap(b) && !callSig(interfaces.get(b))); bs.forEach(visit);
  bs.sort((a, b) => isClassVar(b) - isClassVar(a));
  bs = bs.filter(b => !bs.some(o => o !== b && mros.get(o).includes(b)));
  let m = mro(name, bs); while (!m) { bs = bs.slice(0, -1); m = mro(name, bs); }
  mros.set(name, m); bases.set(name, bs); order.push(name);
}
[...interfaces.keys()].forEach(visit);

const intRet = (n, t) => INTS.has(n) ? t.replace(/\bfloat\b/, "int") : t;
/** Members of an interface grouped by name, without event methods a base class already covers. */
function membersOf(name) {
  const groups = new Map();
  const usesMap = i => i.members.find(m => nameOf(m.name) === "addEventListener" && m.typeParameters)?.typeParameters[0].constraint.type.typeName.text;
  const mine = usesMap(interfaces.get(name)), covered = mine && mros.get(name).slice(1).some(b => usesMap(interfaces.get(b)) === mine);
  for (const m of interfaces.get(name).members) {
    const n = nameOf(m.name); if (n === null) continue;
    if (covered && /^(add|remove)EventListener$/.test(n)) continue;
    groups.has(n) ? groups.get(n).push(m) : groups.set(n, [m]);
  }
  return groups;
}
const hasMember = (name, n) => mros.get(name).some(b => interfaces.get(b).members.some(m => nameOf(m.name) === n));
function emitDict(name) {
  const i = interfaces.get(name), before = L.length + 1;
  L.push(`class ${name}(${bases.get(name).length ? bases.get(name).join(", ") + ", total=False" : "TypedDict, total=False"}):`, ...doc(i.doc, "    "));
  const env = Object.fromEntries(i.params.map(p => [p.name.text, "Any"]));
  for (const [n, ms] of membersOf(name)) {
    if (PY_KEYWORDS.has(n) || !/^\w+$/.test(n)) continue;
    const m = ms[0], t = py(ms.find(ts.isSetAccessor)?.parameters[0].type ?? m.type, env); L.push(`    ${n}: ${m.questionToken || ts.isAccessor(m) ? t : `Required[${t}]`}`);
  }
  if (L.length === before) L.push("    ...");
}
function emitClass(name) {
  const i = interfaces.get(name), start = L.length + 1, ctor = ctorType(name);
  const tp = i.params.length ? `[${i.params.map(p => `${p.name.text}${p.constraint ? `: ${py(p.constraint)}` : ""}${p.default ? ` = ${py(p.default)}` : ""}`).join(", ")}]` : "";
  const env = Object.fromEntries(i.params.map(p => [p.name.text, p.name.text]));
  const bs = bases.get(name).map(b => { // carry type arguments through
    const r = i.bases.find(x => x.expression.text === b); return r.typeArguments ? `${b}[${r.typeArguments.map(a => py(a, env, true)).join(", ")}]` : b;
  });
  if (name === "Window") bs.push("_Constructors");
  L.push(`class ${name}${tp}${bs.length ? `(${bs.join(", ")})` : ""}:`, ...doc(i.doc ?? vars.get(name)?.doc, "    "));
  const groups = membersOf(name);
  const news = ctor?.members.filter(ts.isConstructSignatureDeclaration) ?? [];
  if (news.length) emitDefs("__init__", news.flatMap(n => signatures(n, "None")), null, "    ");
  for (const [n, ms] of groups) {
    if (PY_KEYWORDS.has(n) || !/^\w+$/.test(n)) continue;
    const m = ms[0], d = docOf(m), fns = ms.filter(ts.isMethodSignature);
    if (fns.length) { emitDefs(n, fns.flatMap(f => signatures(f, null, env)), d, "    "); continue; }
    const setter = ms.find(ts.isSetAccessor), getter = ms.find(ts.isGetAccessor), prop = ms.find(ts.isPropertySignature);
    const fnType = prop?.type && !setter && !getter ? prop.type : null;
    const type = intRet(n, py(fnType ?? getter?.type, env, true));
    const ro = prop ? prop.modifiers?.some(x => x.kind === S.ReadonlyKeyword) : !setter;
    L.push("    @property"); if (d?.deprecated) L.push('    @deprecated("deprecated")');
    const body = doc(d, "        "), head = `    def ${n}(self) -> ${type}${prop?.questionToken && !/None$/.test(type) ? " | None" : ""}:`;
    if (body.length) L.push(head, ...body, "        ..."); else L.push(head + " ...");
    if (!ro) L.push(`    @${n}.setter`, `    def ${n}(self, value: ${py(setter ? setter.parameters[0].type : prop.type, env)}, /) -> None: ...`);
  }
  for (const m of ctor?.members ?? []) { // static members, unless an instance member has the name
    const n = nameOf(m.name); if (!n || n === "prototype" || hasMember(name, n) || PY_KEYWORDS.has(n)) continue;
    if (ts.isMethodSignature(m)) { if (!ctor.members.some(o => o !== m && nameOf(o.name) === n && o.pos < m.pos)) emitDefs(n, ctor.members.filter(o => nameOf(o.name) === n).flatMap(f => signatures(f)), docOf(m), "    ", { self: false, dec: ["@staticmethod"] }); }
    else L.push(`    ${n}: ClassVar[${py(m.type, {}, true)}]`);
  }
  const has = n => groups.has(n), indexes = i.members.filter(ts.isIndexSignatureDeclaration);
  const num = indexes.find(x => x.parameters[0].type.kind === S.NumberKeyword), str = indexes.find(x => x.parameters[0].type.kind === S.StringKeyword);
  const itf = i.members.find(m => ts.isMethodSignature(m) && m.name && ts.isComputedPropertyName(m.name) && /Symbol\.iterator/.test(m.name.getText()));
  const item = num ? py(num.type, env, true) : null;
  if (name !== "Window") {
    if (num) L.push(`    def __getitem__(self, index: int, /) -> ${item}: ...`);
    const each = itf ? py(itf.type.typeArguments?.[0], env, true) : item;
    if (each) L.push(`    def __iter__(self) -> Iterator[${each}]: ...`);
    if (num && has("length") || has("length") && itf || has("size")) L.push("    def __len__(self) -> int: ...");
    if (str) {
      const t = py(str.type, env, true);
      if (!num) L.push(`    def __getitem__(self, name: str, /) -> ${t}: ...`);
      L.push(`    def __setitem__(self, name: str, value: ${t}, /) -> None: ...`, `    def __getattr__(self, name: str, /) -> ${t}: ...`, `    def __setattr__(self, name: str, value: ${t}, /) -> None: ...`);
    }
  }
  if (L.length === start) L.push("    pass");
}
const classVars = [...vars.keys()].filter(isClassVar);
L.push("# Generated by tools/gen-dom.mjs from TypeScript's lib.dom.d.ts (Apache-2.0). Do not edit.",
  "# pyright: reportIncompatibleMethodOverride=false, reportIncompatibleVariableOverride=false, reportOverlappingOverload=false",
  "from collections.abc import Awaitable, Callable, Iterable, Iterator, Sequence",
  "from typing import Any, ClassVar, Literal, Never, Required, TypedDict, Unpack, overload",
  "from typing_extensions import deprecated", "",
  "type _Handler[E] = Callable[[E], object] | Callable[[], object]", "");
for (const n of order) { if (isDict(n)) emitDict(n); else emitClass(n); }
for (const [n, a] of aliases) if (!a.typeParameters && !n.startsWith("GL")) L.push(`type ${n} = ${py(a.type)}`);
const instances = [...vars].filter(([n]) => !isClassVar(n) && !functions.has(n) && !["name"].includes(n) && !PY_KEYWORDS.has(n));
for (const n of classVars) L.push(`_${n} = ${n}`);
L.push("class _Constructors:", ...classVars.map(n => `    ${n} = _${n}`));
const legacy = [];
const known = new Set([...classVars, ...instances.map(x => x[0]), ...functions.keys(), "console"]);
for (const [n, v] of instances) {
  if (aliases.has(n)) { legacy.push(n); known.delete(n); continue; } // old spellings such as webkitURL
  if (interfaces.has(n)) { L.push(`${n}: Any`); continue; }
  let t = ts.isTypeLiteralNode(v.type) ? "Any" : intRet(n, py(v.type, {}, true)); if (n === "window" || n === "self") t = "Window";
  L.push(`${n}: ${t}`);
}
for (const [n, fs] of functions) if (!PY_KEYWORDS.has(n)) emitDefs(n, fs.flatMap(f => signatures(f)).map(s => ({ ...s, ret: intRet(n, s.ret) })), docOf(fs[0]), "", { self: false });
for (const n of JS_GLOBALS) if (!known.has(n) && !interfaces.has(n) && !aliases.has(n)) { L.push(`${n}: Any`); known.add(n); }
const helpers = `def to_js(value: Any, /) -> Any:
    """Convert dicts, sets and lists to JavaScript objects."""
    ...
def from_js(value: Any, /) -> Any:
    """Convert JavaScript objects and Maps to dicts."""
    ...
@overload
def must_query[T: Element](selector: str, type: type[T], root: ParentNode = ...) -> T:
    """The first element matching selector. Raises LookupError if there is none, TypeError if it is not of the given type."""
    ...
@overload
def must_query(selector: str, *, root: ParentNode = ...) -> HTMLElement: ...`;
const tags = new Map();
for (const [k, v] of mapOf("HTMLElementTagNameMap")) { const t = py(v); tags.set(t, [...tags.get(t) ?? [], k]); }
L.push(helpers.replace("@overload\ndef must_query(", [...tags].map(([t, ks]) => `@overload\ndef must_query(selector: Literal[${ks.map(k => JSON.stringify(k)).join(", ")}], *, root: ParentNode = ...) -> ${t}: ...`).join("\n") + "\n@overload\ndef must_query("));
for (const n of ["to_js", "from_js", "must_query"]) known.add(n);
mkdirSync(path.join(root, "typings/browser"), { recursive: true });
writeFileSync(path.join(root, "typings/browser/__init__.pyi"), L.join("\n") + "\n");
writeFileSync(path.join(root, "src/browser_names.txt"), [...known].sort().join("\n") + "\n");

// ---- editor data ----
// Types are written: "Name", "Promise<T>", "T[]". "~Map" means: look the first argument up in maps[Map].
const busy = new Set(); // aliases being expanded, some are recursive
const short = (t, env = {}) => {
  if (!t) return "";
  switch (t.kind) {
    case S.StringKeyword: return "str"; case S.NumberKeyword: return "number"; case S.BooleanKeyword: return "bool";
    case S.ParenthesizedType: case S.TypeOperator: return short(t.type, env);
    case S.ArrayType: { const e = short(t.elementType, env); return e && e + "[]"; }
    case S.LiteralType: return ts.isStringLiteral(t.literal) ? "str" : "";
    case S.UnionType: return uniq(t.types.map(x => short(x, env)).filter(Boolean))[0] ?? "";
    case S.IntersectionType: return short(t.types[0], env);
    case S.TypeReference: {
      const n = t.typeName.text, a = t.typeArguments ?? [];
      if (n in env) return env[n];
      if (n === "Promise") return `Promise<${short(a[0], env)}>`;
      if (n === "Array" || n === "ReadonlyArray") return short(a[0], env) + "[]";
      if (aliases.has(n)) return n.startsWith("GL") ? "number" : aliases.get(n).typeParameters || busy.has(n) ? "" : (busy.add(n), [short(aliases.get(n).type, env), busy.delete(n)][0]);
      const i = interfaces.get(n); if (!i || callSig(i) || isMap(n) || isDict(n)) return "";
      return a.length && i.members.some(ts.isIndexSignatureDeclaration) ? `${n}<${short(a[0], env)}>` : n;
    }
  }
  return "";
};
const optionsOf = fs => { for (const f of fs) { const d = dictOf(realParams(f).at(-1)?.type); if (d) return d; } };
const show = f => `(${realParams(f).map(p => `${p.dotDotDotToken ? "*" : ""}${p.name.text}${p.questionToken ? "?" : ""}: ${p.type.getText().replace(/\s+/g, " ").slice(0, 60)}`).join(", ")})`;
function fnInfo(fs, env) {
  const o = { k: "f", s: show(fs.at(-1)) }, main = fs.at(-1), over = fs.find(f => f.typeParameters?.[0]?.constraint?.kind === S.TypeOperator);
  const own = { ...env }; for (const p of main.typeParameters ?? []) own[p.name.text] = short(p.default ?? p.constraint, env);
  const r = short(main.type, own); if (r) o.t = r;
  if (over) {
    const map = over.typeParameters[0].constraint.type.typeName.text;
    if (/EventMap$/.test(map)) o.ev = map; else if (/HTMLElementTagNameMap/.test(map)) o.tag = /NodeListOf/.test(over.type.getText()) ? "list" : "one";
  }
  const lits = fs.map(f => [realParams(f)[0]?.type, f.type]).filter(([p]) => p && ts.isLiteralTypeNode(p) && ts.isStringLiteral(p.literal));
  if (lits.length) o.lit = Object.fromEntries(lits.map(([p, t]) => [p.literal.text, short(t, env)]));
  const d = optionsOf(fs); if (d) o.o = d;
  return o;
}
const describe = (o, d) => { if (d?.text) o.d = d.text.slice(0, 220); if (d?.deprecated) o.x = 1; return o; };
const data = { types: {}, dicts: {}, maps: {}, globals: {} };
for (const n of order) {
  const i = interfaces.get(n);
  if (isDict(n)) { data.dicts[n] = { b: bases.get(n), m: Object.fromEntries([...membersOf(n)].map(([k, [m]]) => [k, (m.type ?? m.parameters[0].type).getText().replace(/\s+/g, " ").slice(0, 80)])) }; continue; }
  const env = Object.fromEntries(i.params.map((p, x) => [p.name.text, x === 0 && i.members.some(ts.isIndexSignatureDeclaration) ? "$1" : ""])), m = {};
  for (const [k, ms] of membersOf(n)) {
    if (PY_KEYWORDS.has(k) || !/^\w+$/.test(k)) continue;
    const fs = ms.filter(ts.isMethodSignature), p = ms.find(ts.isPropertySignature) ?? ms.find(ts.isGetAccessor);
    m[k] = describe(fs.length ? fnInfo(fs, env) : { k: "p", t: short(p?.type, env) }, docOf(ms[0]));
  }
  for (const s of ctorType(n)?.members ?? []) { const k = nameOf(s.name); if (k && k !== "prototype" && !m[k] && !hasMember(n, k)) m[k] = { ...describe(ts.isMethodSignature(s) ? fnInfo([s], {}) : { k: "p", t: short(s.type) }, docOf(s)), st: 1 }; }
  const e = { m }, idx = i.members.find(x => ts.isIndexSignatureDeclaration(x) && x.parameters[0].type.kind === S.NumberKeyword);
  if (bases.get(n).length) e.b = bases.get(n); if (idx && n !== "Window") e.i = short(idx.type, env);
  data.types[n] = e;
}
for (const n of interfaces.keys()) if (/EventMap$/.test(n) || n === "HTMLElementTagNameMap") data.maps[n] = Object.fromEntries([...mapOf(n)].map(([k, v]) => [k, short(v)]));
for (const n of [...known].sort()) {
  if (isClassVar(n)) { const c = ctorType(n).members.filter(ts.isConstructSignatureDeclaration); data.globals[n] = describe({ k: "c", t: n, s: c.length ? show(c.at(-1)) : "()", ...optionsOf(c) && { o: optionsOf(c) } }, interfaces.get(n)?.doc); }
  else if (functions.has(n)) data.globals[n] = describe(fnInfo(functions.get(n), {}), docOf(functions.get(n)[0]));
  else data.globals[n] = describe({ k: "p", t: n === "window" || n === "self" || n === "globalThis" ? "Window" : short(vars.get(n)?.type) }, vars.get(n)?.doc);
}
Object.assign(data.globals, { to_js: { k: "f", s: "(value)", d: "把 dict、set、list 轉成 JavaScript 物件。" }, from_js: { k: "f", s: "(value)", d: "把 JavaScript 物件轉成 dict。" }, must_query: { k: "f", s: "(selector, type?, root=document)", t: "HTMLElement", tag: "one", d: "取得符合的第一個元素；找不到或型別不符時丟出例外。" } });
writeFileSync(path.join(root, "web/dom.json"), JSON.stringify(data));
console.log(`${order.length} types, ${known.size} global names${legacy.length ? `; skipped ${legacy.join(", ")}` : ""}`);
