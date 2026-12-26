// Completion for Python code that uses the DOM: finds out what an expression is by
// reading the syntax tree, with the DOM described by dom.json. No editor code in here.

const PY = {
  str: "capitalize casefold center count endswith find format index isalnum isalpha isdigit islower isspace isupper join ljust lower lstrip partition removeprefix removesuffix replace rfind rjust rpartition rsplit rstrip split splitlines startswith strip swapcase title upper zfill",
  list: "append clear copy count extend index insert pop remove reverse sort",
  dict: "clear copy get items keys pop popitem setdefault update values",
  set: "add clear copy difference discard intersection isdisjoint issubset issuperset pop remove symmetric_difference union update",
};
for (const k in PY) PY[k] = PY[k].split(" ");
const STR_LIST = new Set(["split", "rsplit", "splitlines"]), STR_STR = new Set("capitalize casefold center format join ljust lower lstrip removeprefix removesuffix replace rjust rstrip strip swapcase title upper zfill".split(" "));
const BUILTINS = "abs all any bool callable chr dict divmod enumerate filter float format getattr hasattr hex int isinstance iter len list map max min next ord pow print range repr reversed round set setattr sorted str sum tuple type zip Exception KeyError IndexError RuntimeError TypeError ValueError".split(" ");
const KEYWORDS = "and as assert async await break class continue def del elif else except finally for from global if import in is lambda None nonlocal not or pass raise return True False try while with yield".split(" ");
const RESULTS = { len: "int", int: "int", ord: "int", float: "float", str: "str", repr: "str", chr: "str", list: "list", sorted: "list", dict: "dict", set: "set", input: "str" };
const MODULES = ["browser", "p5", "math", "json", "random", "time", "asyncio", "functools", "collections", "dataclasses", "typing"];

/** Completion at a position. Right after a dot the code is not valid yet, so it is read as if a name followed. */
export function completeAt(analyze, parse, text, pos, explicit, current) {
  if (text[pos - 1] !== ".") return (current ?? analyze(parse(text), text)).complete(pos, explicit);
  const t = text.slice(0, pos) + "_" + text.slice(pos), r = analyze(parse(t), t).complete(pos + 1, explicit);
  return r && r.from === pos ? r : null;
}

export function createAnalyzer(dom, p5) {
  dom = { ...dom, types: { ...dom.types, ...p5.types } };
  const LIBS = { browser: dom.globals, p5: p5.globals }, star = new Set(p5.star), SHADOWED = new Set(["map"]); // map() is Python's or p5's
  /** All members of a DOM type, own ones first. */
  function members(name, out = new Map()) {
    const t = dom.types[name]; if (!t) return out;
    for (const k in t.m) if (!out.has(k)) out.set(k, { ...t.m[k], from: name });
    for (const b of t.b ?? []) members(b, out);
    if (name === "Window") for (const k in dom.globals) if (!out.has(k) && dom.globals[k].k === "c") out.set(k, dom.globals[k]);
    return out;
  }
  const split = t => { const m = /^(\w+)<(.*)>$/.exec(t); return m ? [m[1], m[2]] : [t, ""]; };
  function member(type, name) {
    const [t, arg] = split(type), m = members(t).get(name);
    return m && m.t?.includes("$1") ? { ...m, t: m.t.replace("$1", arg) } : m;
  }
  function itemOf(type) {
    if (type?.endsWith("[]")) return type.slice(0, -2);
    const [t, arg] = split(type ?? "");
    for (let n = t; dom.types[n]; n = dom.types[n].b?.[0]) if (dom.types[n].i) return dom.types[n].i.replace("$1", arg);
    return type === "str" ? "str" : null;
  }

  /** An analysis of one document. Types are strings; "type:X" is the class X itself, "py:X" a class in this file. */
  return function analyze(tree, text) {
    const src = n => text.slice(n.from, n.to), kids = n => { const r = []; for (let c = n.firstChild; c; c = c.nextSibling) r.push(c); return r; };
    let p5star = false; const imports = new Map(), classes = new Map(), scopes = new Map(), handlers = new Map();
    const scopeOf = n => { for (let p = n.parent; p; p = p.parent) if (/^(FunctionDefinition|LambdaExpression|ClassDefinition|Script)$/.test(p.name)) return p; return tree.topNode; };
    const same = (a, b) => a && b && a.from === b.from && a.to === b.to && a.name === b.name;
    const key = n => `${n.name}:${n.from}`;
    const bind = (scope, name, value) => { const k = key(scope); if (!scopes.has(k)) scopes.set(k, new Map()); const m = scopes.get(k); if (!m.has(name)) m.set(name, []); m.get(name).push(value); };
    const nameOfDef = n => { const v = n.getChild("VariableName"); return v ? src(v) : ""; };
    const enclosingClass = fn => { const b = fn.parent, c = b?.name === "DecoratedStatement" ? b.parent?.parent : b?.parent; return c?.name === "ClassDefinition" ? c : null; };
    const args = call => { // positional and keyword arguments of a CallExpression
      const list = call.getChild("ArgList"), pos = [], kw = new Map(); if (!list) return { pos, kw, list };
      const c = kids(list).filter(x => !/^[(),]$/.test(x.name));
      for (let i = 0; i < c.length; i++) if (c[i + 1]?.name === "AssignOp") { kw.set(src(c[i]), c[i + 2]); i += 2; } else pos.push(c[i]);
      return { pos, kw, list };
    };
    const strOf = n => n?.name === "String" ? /^[a-zA-Z]*("""|'''|"|')([\s\S]*)\1$/.exec(src(n))?.[2] ?? null : null;

    // One pass to record every binding; types are worked out on demand.
    tree.iterate({ enter(ref) {
      const n = ref.node;
      switch (n.name) {
        case "ImportStatement": {
          const m = /^from\s+([\w.]+)\s+import\s+([\s\S]*)$/.exec(src(n));
          if (m) for (const part of m[2].replace(/[()\\]|#.*/g, " ").split(",")) {
            const p = /^\s*(\w+)(?:\s+as\s+(\w+))?\s*$/.exec(part); if (p) imports.set(p[2] ?? p[1], { module: m[1], name: p[1] }); else if (m[1] === "p5" && part.trim() === "*") p5star = true;
          } else for (const p of src(n).replace(/^import\s+/, "").split(",")) { const q = /^\s*([\w.]+)(?:\s+as\s+(\w+))?/.exec(p); if (q) imports.set(q[2] ?? q[1].split(".")[0], { module: q[1], name: null }); }
          return false;
        }
        case "ClassDefinition": classes.set(nameOfDef(n), n); bind(scopeOf(n), nameOfDef(n), { cls: nameOfDef(n) }); break;
        case "FunctionDefinition": bind(scopeOf(n), nameOfDef(n), { fn: n }); break;
        case "ParamList": {
          const f = n.parent, c = kids(n).filter(x => !/^[(),]$/.test(x.name)); let index = 0;
          for (let i = 0; i < c.length; i++) if (c[i].name === "VariableName") {
            const ann = c[i + 1]?.name === "TypeDef" ? c[i + 1] : null, d = c[ann ? i + 2 : i + 1]?.name === "AssignOp" ? c[ann ? i + 3 : i + 2] : null;
            bind(f, src(c[i]), { param: index++, fn: f, ann, value: d });
            i += (ann ? 1 : 0) + (d ? 2 : 0);
          }
          break;
        }
        case "AssignStatement": {
          const c = kids(n), eq = c.findIndex(x => x.name === "AssignOp"), ann = c.find(x => x.name === "TypeDef"), v = eq >= 0 ? c.at(-1) : null;
          if (c[0].name === "VariableName" && c[1]?.name !== ",") bind(scopeOf(n), src(c[0]), { ann, value: v });
          if (c[0].name === "MemberExpression" && /^self\.\w+$/.test(src(c[0]))) {
            const k = enclosingClass(scopeOf(n)); if (k) bind(k, src(c[0]), { ann, value: v });
          }
          break;
        }
        case "ForStatement": case "ComprehensionExpression": case "ArrayComprehensionExpression": case "DictionaryComprehensionExpression": case "SetComprehensionExpression": {
          const c = kids(n);
          c.forEach((x, i) => { if (x.name === "for" && c[i + 1]?.name === "VariableName" && c[i + 2]?.name === "in") bind(scopeOf(n), src(c[i + 1]), { item: c[i + 3] }); });
          break;
        }
        case "NamedExpression": { const c = kids(n); bind(scopeOf(n), src(c[0]), { value: c.at(-1) }); break; }
        case "CallExpression": { // which event does a handler receive?
          const f = n.firstChild; if (f?.name !== "MemberExpression" || !/\.addEventListener$/.test(src(f))) break;
          const { pos } = args(n), ev = strOf(pos[0]); if (ev !== null && pos[1]) handlers.set(pos[1].name === "LambdaExpression" ? key(pos[1]) : src(pos[1]), { ev, call: n });
        }
      }
    } });

    const active = new Set();
    const guard = (k, f) => { if (active.has(k) || active.size > 40) return null; active.add(k); try { return f(); } finally { active.delete(k); } };
    function annotation(n) {
      const t = src(n).replace(/^:\s*|["']/g, "").replace(/\s*\|\s*None\b|^Optional\[(.*)\]$/g, "$1").trim(), base = /^[\w.]+/.exec(t)?.[0].split(".").at(-1);
      const own = p5.types["p5_" + base] && (p5star || /^p5\./.test(t) || imports.get(base)?.module === "p5") && !classes.has(base) && !(imports.has(base) && imports.get(base).module !== "p5"); if (own) return "p5_" + base;
      const el = /^(?:list|List|Sequence|NodeListOf)\[(\w+)\]$/.exec(t); if (el && dom.types[el[1]]) return base === "NodeListOf" ? `NodeListOf<${el[1]}>` : el[1] + "[]";
      if (!base) return null; if (dom.types[base]) return base; if (classes.has(base)) return "py:" + base;
      return PY[base] || base === "int" || base === "float" ? base : null;
    }
    const eventType = (recv, ev) => { for (const [k, m] of members(split(recv ?? "")[0])) if (k === "addEventListener") return dom.maps[m.ev]?.[ev] ?? "Event"; return "Event"; };
    function valueOf(b) {
      if (b.cls) return "type:py:" + b.cls;
      if (b.fn && b.param === undefined) return "fn";
      if (b.ann) { const t = annotation(b.ann); if (t) return t; }
      if (b.item) return itemOf(typeOf(b.item));
      if (b.param !== undefined) {
        const cls = b.fn.name === "FunctionDefinition" ? enclosingClass(b.fn) : null;
        if (cls && b.param === 0) return "py:" + nameOfDef(cls);
        const h = b.fn.name === "LambdaExpression" ? handlers.get(key(b.fn)) : handlers.get(cls ? `self.${nameOfDef(b.fn)}` : nameOfDef(b.fn));
        if (h && b.param === (cls ? 1 : 0)) return eventType(typeOf(h.call.firstChild.firstChild), h.ev);
      }
      return b.value ? typeOf(b.value) : null;
    }
    const first = bs => { for (const b of bs ?? []) { const t = valueOf(b); if (t) return t; } return null; };
    function lookup(name, at) {
      for (let s = scopeOf(at); s; s = s.name === "Script" ? null : scopeOf(s)) {
        if (s.name === "ClassDefinition" && !same(s, scopeOf(at))) continue;
        const b = scopes.get(key(s))?.get(name); if (b) return { bindings: b };
      }
      return imports.has(name) ? { imported: imports.get(name) } : p5star && star.has(name) && !SHADOWED.has(name) ? { imported: { module: "p5", name } } : null;
    }
    const global = g => g ? g.k === "c" ? "type:" + g.t : g.k === "f" ? "fn" : g.t || null : null;
    /** What describes `recv.name`. */
    function memberInfo(recv, name) {
      if (!recv) return null;
      if (LIBS[recv]) return LIBS[recv][name];
      const own = /^(?:type:)?py:(.*)$/.exec(recv);
      if (own) {
        const c = classes.get(own[1]); if (!c) return null;
        const f = scopes.get(key(c))?.get(name), a = scopes.get(key(c))?.get("self." + name);
        if (f?.[0].fn) return { k: "f", node: f[0].fn };
        if (f || a) return { k: "p", t: first(f ?? a) ?? "" };
        const base = c.getChild("ArgList")?.getChild("VariableName"); return base ? guard("base" + c.from, () => memberInfo(classes.has(src(base)) ? "py:" + src(base) : src(base), name)) : null;
      }
      if (recv.startsWith("type:")) { const m = member(recv.slice(5), name); return m?.st ? m : null; }
      return member(recv, name) ?? null;
    }
    function returns(info, call) {
      const { pos, kw } = args(call), lit = strOf(pos[0]);
      if (info.node) return null;
      if (info.lit && lit !== null && info.lit[lit]) return info.lit[lit];
      if (info.tag) {
        const cls = kw.get("type") ?? pos[1]; // must_query("#x", HTMLInputElement)
        if (cls && info.s?.includes("type?")) { const t = typeOf(cls); if (t?.startsWith("type:")) return t.slice(5); }
        const t = dom.maps.HTMLElementTagNameMap[lit] ?? (info.tag === "list" ? "Element" : info.t); return info.tag === "list" ? `NodeListOf<${t}>` : t;
      }
      return info.t || null;
    }
    function typeOf(n) {
      if (!n) return null;
      return guard(key(n) + n.to, () => {
        switch (n.name) {
          case "String": case "FormatString": case "ContinuedString": return "str";
          case "Number": return /^[\d_]+$/.test(src(n)) ? "int" : "float";
          case "ArrayExpression": case "ArrayComprehensionExpression": return "list";
          case "DictionaryExpression": case "DictionaryComprehensionExpression": return "dict";
          case "SetExpression": case "SetComprehensionExpression": return "set";
          case "ParenthesizedExpression": case "NamedExpression": return typeOf(n.name === "NamedExpression" ? n.lastChild : n.firstChild.nextSibling);
          case "ConditionalExpression": return typeOf(n.firstChild) ?? typeOf(n.lastChild);
          case "BinaryExpression": { const o = src(n.firstChild.nextSibling); return o === "or" || o === "and" ? typeOf(n.firstChild) ?? typeOf(n.lastChild) : null; }
          case "AwaitExpression": return /^Promise<(.*)>$/.exec(typeOf(n.lastChild) ?? "")?.[1] || null;
          case "VariableName": {
            const v = lookup(src(n), n); if (!v) return null;
            if (v.bindings) return first(v.bindings);
            const lib = LIBS[v.imported.module]; return lib ? v.imported.name ? global(lib[v.imported.name]) : v.imported.module : null;
          }
          case "MemberExpression": {
            const p = n.getChild("PropertyName");
            if (!p) return itemOf(typeOf(n.firstChild));
            const m = memberInfo(typeOf(n.firstChild), src(p)); return m ? m.k === "c" ? "type:" + m.t : m.k === "f" ? "fn" : m.t || null : null;
          }
          case "CallExpression": {
            const f = n.firstChild, info = infoOf(f), t = typeOf(f);
            if (t?.startsWith("type:")) return t.slice(5);
            if (info) return returns(info, n);
            if (f.name === "VariableName" && !lookup(src(f), f)) return RESULTS[src(f)] ?? null;
            if (f.name === "MemberExpression" && typeOf(f.firstChild) === "str") { const m = src(f.getChild("PropertyName") ?? f); return STR_LIST.has(m) ? "str[]" : STR_STR.has(m) ? "str" : null; }
          }
        }
        return null;
      });
    }
    /** The dom.json entry (or function in this file) that a name or attribute refers to. */
    function infoOf(n) {
      if (n?.name === "VariableName") {
        const v = lookup(src(n), n);
        if (LIBS[v?.imported?.module] && v.imported.name) return LIBS[v.imported.module][v.imported.name] ?? null;
        if (v?.bindings?.[0].fn && v.bindings[0].param === undefined) return { k: "f", node: v.bindings[0].fn };
        return null;
      }
      const p = n?.name === "MemberExpression" && n.getChild("PropertyName"); return p ? memberInfo(typeOf(n.firstChild), src(p)) : null;
    }

    const option = (label, i, extra) => ({ label, type: { f: "method", c: "class", p: "property" }[i.k] ?? "variable", detail: i.k === "f" || i.k === "c" ? i.s : (i.t ?? "").replace("p5_", "p5.").replace("[]", " list"), info: i.d, ...(i.x ? { deprecated: true } : {}), ...extra });
    function membersFor(type) {
      if (!type) return [];
      if (LIBS[type]) return Object.entries(LIBS[type]).map(([k, v]) => option(k, v));
      if (type.endsWith("[]")) type = "list";
      if (PY[type]) return PY[type].map(label => ({ label, type: "method" }));
      const own = /^(?:type:)?py:(.*)$/.exec(type);
      if (own) {
        const out = new Map(), c = classes.get(own[1]); if (!c) return [];
        for (const [k, b] of scopes.get(key(c)) ?? []) { const name = k.replace(/^self\./, ""); if (!/^__/.test(name) && !out.has(name)) out.set(name, option(name, b[0].fn ? { k: "f", s: src(b[0].fn.getChild("ParamList")).replace(/^\(self,?\s*/, "(") } : { k: "p", t: first(b) ?? "" })); }
        const base = c.getChild("ArgList")?.getChild("VariableName");
        if (base) for (const o of guard("m" + c.from, () => membersFor(classes.has(src(base)) ? "py:" + src(base) : src(base))) ?? []) if (!out.has(o.label)) out.set(o.label, o);
        return [...out.values()];
      }
      const stat = type.startsWith("type:"), [t, arg] = split(stat ? type.slice(5) : type);
      return [...members(t)].filter(([, v]) => !stat || v.st).map(([k, v]) => option(k, { ...v, t: v.t?.replace("$1", arg) }));
    }
    const enclosing = (n, name) => { for (; n; n = n.parent) if (n.name === name) return n; return null; };

    /** { from, options } at a position, or null. `explicit` is true when the user asked for it. */
    function complete(pos, explicit = false) {
      const line = text.slice(text.lastIndexOf("\n", pos - 1) + 1, pos), word = /\w*$/.exec(line)[0], from = pos - word.length, node = tree.resolveInner(pos, -1);
      if (node.name === "Comment" || /^\d/.test(word)) return null;
      const before = text.slice(0, from);
      const imp = /(?:^|\n)[ \t]*from\s+(browser|p5)\s+import\s+(?:\([^)]*|[^\n(]*)$/.exec(before);
      if (imp && !/\bas\s+$/.test(before)) return { from, options: Object.entries(LIBS[imp[1]]).map(([k, v]) => option(k, v)) };
      if (/^(async\s+)?def\s+$/.test(line.slice(0, line.length - word.length))) return p5star || [...imports.values()].some(i => i.module === "p5") ? { from, options: p5.handlers.filter(h => !scopes.get(key(tree.topNode))?.has(h) || h === word).map(label => ({ label, type: "function", detail: "called by p5" })) } : null;
      if (/^\s*(from|import)\s+$/.test(line.slice(0, line.length - word.length))) return { from, options: MODULES.map(label => ({ label, type: "namespace" })) };

      if (node.name === "String" && pos > node.from) { // event names, tag names, literal choices
        const call = enclosing(node, "CallExpression"), a = call && args(call); if (!a || !same(a.pos[0], node)) return null;
        const info = infoOf(call.firstChild), start = node.from + /^[a-zA-Z]*("""|'''|"|')/.exec(src(node))?.[0].length; if (!info || !(start <= pos)) return null;
        const names = info.ev ? Object.entries(dom.maps[info.ev]) : info.tag || src(call.firstChild).endsWith(".createElement") ? Object.entries(dom.maps.HTMLElementTagNameMap) : info.lit ? Object.entries(info.lit) : null;
        return names && /^[\w-]*$/.test(text.slice(start, pos)) ? { from: start, options: names.map(([label, detail]) => ({ label, type: "constant", detail })) } : null;
      }
      if (/String$/.test(node.name)) return null;
      if (/\.$/.test(before)) {
        let m = node; while (m && !(m.name === "MemberExpression" && m.getChild("."))) m = m.parent;
        // the innermost member expression whose dot is right before the cursor
        for (let p = m; p; p = p.parent) if (p.name === "MemberExpression" && p.getChild(".")?.to === from) { m = p; break; }
        const options = m && m.getChild(".")?.to <= pos ? membersFor(typeOf(m.firstChild)) : []; return options.length ? { from, options } : null;
      }
      if (!word && !explicit) return null;
      const options = new Map(), list = enclosing(node, "ArgList"), call = list?.parent;
      if (call?.name === "CallExpression" && /[(,]\s*$/.test(before)) {
        const info = infoOf(call.firstChild), used = args(call).kw;
        const add = d => { for (const k in dom.dicts[d]?.m) if (!used.has(k)) options.set(k + "=", { label: k + "=", type: "keyword", detail: dom.dicts[d].m[k], boost: 2 }); for (const b of dom.dicts[d]?.b ?? []) add(b); };
        if (info?.o) add(info.o);
        if (info?.s?.includes("type?")) for (const k of ["type=", "root="]) options.set(k, { label: k, type: "keyword", boost: 2 });
      }
      for (let s = scopeOf(node); s; s = s.name === "Script" ? null : scopeOf(s)) if (s.name !== "ClassDefinition") for (const [k, b] of scopes.get(key(s)) ?? []) {
        if (k !== word && !options.has(k)) options.set(k, { label: k, type: b[0].cls ? "class" : b[0].fn && b[0].param === undefined ? "function" : "variable", boost: 1 });
      }
      for (const [k, v] of imports) if (!options.has(k)) options.set(k, option(k, LIBS[v.module]?.[v.name] || { k: "" }, { boost: 1 }));
      if (p5star) for (const k of p5.star) if (!options.has(k)) options.set(k, option(k, p5.globals[k]));
      for (const k of BUILTINS) if (!options.has(k)) options.set(k, { label: k, type: "function" });
      for (const k of KEYWORDS) options.set(k, { label: k, type: "keyword" });
      for (const k in dom.globals) if (!options.has(k)) options.set(k, option(k, dom.globals[k], { boost: -50, autoImport: k }));
      return { from, options: [...options.values()] };
    }
    /** What to show for the name at a position. */
    function hover(pos) {
      let n = tree.resolveInner(pos, 1); if (!/^(VariableName|PropertyName)$/.test(n.name)) n = tree.resolveInner(pos, -1);
      if (!/^(VariableName|PropertyName)$/.test(n.name)) return null;
      const target = n.name === "PropertyName" ? n.parent : n, info = infoOf(target), type = typeOf(target);
      const title = info?.node ? `def ${src(n)}${src(info.node.getChild("ParamList"))}` : info?.k === "f" || info?.k === "c" ? `${src(n)}${info.s}${info.k === "f" && info.t ? ` -> ${info.t.replace("p5_", "p5.")}` : ""}` : type ? `${src(n)}: ${type.replace("type:", "type ").replace("py:", "").replace("p5_", "p5.")}` : null;
      return title ? { from: n.from, to: n.to, title, doc: info?.d ?? "", deprecated: !!info?.x } : null;
    }
    /** The edit that makes a browser global available. */
    function importEdit(name) {
      const m = /^from[ \t]+browser[ \t]+import[ \t]+(\(\s*)?/m.exec(text);
      if (m) return { from: m.index + m[0].length, insert: name + ", " };
      const future = /^(?:\s*(?:#.*)?\n|(?:"""[\s\S]*?"""|'''[\s\S]*?''')\s*\n)*/.exec(text)[0].length; return { from: future, insert: `from browser import ${name}\n` };
    }
    return { complete, hover, importEdit, typeOf };
  };
}
