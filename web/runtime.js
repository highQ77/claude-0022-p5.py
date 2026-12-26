// Python semantics that JavaScript lacks. Generated code imports this as `$`.

// ---- values ----
export class Tuple extends Array {
  static get [Symbol.species]() { return Array; }
}
export function tuple(it = []) { const t = new Tuple(); for (const x of iter(it)) t.push(x); return t; }

export class Kw { constructor(o) { this.o = o; }
  take(name, ...d) {
    if (Object.hasOwn(this.o, name)) { const v = this.o[name]; delete this.o[name]; return v; }
    if (d.length) return d[0];
    throw new PyTypeError(`missing required keyword-only argument: '${name}'`);
  }
  rest() { return dict(Object.entries(this.o)); }
  end() { for (const k in this.o) throw new PyTypeError(`got an unexpected keyword argument '${k}'`); }
}
export function kw(own, ...spread) {
  const o = { ...own };
  for (const d of spread) for (const [k, v] of items(d)) {
    if (Object.hasOwn(o, k)) throw new PyTypeError(`got multiple values for keyword argument '${k}'`);
    o[k] = v;
  }
  return new Kw(o);
}
export function popkw(args) { return new Kw(args.at(-1) instanceof Kw ? { ...args.pop().o } : {}); }
export function norest(args) { if (args.length) throw new PyTypeError("too many positional arguments"); }
const opts = (args, ...names) => { // for functions in this file
  const k = popkw(args), v = names.map(n => k.take(n, undefined)); k.end(); return v;
};

// Dict keys compare by value: tuples and objects with __hash__ get a string key.
function keyOf(k) {
  if (typeof k === "string" || typeof k === "number") return k;
  if (typeof k === "boolean") return +k;
  if (k == null) return null;
  if (k instanceof Tuple) return "\0t" + k.map(x => { const y = keyOf(x); return typeof y === "object" ? idOf(y) : typeof y + String(y).length + ":" + y; }).join();
  if (Array.isArray(k) || k instanceof Dict || k instanceof PySet) throw new PyTypeError(`unhashable type: '${typeName(k)}'`);
  return typeof k.__hash__ === "function" ? "\0h" + k.__hash__() : k;
}
const ids = new WeakMap(); let lastId = 0;
function idOf(o) { if (o === null) return "null"; if (!ids.has(o)) ids.set(o, ++lastId); return "#" + ids.get(o); }

export class Dict {
  m = new Map();
  get size() { return this.m.size; }
  has(k) { return this.m.has(keyOf(k)); }
  at(k) { return this.m.get(keyOf(k))?.[1]; }
  put(k, v) { const h = keyOf(k), e = this.m.get(h); if (e) e[1] = v; else this.m.set(h, [k, v]); }
  drop(k) { return this.m.delete(keyOf(k)); }
  *pairs() { const n = this.m.size; for (const e of this.m.values()) { yield tuple(e); if (this.m.size !== n) throw new RuntimeError("dictionary changed size during iteration"); } }
  *[Symbol.iterator]() { for (const [k] of this.pairs()) yield k; }
  toJSON() { return to_js(this); }
  toString() { return repr(this); }
}
export function dict(src = [], ...rest) {
  const args = [src, ...rest], named = popkw(args), d = new Dict();
  if (args.length && args[0] !== undefined) {
    if (isdict(args[0])) for (const [k, v] of items(args[0])) d.put(k, v);
    else for (const [k, v] of iter(args[0])) d.put(k, v);
  }
  for (const k in named.o) d.put(k, named.o[k]);
  return d;
}
const plain = o => o !== null && typeof o === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(o));
export const isdict = x => x instanceof Dict || plain(x);
export function items(d) {
  if (d instanceof Dict) return [...d.pairs()];
  if (plain(d)) return Object.entries(d).map(e => tuple(e));
  throw new PyTypeError(`'${typeName(d)}' object is not a mapping`);
}

export class PySet {
  m = new Map();
  constructor(it = []) { for (const x of iter(it)) this.add(x); }
  get size() { return this.m.size; }
  has(x) { return this.m.has(keyOf(x)); }
  add(x) { const h = keyOf(x); if (!this.m.has(h)) this.m.set(h, x); }
  drop(x) { return this.m.delete(keyOf(x)); }
  [Symbol.iterator]() { return this.m.values(); }
  toString() { return repr(this); }
}
export function set(it = []) { return new PySet(it); }
export { set as frozenset };

// ---- classes and functions ----
const params = new WeakMap(); // function -> parameter names; "*" last if it takes extras
export function def(f, ...names) { params.set(f, names); return f; }
const builtins = new WeakSet();
const native = f => /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(f));

export class Obj {
  constructor(...args) {
    if (this.__init__) this.__init__(...args);
    else if (args.length) throw new PyTypeError(`${new.target.name}() takes no arguments`);
  }
  [Symbol.iterator]() {
    if (!this.__iter__) throw new PyTypeError(`'${typeName(this)}' object is not iterable`);
    const it = this.__iter__();
    if (typeof it.next === "function") return it;
    if (!it.__next__) return iter(it)[Symbol.iterator]();
    return { next() { try { return { done: false, value: it.__next__() }; } catch (e) { if (e instanceof StopIteration) return { done: true, value: undefined }; throw e; } }, [Symbol.iterator]() { return this; } };
  }
  toString() { return str(this); }
}
Object.defineProperty(Obj.prototype, "__init__", { value: undefined, writable: true });
// super().__init__() must work at the root of a hierarchy
Obj.prototype.__init__ = function (...a) { if (a.length) throw new PyTypeError(`${typeName(this)}() takes no arguments`); };

const bases = new WeakMap();
/** Base class for `class X(expr)`: JavaScript classes learn to call __init__. */
export function base(C) {
  if (C.prototype instanceof Obj || C === Obj || C.prototype instanceof Exception || C === Exception) return C;
  if (!bases.has(C)) {
    const B = class extends C { constructor(...a) { super(); this.__init__(...a); } };
    B.prototype.__init__ = function () {};
    bases.set(C, B);
  }
  return bases.get(C);
}
/** Make class attributes and static methods visible on instances; record parameters. */
export function cls(C, statics, sigs) {
  for (const n of statics) Object.defineProperty(C.prototype, n, {
    configurable: true,
    get() { const K = this.constructor, v = K[n]; return typeof v === "function" && !isClass(v) && !Object.hasOwn(v, "prototype") ? bindTo(K, v) : v; },
    set(value) { Object.defineProperty(this, n, { value, writable: true, configurable: true, enumerable: true }); },
  });
  for (const n in sigs) params.set(statics.includes(n) ? C[n] : C.prototype[n], sigs[n]);
  if (!Object.hasOwn(C, "name")) Object.defineProperty(C, "name", { value: C.name });
}
const fieldsOf = new WeakMap();
export function dataclass(C, own) {
  const all = new Map((fieldsOf.get(Object.getPrototypeOf(C)) ?? []).map(f => [f[0], f]));
  for (const f of own) all.set(f[0], f);
  const fields = [...all.values()], P = C.prototype;
  fieldsOf.set(C, fields);
  const add = (n, f) => { if (!Object.hasOwn(P, n)) Object.defineProperty(P, n, { value: f, writable: true, configurable: true }); };
  add("__init__", function (...a) {
    if (a.length > fields.length) throw new PyTypeError(`${C.name}() takes ${fields.length} arguments but ${a.length} were given`);
    fields.forEach(([n, d], i) => {
      if (a[i] !== undefined) this[n] = a[i];
      else if (d) this[n] = d();
      else throw new PyTypeError(`${C.name}() missing required argument: '${n}'`);
    });
    this.__post_init__?.();
  });
  if (!params.has(P.__init__)) params.set(P.__init__, fields.map(f => f[0]));
  add("__repr__", function () { return `${this.constructor.name}(${fields.map(([n]) => `${n}=${repr(this[n])}`).join(", ")})`; });
  add("__eq__", function (o) { return o?.constructor === this.constructor && fields.every(([n]) => eq(this[n], o[n])); });
}

const isPy = f => f === Obj || f === Exception || f.prototype instanceof Obj || f.prototype instanceof Exception;
const plainCall = new Set([String, Number, Boolean, BigInt, Symbol, Object]);
function isClass(f) {
  return typeof f === "function" && !builtins.has(f) && (isPy(f) || /^class\b/.test(Function.prototype.toString.call(f))
    || native(f) && /^[A-Z]/.test(f.name) && Object.hasOwn(f, "prototype") && !plainCall.has(f));
}
/** Arguments as `f` expects them, resolving a trailing Kw. */
function fit(f, args, sig = params.get(f)) {
  const k = args.at(-1) instanceof Kw ? args.at(-1) : null;
  if (builtins.has(f)) return args;
  if (!k) return !sig && native(f) ? args.map(to_js) : args;
  const pos = args.slice(0, -1);
  if (!sig) return [...(native(f) ? pos.map(to_js) : pos), to_js(k.o)]; // JavaScript: options object
  const extra = sig.at(-1) === "*", names = extra ? sig.slice(0, -1) : sig, rest = {};
  for (const n in k.o) {
    const i = names.indexOf(n);
    if (i < 0) { if (!extra) throw new PyTypeError(`${f.name}() got an unexpected keyword argument '${n}'`); rest[n] = k.o[n]; }
    else if (i < args.length - 1) throw new PyTypeError(`${f.name}() got multiple values for argument '${n}'`);
    else pos[i] = k.o[n];
  }
  if (Object.keys(rest).length) { while (pos.length < names.length) pos.push(undefined); pos.push(new Kw(rest)); }
  return Array.from(pos);
}
export const place = (f, ...args) => fit(f, args);
export function construct(C, ...args) { return new C(...(isPy(C) ? fit(C, args, params.get(C.prototype.__init__)) : fit(C, args))); }
export function call(f, ...args) { return apply(f, undefined, args); }
function apply(f, self, args) {
  if (typeof f !== "function") {
    if (typeof f?.__call__ === "function") return apply(f.__call__, f, args);
    throw new PyTypeError(`'${typeName(f)}' object is not callable`);
  }
  return isClass(f) ? construct(f, ...args) : Reflect.apply(f, self, fit(f, args));
}
/** obj.name(...args) where obj may be a built-in Python type. */
export function m(obj, name, ...args) {
  const t = methodsOf(obj);
  if (t && Object.hasOwn(t, name)) return t[name](obj, ...args);
  if (obj == null) throw new AttributeError(`'NoneType' object has no attribute '${name}'`);
  if (obj[name] === undefined) throw new AttributeError(`'${typeName(obj)}' object has no attribute '${name}'`);
  return apply(obj[name], obj, args);
}
/** str.lower, list.append, ... as functions of their object. */
export const method = name => { const f = (self, ...a) => m(self, name, ...a); builtins.add(f); return f; };
export const fromkeys = (it, v = null) => dict([...iter(it)].map(k => [k, v]));
const bound = new WeakMap();
function bindTo(self, f) {
  let t = bound.get(self); if (!t) bound.set(self, t = new Map());
  let b = t.get(f);
  if (!b) { t.set(f, b = f.bind(self)); if (params.has(f)) params.set(b, params.get(f)); }
  return b;
}
/** obj.name as a value: methods stay bound, and stay identical between uses. */
export function bind(obj, name) {
  const t = methodsOf(obj);
  if (t && Object.hasOwn(t, name)) return (...a) => t[name](obj, ...a);
  const v = obj[name];
  return typeof v === "function" && typeof obj === "object" && !Object.hasOwn(obj, name) && !isClass(v) ? bindTo(obj, v) : v;
}

// ---- exceptions ----
export class Exception extends Error {
  constructor(...args) { super(); this.args = tuple(args); this.message = args.length === 1 ? str(args[0]) : args.length ? repr(this.args) : ""; this.__init__(...args); }
  get name() { return this.constructor.name; }
  toString() { return str(this); }
}
Exception.prototype.__init__ = function (...a) { this.args = tuple(a); this.message = a.length === 1 ? str(a[0]) : a.length ? repr(this.args) : ""; };
export { Exception as BaseException };
const sub = (name, B) => ({ [name]: class extends B {} })[name];
const PyTypeError = sub("TypeError", Exception); export { PyTypeError as TypeError };
export const ValueError = sub("ValueError", Exception), LookupError = sub("LookupError", Exception),
  AttributeError = sub("AttributeError", Exception), RuntimeError = sub("RuntimeError", Exception),
  ArithmeticError = sub("ArithmeticError", Exception), StopIteration = sub("StopIteration", Exception),
  AssertionError = sub("AssertionError", Exception), NameError = sub("NameError", Exception), OSError = sub("OSError", Exception);
export const KeyError = sub("KeyError", LookupError), IndexError = sub("IndexError", LookupError),
  NotImplementedError = sub("NotImplementedError", RuntimeError), ZeroDivisionError = sub("ZeroDivisionError", ArithmeticError),
  OverflowError = sub("OverflowError", ArithmeticError), TimeoutError = sub("TimeoutError", OSError);
/** Does `except types` catch e? JavaScript's own errors match their closest Python class. */
export function catches(e, types) {
  if (types instanceof Tuple) return types.some(t => catches(e, t));
  if (types === Exception) return !(e instanceof Exception) || e instanceof types;
  if (e instanceof types) return true;
  if (types === PyTypeError || types === AttributeError) return e instanceof globalThis.TypeError;
  if (types === ValueError) return e instanceof SyntaxError || e instanceof RangeError;
  return types === NameError && e instanceof ReferenceError;
}
export const caught = e => e instanceof Error || e !== null && typeof e === "object" ? e : new Exception(e);
export function exc(e, cause) {
  if (isClass(e)) e = construct(e);
  if (cause !== undefined) { e.cause = cause; e.__cause__ = cause; }
  return e;
}
function manager(cm, enter, exit) {
  if (typeof cm?.[enter] !== "function" || typeof cm[exit] !== "function") throw new PyTypeError(`'${typeName(cm)}' object does not support the context manager protocol`);
}
export function enter(cm) {
  manager(cm, "__enter__", "__exit__"); let failed = false;
  return { value: cm.__enter__(), fail(e) { failed = true; if (!bool(cm.__exit__(type(e), e, null))) throw e; }, done() { if (!failed) cm.__exit__(null, null, null); } };
}
export async function aenter(cm) {
  manager(cm, "__aenter__", "__aexit__"); let failed = false;
  return { value: await cm.__aenter__(), async fail(e) { failed = true; if (!bool(await cm.__aexit__(type(e), e, null))) throw e; }, async done() { if (!failed) await cm.__aexit__(null, null, null); } };
}

// ---- operators ----
export function bool(x) {
  if (x == null || x === false || x === 0 || x === "") return false;
  if (typeof x !== "object") return true;
  if (Array.isArray(x)) return x.length > 0;
  if (x instanceof Dict || x instanceof PySet) return x.size > 0;
  if (typeof x.__bool__ === "function") return x.__bool__();
  if (typeof x.__len__ === "function") return x.__len__() > 0;
  return !plain(x) || Object.keys(x).length > 0;
}
export function eq(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a == b;
  if (typeof a !== "object" && typeof b !== "object") return typeof a !== "string" && typeof b !== "string" && +a === +b;
  if (typeof a.__eq__ === "function") return a.__eq__(b);
  if (typeof b.__eq__ === "function") return b.__eq__(a);
  if (Array.isArray(a)) return Array.isArray(b) && a instanceof Tuple === b instanceof Tuple && a.length === b.length && a.every((x, i) => eq(x, b[i]));
  if (isdict(a) && isdict(b)) { const p = items(a); return p.length === len(b) && p.every(([k, v]) => in_(k, b) && eq(v, getitem(b, k))); }
  if (a instanceof PySet && b instanceof PySet) return a.size === b.size && [...a].every(x => b.has(x));
  return false;
}
const special = { "<": ["__lt__", "__gt__"], ">": ["__gt__", "__lt__"], "<=": ["__le__", "__ge__"], ">=": ["__ge__", "__le__"] };
function order(op, a, b) {
  const [f, r] = special[op], num = x => typeof x === "number" || typeof x === "boolean";
  if (num(a) && num(b) || typeof a === "string" && typeof b === "string") return op === "<" ? a < b : op === ">" ? a > b : op === "<=" ? a <= b : a >= b;
  if (typeof a?.[f] === "function") return a[f](b);
  if (typeof b?.[r] === "function") return b[r](a);
  if (Array.isArray(a) && Array.isArray(b) && a instanceof Tuple === b instanceof Tuple) {
    for (let i = 0; i < a.length && i < b.length; i++) if (!eq(a[i], b[i])) return order(op, a[i], b[i]);
    return order(op, a.length, b.length);
  }
  if (a instanceof PySet && b instanceof PySet) {
    if (op[0] === ">") return order(op === ">" ? "<" : "<=", b, a);
    return [...a].every(x => b.has(x)) && (op === "<=" || a.size < b.size);
  }
  if (a instanceof Date && b instanceof Date) return order(op, +a, +b);
  throw new PyTypeError(`'${op}' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`);
}
export const lt = (a, b) => order("<", a, b), gt = (a, b) => order(">", a, b), le = (a, b) => order("<=", a, b), ge = (a, b) => order(">=", a, b);
function in_(x, c) {
  if (typeof c === "string") { if (typeof x !== "string") throw new PyTypeError("'in <string>' requires string as left operand"); return c.includes(x); }
  if (c instanceof Dict || c instanceof PySet) return c.has(x);
  if (typeof c?.__contains__ === "function") return c.__contains__(x);
  if (plain(c)) return Object.hasOwn(c, x);
  if (typeof c?.[Symbol.iterator] !== "function" && typeof c === "object" && c) return x in c;
  for (const y of iter(c)) if (eq(x, y)) return true;
  return false;
}
export { in_ as in };

const num = x => typeof x === "number" || typeof x === "boolean";
function user(a, b, name) {
  if (typeof a?.[`__${name}__`] === "function") return [a[`__${name}__`](b)];
  if (typeof b?.[`__r${name}__`] === "function") return [b[`__r${name}__`](a)];
}
function arith(sym, name, f) {
  return (a, b) => {
    if (num(a) && num(b)) return f(+a, +b);
    const u = user(a, b, name); if (u) return u[0];
    throw new PyTypeError(`unsupported operand type(s) for ${sym}: '${typeName(a)}' and '${typeName(b)}'`);
  };
}
const nz = (f, msg = "division by zero") => (a, b) => { if (b === 0) throw new ZeroDivisionError(msg); return f(a, b); };
const add_ = arith("+", "add", (a, b) => a + b), mul_ = arith("*", "mul", (a, b) => a * b), mod_ = arith("%", "mod", nz((a, b) => { const r = a % b; return r && r < 0 !== b < 0 ? r + b : r; }, "integer modulo by zero"));
export function add(a, b) {
  if (typeof a === "string" && typeof b === "string") return a + b;
  if (Array.isArray(a) && Array.isArray(b) && a instanceof Tuple === b instanceof Tuple) return a instanceof Tuple ? tuple([...a, ...b]) : [...a, ...b];
  return add_(a, b);
}
export function mul(a, b) {
  if (num(a) && (typeof b === "string" || Array.isArray(b))) [a, b] = [b, a];
  if (typeof a === "string" && num(b)) return a.repeat(Math.max(0, b));
  if (Array.isArray(a) && num(b)) { const r = a instanceof Tuple ? new Tuple() : []; for (let i = 0; i < b; i++) for (const x of a) r.push(x); return r; }
  return mul_(a, b);
}
export const div = arith("/", "truediv", nz((a, b) => a / b)), floordiv = arith("//", "floordiv", nz((a, b) => Math.floor(a / b), "integer division or modulo by zero")),
  pow_ = arith("**", "pow", (a, b) => { if (a === 0 && b < 0) throw new ZeroDivisionError("0.0 cannot be raised to a negative power"); return a ** b; }), matmul = arith("@", "matmul", () => { throw new PyTypeError("unsupported operand type(s) for @"); });
const sub_ = arith("-", "sub", (a, b) => a - b);
function big(f) { // beyond 32 bits JavaScript's operators would wrap
  return (a, b) => { const r = f(BigInt(a), BigInt(b)), n = Number(r); if (!Number.isSafeInteger(n)) throw new OverflowError("integer result exceeds 2**53"); return n; };
}
export const lshift = arith("<<", "lshift", big((a, b) => a << b)), rshift = arith(">>", "rshift", big((a, b) => a >> b));
const and_ = arith("&", "and", big((a, b) => a & b)), or_ = arith("|", "or", big((a, b) => a | b)), xor_ = arith("^", "xor", big((a, b) => a ^ b));
const sets = (a, b) => a instanceof PySet && b instanceof PySet, bools = (a, b) => typeof a === "boolean" && typeof b === "boolean";
export function and(a, b) { return sets(a, b) ? set([...a].filter(x => b.has(x))) : bools(a, b) ? a && b : and_(a, b); }
export function or(a, b) { return sets(a, b) ? set([...a, ...b]) : isdict(a) && isdict(b) ? dict([...items(a), ...items(b)]) : bools(a, b) ? a || b : or_(a, b); }
export function xor(a, b) { return sets(a, b) ? set([...[...a].filter(x => !b.has(x)), ...[...b].filter(x => !a.has(x))]) : bools(a, b) ? a !== b : xor_(a, b); }
function sub2(a, b) { return sets(a, b) ? set([...a].filter(x => !b.has(x))) : a instanceof Date && b instanceof Date ? a - b : sub_(a, b); }
export { sub2 as sub };
export function mod(a, b) { return typeof a === "string" ? printf(a, b) : mod_(a, b); }
export function neg(a) { if (num(a)) return -a; if (typeof a?.__neg__ === "function") return a.__neg__(); throw new PyTypeError(`bad operand type for unary -: '${typeName(a)}'`); }
export function invert(a) { return typeof a?.__invert__ === "function" ? a.__invert__() : -a - 1; }
/** a += b: lists grow in place. */
export function iadd(a, b) {
  if (Array.isArray(a) && !(a instanceof Tuple)) { for (const x of [...iter(b)]) a.push(x); return a; }
  return typeof a?.__iadd__ === "function" ? a.__iadd__(b) : add(a, b);
}
export function iop(op, a, b) {
  if (op === "|" && a instanceof Dict) { for (const [k, v] of items(b)) a.put(k, v); return a; }
  if (sets(a, b)) { const r = { "|": or, "&": and, "^": xor, "-": sub2 }[op](a, b); a.m = r.m; return a; }
  const n = { "|": "__ior__", "&": "__iand__", "^": "__ixor__", "-": "__isub__" }[op];
  return typeof a?.[n] === "function" ? a[n](b) : { "|": or, "&": and, "^": xor, "-": sub2 }[op](a, b);
}

// ---- containers ----
function index(a, i, what) {
  if (typeof i !== "number" && typeof i !== "boolean") throw new PyTypeError(`${what} indices must be integers, not ${typeName(i)}`);
  const j = i < 0 ? a.length + +i : +i;
  if (!(j >= 0 && j < a.length)) throw new IndexError(`${what} index out of range`);
  return j;
}
const missing = k => new KeyError(k);
export function getitem(o, i) {
  if (Array.isArray(o) || typeof o === "string") return o[index(o, i, typeName(o) === "str" ? "string" : typeName(o))];
  if (o instanceof Dict) {
    if (o.has(i)) return o.at(i);
    if (o.missing) return o.missing(i);
    throw missing(i);
  }
  if (o == null) throw new PyTypeError("'NoneType' object is not subscriptable");
  if (typeof o.__getitem__ === "function") return o.__getitem__(i);
  if (typeof o.length === "number" && typeof i === "number") return o[index(o, i, typeName(o))];
  if (plain(o) && !Object.hasOwn(o, i)) throw missing(i);
  return o[i];
}
export function setitem(o, i, v) {
  if (o instanceof Tuple) throw new PyTypeError("'tuple' object does not support item assignment");
  if (Array.isArray(o)) o[index(o, i, "list assignment")] = v;
  else if (o instanceof Dict) o.put(i, v);
  else if (typeof o?.__setitem__ === "function") o.__setitem__(i, v);
  else if (o == null || typeof o !== "object" && typeof o !== "function") throw new PyTypeError(`'${typeName(o)}' object does not support item assignment`);
  else o[i] = v;
}
export function delitem(o, i) {
  if (o instanceof Tuple) throw new PyTypeError("'tuple' object doesn't support item deletion");
  if (Array.isArray(o)) o.splice(index(o, i, "list assignment"), 1);
  else if (o instanceof Dict) { if (!o.drop(i)) throw missing(i); }
  else if (typeof o.__delitem__ === "function") o.__delitem__(i);
  else { if (plain(o) && !Object.hasOwn(o, i)) throw missing(i); delete o[i]; }
}
function bounds(n, lo, hi, step) {
  step ??= 1;
  if (step === 0) throw new ValueError("slice step cannot be zero");
  const fix = (v, d) => v == null ? d : v < 0 ? Math.max(v + n, step < 0 ? -1 : 0) : Math.min(v, step < 0 ? n - 1 : n);
  return step > 0 ? [fix(lo, 0), fix(hi, n), step] : [fix(lo, n - 1), fix(hi, -1), step];
}
export function slice(a, lo, hi, step) {
  if (typeof a?.length !== "number") throw new PyTypeError(`'${typeName(a)}' object is not subscriptable`);
  const [i, j, s] = bounds(a.length, lo, hi, step);
  if (typeof a === "string" && s === 1) return a.slice(i, Math.max(i, j));
  const r = []; for (let k = i; s > 0 ? k < j : k > j; k += s) r.push(a[k]);
  return typeof a === "string" ? r.join("") : a instanceof Tuple ? tuple(r) : r;
}
export function setslice(a, lo, hi, step, v) {
  if (step != null && step !== 1) {
    if (v.length !== 0) throw new ValueError("assigning to an extended slice is not supported");
    const [i, j, s] = bounds(a.length, lo, hi, step), gone = new Set(); for (let k = i; s > 0 ? k < j : k > j; k += s) gone.add(k);
    a.splice(0, a.length, ...a.filter((_, k) => !gone.has(k))); return;
  }
  const [i, j] = bounds(a.length, lo, hi, 1); a.splice(i, Math.max(0, j - i), ...iter(v));
}
/** Something `for...of` accepts. The Python function iter() is pyIter. */
function iter(x, ...sentinel) {
  if (sentinel.length) return (function* () { for (let v; !eq(v = x(), sentinel[0]);) yield v; })();
  if (typeof x?.[Symbol.iterator] === "function") return x;
  if (plain(x)) return Object.keys(x);
  if (typeof x?.length === "number" && typeof x !== "function") return Array.from(x);
  throw new PyTypeError(`'${typeName(x)}' object is not iterable`);
}
const pyIter = (x, ...s) => iter(x, ...s)[Symbol.iterator]();
export { iter as each, pyIter as iter };
export function next(it, ...d) {
  if (typeof it.__next__ === "function") { try { return it.__next__(); } catch (e) { if (d.length && e instanceof StopIteration) return d[0]; throw e; } }
  if (typeof it.next !== "function") throw new PyTypeError(`'${typeName(it)}' object is not an iterator`);
  const r = it.next(); if (!r.done) return r.value; if (d.length) return d[0]; throw new StopIteration();
}
export function unpack(v, n, after) {
  const a = [...iter(v)];
  if (after === undefined) {
    if (a.length > n) throw new ValueError(`too many values to unpack (expected ${n})`);
    if (a.length < n) throw new ValueError(`not enough values to unpack (expected ${n}, got ${a.length})`);
    return a;
  }
  if (a.length < n + after) throw new ValueError(`not enough values to unpack (expected at least ${n + after}, got ${a.length})`);
  return [...a.slice(0, n), a.slice(n, a.length - after), ...a.slice(a.length - after)];
}
export const isseq = (v, n, atLeast) => Array.isArray(v) && (atLeast ? v.length >= n : v.length === n);
export function len(x) {
  if (typeof x === "string" || Array.isArray(x)) return x.length;
  if (x instanceof Dict || x instanceof PySet) return x.size;
  if (typeof x?.__len__ === "function") return x.__len__();
  if (typeof x?.length === "number") return x.length;
  if (typeof x?.size === "number") return x.size;
  if (plain(x)) return Object.keys(x).length;
  throw new PyTypeError(`object of type '${typeName(x)}' has no len()`);
}

// ---- text ----
function numStr(n) {
  if (Number.isNaN(n)) return "nan";
  if (!Number.isFinite(n)) return n < 0 ? "-inf" : "inf";
  if (Object.is(n, -0)) return "0";
  const s = String(n), a = Math.abs(n);
  if (a >= 1e-6 && a < 1e-4) return expo(n.toExponential());
  return s.includes("e") ? expo(s) : s;
}
const expo = s => s.replace(/e([+-])(\d)$/, "e$10$2");
export function str(x) {
  if (x === undefined && arguments.length === 0) return "";
  if (typeof x === "string") return x;
  if (typeof x?.__str__ === "function") return x.__str__();
  if (x instanceof KeyError) return x.args.length === 1 ? repr(x.args[0]) : x.message;
  if (x instanceof Error) return x.message;
  return repr(x);
}
const active = new Set();
export function repr(x) {
  if (x == null) return "None";
  if (typeof x === "boolean") return x ? "True" : "False";
  if (typeof x === "number") return numStr(x);
  if (typeof x === "string") {
    const q = x.includes("'") && !x.includes('"') ? '"' : "'";
    return q + x.replace(/[\\\n\r\t]|[\x00-\x1f\x7f]/g, c => ({ "\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t" })[c] ?? "\\x" + c.charCodeAt(0).toString(16).padStart(2, "0")).replaceAll(q, "\\" + q) + q;
  }
  if (typeof x.__repr__ === "function") return x.__repr__();
  if (active.has(x)) return Array.isArray(x) ? "[...]" : "{...}";
  active.add(x);
  try {
    if (x instanceof Tuple) return `(${x.map(repr).join(", ")}${x.length === 1 ? "," : ""})`;
    if (Array.isArray(x)) return `[${Array.from(x, repr).join(", ")}]`;
    if (x instanceof PySet) return x.size ? `{${[...x].map(repr).join(", ")}}` : "set()";
    if (isdict(x)) { const s = `{${items(x).map(([k, v]) => `${repr(k)}: ${repr(v)}`).join(", ")}}`; return x.wrap ? x.wrap(s) : s; }
  } finally { active.delete(x); }
  if (x instanceof Exception) return `${x.name}(${[...x.args].map(repr).join(", ")})`;
  if (typeof x === "function") return isClass(x) || typeNames.has(x) ? `<class '${typeNames.get(x) ?? x.name}'>` : `<function ${x.name}>`;
  if (typeof x.__str__ === "function" || x instanceof Obj) return `<${typeName(x)} object>`;
  return String(x);
}
function group(s, sep, n = 3) { return s.replace(new RegExp(`\\B(?=(\\w{${n}})+(?!\\w))`, "g"), sep); }
/** Round half to even on the exact decimal expansion, as Python does. */
function fixed(n, d) {
  if (Math.abs(n) >= 1e21) return BigInt(Math.round(n)).toString() + (d ? "." + "0".repeat(d) : "");
  const s = n.toFixed(d), exact = Math.abs(n).toFixed(Math.min(100, d + 30)), tail = exact.slice(exact.indexOf(".") + 1 + d);
  if (!/^50*$/.test(tail)) return s;
  const cut = exact.slice(0, exact.length - tail.length).replace(/\.$/, ""), last = +cut.at(-1);
  if (last % 2 === 0) return (n < 0 ? "-" : "") + cut;
  return s.replace("-", "") === cut ? (n < 0 ? "-" : "") + (Math.abs(n) + 0.5 * 10 ** -d).toFixed(d) : s;
}
export function format(x, spec = "") {
  if (typeof x?.__format__ === "function") return x.__format__(spec);
  const p = /^(?:(.)?([<>=^]))?([+\- ])?(#)?(0)?(\d+)?([,_])?(?:\.(\d+))?([bcdeEfFgGnosxX%])?$/su.exec(spec);
  if (!p) throw new ValueError("Invalid format specifier");
  let [, fill, align, sign, alt, zero, width, sep, prec, ty] = p, s, neg = false;
  const isNum = typeof x === "number" || typeof x === "boolean" && ty;
  if (isNum) {
    x = +x; neg = x < 0 || Object.is(x, -0) && ty !== "d"; const a = Math.abs(x);
    if (ty && "bcdoxX".includes(ty) && !Number.isInteger(x)) throw new ValueError(`Unknown format code '${ty}' for object of type 'float'`);
    if (!Number.isFinite(a)) s = Number.isNaN(a) ? "nan" : "inf";
    else switch (ty) {
      case "b": s = (alt ? "0b" : "") + (sep ? group(a.toString(2), sep, 4) : a.toString(2)); sep = null; break;
      case "o": s = (alt ? "0o" : "") + a.toString(8); break;
      case "x": case "X": s = (alt ? "0x" : "") + a.toString(16); if (ty === "X") s = s.toUpperCase(); break;
      case "c": s = String.fromCodePoint(a); break;
      case "e": case "E": s = expo(a.toExponential(+(prec ?? 6))); if (ty === "E") s = s.toUpperCase(); break;
      case "f": case "F": s = fixed(a, +(prec ?? 6)); break;
      case "%": s = fixed(a * 100, +(prec ?? 6)) + "%"; break;
      case "g": case "G": case undefined:
        if (ty || prec !== undefined) {
          const d = Math.max(1, +(prec ?? 6)), e = a ? +a.toExponential(d - 1).split("e")[1] : 0;
          s = e < -4 || e >= d ? expo(a.toExponential(d - 1).replace(/\.?0+e/, "e")) : a.toFixed(d - 1 - e).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
          break;
        }
      default: s = numStr(a);
    }
    if (sep) { const [i, f] = s.split("."); s = group(i, sep) + (f === undefined ? "" : "." + f); }
  } else {
    if (ty && ty !== "s") throw new ValueError(`Unknown format code '${ty}' for object of type '${typeName(x)}'`);
    s = str(x); if (prec !== undefined) s = [...s].slice(0, +prec).join("");
  }
  const lead = neg ? "-" : isNum && sign && sign !== "-" ? sign : "";
  if (zero && !align) { align = isNum ? "=" : "<"; fill ??= "0"; }
  fill ??= " "; align ??= isNum ? ">" : "<";
  const pad = Math.max(0, +(width ?? 0) - [...s].length - lead.length);
  if (align === "=") return lead + fill.repeat(pad) + s;
  const left = align === "<" ? 0 : align === ">" ? pad : pad >> 1;
  return fill.repeat(left) + lead + s + fill.repeat(pad - left);
}
function printf(f, a) {
  const vals = a instanceof Tuple ? [...a] : [a]; let i = 0;
  const out = f.replace(/%(?:\((\w+)\))?([-+0 #]*)(\d+)?(?:\.(\d+))?([sdifrxXeEgGoc%])/g, (_, key, flags, w, p, t) => {
    if (t === "%") return "%";
    if (!key && i >= vals.length) throw new PyTypeError("not enough arguments for format string");
    let v = key ? getitem(a, key) : vals[i++];
    if (t === "r") v = repr(v); else if (t === "s") v = str(v); else if (t === "d" || t === "i") v = Math.trunc(v);
    const text = "sr".includes(t);
    return format(v, (flags.includes("-") ? "<" : text ? ">" : "") + (!text && flags.includes("+") ? "+" : "") + (flags.includes("#") ? "#" : "") + (!text && flags.includes("0") && !flags.includes("-") ? "0" : "") + (w ?? "") + (p ? "." + p : "") + (text ? "s" : t === "i" ? "d" : t));
  });
  if (i < vals.length && !isdict(a)) throw new PyTypeError("not all arguments converted during string formatting");
  return out;
}

// ---- built-in methods ----
const setChars = (s, c) => c == null ? /\s/ : { test: x => c.includes(x) };
function trim(s, c, l, r) { const t = setChars(s, c); let i = 0, j = s.length; if (l) while (i < j && t.test(s[i])) i++; if (r) while (j > i && t.test(s[j - 1])) j--; return s.slice(i, j); }
const all_ = re => s => re.test(s);
const span = (s, a = 0, b = s.length) => { const [i, j] = bounds(s.length, a, b, 1); return [i, j, s.slice(i, j)]; };
function fieldOf(args, named, auto, path) {
  const [head, ...rest] = path.split(/(?=[.[])/); let v = head === "" ? args[auto.i++] : /^\d+$/.test(head) ? args[+head] : named[head];
  if (v === undefined) throw /^\d*$/.test(head) ? new IndexError("Replacement index out of range") : new KeyError(head);
  for (const r of rest) v = r[0] === "." ? v[r.slice(1)] : getitem(v, /^\[\d+\]$/.test(r) ? +r.slice(1, -1) : r.slice(1, -1));
  return v;
}
const strM = {
  upper: s => s.toUpperCase(), lower: s => s.toLowerCase(), casefold: s => s.toLowerCase(),
  strip: (s, c) => trim(s, c, 1, 1), lstrip: (s, c) => trim(s, c, 1, 0), rstrip: (s, c) => trim(s, c, 0, 1),
  split(s, ...a) {
    const [ks, km] = opts(a, "sep", "maxsplit"); let [sep = ks, max = km ?? -1] = a;
    if (sep === "") throw new ValueError("empty separator");
    if (sep == null) {
      const r = []; let t = trim(s, null, 1, 0);
      while (t) { if (max >= 0 && r.length === max) { r.push(trim(t, null, 0, 1)); break; } const k = t.search(/\s/); if (k < 0) { r.push(t); break; } r.push(t.slice(0, k)); t = trim(t.slice(k), null, 1, 0); }
      return r;
    }
    const p = s.split(sep); return max >= 0 && p.length > max + 1 ? [...p.slice(0, max), p.slice(max).join(sep)] : p;
  },
  rsplit(s, sep, max = -1) {
    if (max < 0) return strM.split(s, sep);
    if (sep == null) throw new ValueError("rsplit with maxsplit needs a separator");
    const p = s.split(sep), k = Math.max(0, p.length - max); return k > 0 ? [p.slice(0, k).join(sep), ...p.slice(k)] : p;
  },
  splitlines: s => { const p = s.split(/\r\n|\r|\n/); if (p.at(-1) === "") p.pop(); return p; },
  join(s, it) { const a = [...iter(it)]; a.forEach((x, i) => { if (typeof x !== "string") throw new PyTypeError(`sequence item ${i}: expected str instance, ${typeName(x)} found`); }); return a.join(s); },
  replace(s, a, b, n = -1) { if (n < 0) return s.replaceAll(a, () => b); let r = "", i = 0; while (n-- > 0) { const k = s.indexOf(a, i); if (k < 0) break; r += s.slice(i, k) + b; i = k + a.length; } return r + s.slice(i); },
  startswith: (s, p, a, b) => { const t = span(s, a, b)[2]; return p instanceof Tuple ? p.some(x => t.startsWith(x)) : t.startsWith(p); },
  endswith: (s, p, a, b) => { const t = span(s, a, b)[2]; return p instanceof Tuple ? p.some(x => t.endsWith(x)) : t.endsWith(p); },
  find(s, x, a, b) { const [i, , t] = span(s, a, b), k = t.indexOf(x); return k < 0 ? -1 : k + i; },
  rfind(s, x, a, b) { const [i, , t] = span(s, a, b), k = t.lastIndexOf(x); return k < 0 ? -1 : k + i; },
  index(s, ...a) { const k = strM.find(s, ...a); if (k < 0) throw new ValueError("substring not found"); return k; },
  count: (s, x) => x === "" ? s.length + 1 : s.split(x).length - 1,
  isdigit: all_(/^\p{Nd}+$/u), isalpha: all_(/^\p{L}+$/u), isalnum: all_(/^[\p{L}\p{N}]+$/u), isspace: all_(/^\s+$/),
  isupper: s => s !== s.toLowerCase() && s === s.toUpperCase(), islower: s => s !== s.toUpperCase() && s === s.toLowerCase(),
  title: s => s.replace(/\p{L}+/gu, w => w[0].toUpperCase() + w.slice(1).toLowerCase()),
  capitalize: s => s.slice(0, 1).toUpperCase() + s.slice(1).toLowerCase(),
  swapcase: s => [...s].map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join(""),
  center(s, w, f = " ") { const p = Math.max(0, w - s.length), l = (p >> 1) + (p & w & 1); return f.repeat(l) + s + f.repeat(p - l); },
  ljust: (s, w, f = " ") => s.padEnd(w, f), rjust: (s, w, f = " ") => s.padStart(w, f),
  zfill: (s, w) => /^[+-]/.test(s) ? s[0] + s.slice(1).padStart(w - 1, "0") : s.padStart(w, "0"),
  partition(s, x) { const k = s.indexOf(x); return tuple(k < 0 ? [s, "", ""] : [s.slice(0, k), x, s.slice(k + x.length)]); },
  rpartition(s, x) { const k = s.lastIndexOf(x); return tuple(k < 0 ? ["", "", s] : [s.slice(0, k), x, s.slice(k + x.length)]); },
  removeprefix: (s, p) => p && s.startsWith(p) ? s.slice(p.length) : s, removesuffix: (s, p) => p && s.endsWith(p) ? s.slice(0, -p.length) : s,
  format(s, ...args) {
    const named = popkw(args).o, auto = { i: 0 };
    return s.replace(/\{\{|\}\}|\{([^{}!:]*)(?:!([rs]))?(?::((?:[^{}]|\{[^{}]*\})*))?\}/g, (m0, path, conv, spec = "") => {
      if (m0 === "{{") return "{"; if (m0 === "}}") return "}";
      let v = fieldOf(args, named, auto, path); if (conv === "r") v = repr(v); else if (conv === "s") v = str(v);
      return format(v, spec.replace(/\{([^{}]*)\}/g, (_, p) => str(fieldOf(args, named, auto, p))));
    });
  },
};
const listM = {
  append: (a, x) => { a.push(x); return null; }, extend: (a, it) => { for (const x of [...iter(it)]) a.push(x); return null; },
  insert: (a, i, x) => { a.splice(i < 0 ? Math.max(0, a.length + i) : i, 0, x); return null; },
  remove(a, x) { const i = a.findIndex(y => eq(x, y)); if (i < 0) throw new ValueError("list.remove(x): x not in list"); a.splice(i, 1); return null; },
  pop(a, i = -1) { if (!a.length) throw new IndexError("pop from empty list"); return a.splice(index(a, i, "pop"), 1)[0]; },
  clear: a => { a.length = 0; return null; }, copy: a => [...a], reverse: a => { a.reverse(); return null; },
  sort(a, ...k) { const s = sorted(a, ...k); for (let i = 0; i < s.length; i++) a[i] = s[i]; return null; },
};
const seqM = {
  index(a, x, lo = 0, hi = a.length) { const [i, j] = bounds(a.length, lo, hi, 1); for (let k = i; k < j; k++) if (eq(a[k], x)) return k; throw new ValueError(`${repr(x)} is not in ${typeName(a)}`); },
  count: (a, x) => a.filter(y => eq(x, y)).length,
};
Object.assign(listM, seqM);
const dictM = {
  get: (d, k, v = null) => in_(k, d) ? d instanceof Dict ? d.at(k) : d[k] : v,
  items: d => d instanceof Dict ? live(() => d.pairs(), d) : items(d), keys: d => d instanceof Dict ? live(() => d[Symbol.iterator](), d) : Object.keys(d),
  values: d => d instanceof Dict ? live(function* () { for (const [, v] of d.pairs()) yield v; }, d) : Object.values(d),
  pop(d, k, ...v) { if (in_(k, d)) { const x = getitem(d, k); delitem(d, k); return x; } if (v.length) return v[0]; throw missing(k); },
  popitem(d) { const p = items(d).at(-1); if (!p) throw new KeyError("popitem(): dictionary is empty"); delitem(d, p[0]); return p; },
  setdefault(d, k, v = null) { if (!in_(k, d)) setitem(d, k, v); return getitem(d, k); },
  update(d, ...a) { const k = popkw(a); for (const s of a) for (const [x, v] of isdict(s) ? items(s) : iter(s)) setitem(d, x, v); for (const n in k.o) setitem(d, n, k.o[n]); return null; },
  clear: d => { if (d instanceof Dict) d.m.clear(); else for (const k in d) delete d[k]; return null; },
  copy: d => { const c = dict(d); if (d.missing) c.missing = d.missing; return c; },
};
/** dict.keys() and friends: iterable views with a length. */
class View extends Obj {}
Object.defineProperty(View.prototype, "__init__", { value(f, d) { this.f = f; this.d = d; } });
View.prototype.__iter__ = function () { return this.f(); };
View.prototype.__len__ = function () { return this.d.size; };
View.prototype.__repr__ = function () { return repr([...this]); };
View.prototype.__eq__ = function (o) { return eq(set(this), set(o)); };
const live = (f, d) => new View(f, d);
const many = f => (s, ...o) => o.reduce((a, b) => f(a, set(b)), set(s));
const setM = {
  add: (s, x) => { s.add(x); return null; }, discard: (s, x) => { s.drop(x); return null; },
  remove: (s, x) => { if (!s.drop(x)) throw missing(x); return null; },
  pop(s) { for (const x of s) { s.drop(x); return x; } throw new KeyError("pop from an empty set"); },
  update: (s, ...o) => { for (const i of o) for (const x of iter(i)) s.add(x); return null; }, clear: s => { s.m.clear(); return null; }, copy: s => set(s),
  union: many(or), intersection: many(and), difference: many(sub2), symmetric_difference: many(xor),
  issubset: (s, o) => le(s, set(o)), issuperset: (s, o) => ge(s, set(o)), isdisjoint: (s, o) => !and(s, set(o)).size,
};
const counterM = { ...dictM,
  most_common: (c, n = null) => sorted(items(c), new Kw({ key: p => p[1], reverse: true })).slice(0, n ?? undefined),
  update(c, it) { if (isdict(it)) for (const [k, v] of items(it)) c.put(k, (c.at(k) ?? 0) + v); else for (const x of iter(it)) c.put(x, (c.at(x) ?? 0) + 1); return null; } };
function methodsOf(o) {
  if (typeof o === "string") return strM;
  if (o instanceof Tuple) return seqM;
  if (Array.isArray(o)) return listM;
  if (o instanceof Dict) return o.counter ? counterM : dictM;
  if (o instanceof PySet) return setM;
  // Plain objects come from JavaScript; their own functions win.
  return plain(o) ? Object.fromEntries(Object.entries(dictM).filter(([n]) => typeof o[n] !== "function")) : null;
}

// ---- built-in functions ----
export function print(...a) {
  const [sep, end] = opts(a, "sep", "end", "flush", "file");
  out.text += a.map(x => str(x)).join(sep ?? " ") + (end ?? "\n");
  const i = out.text.lastIndexOf("\n");
  if (i >= 0) { const s = out.text.slice(0, i); out.text = out.text.slice(i + 1); console.log(s); }
}
const out = { text: "" };
function* range0(a, b, s = 1) {
  for (const n of [a, b, s]) if (!Number.isInteger(+n)) throw new PyTypeError(`'${typeName(n)}' object cannot be interpreted as an integer`);
  if (s === 0) throw new ValueError("range() arg 3 must not be zero");
  for (let i = +a; s > 0 ? i < b : i > b; i += s) yield i;
}
/** range(...) as a value: re-iterable, indexable, with a length. */
class Range extends Obj {
  __init__(...a) { const [x, y, z = 1] = a.length < 2 ? [0, a[0]] : a; this.v = [x, y, z]; if (z === 0 || !this.v.every(n => Number.isInteger(+n))) range0(x, y, z).next(); }
  __iter__() { return range0(...this.v); }
  __len__() { const [a, b, s] = this.v; return Math.max(0, Math.ceil((b - a) / s)); }
  __getitem__(i) { return this.v[0] + index({ length: this.__len__() }, i, "range object") * this.v[2]; }
  __contains__(x) { const [a, b, s] = this.v; return Number.isInteger(x) && (s > 0 ? x >= a && x < b : x <= a && x > b) && (x - a) % s === 0; }
  __eq__(o) { return o instanceof Range && eq([...this], [...o]); }
  __repr__() { const [a, b, s] = this.v; return `range(${a}, ${b}${s === 1 ? "" : ", " + s})`; }
}
Object.defineProperty(Range, "name", { value: "range" });
export function range(...a) { return new Range(...a); }
export function* enumerate(it, ...a) { const [k] = opts(a, "start"); let i = a[0] ?? k ?? 0; for (const x of iter(it)) yield tuple([i++, x]); }
export function* zip(...a) {
  const [strict] = opts(a, "strict"), its = a.map(x => pyIter(x)); if (!its.length) return;
  for (;;) { const r = its.map(i => i.next()); if (r.some(x => x.done)) { if (strict && !r.every(x => x.done)) throw new ValueError("zip() arguments have different lengths"); return; } yield tuple(r.map(x => x.value)); }
}
export function* map(f, ...its) { if (its.length === 1) for (const x of iter(its[0])) yield call(f, x); else for (const t of zip(...its)) yield call(f, ...t); }
export function* filter(f, it) { for (const x of iter(it)) if (bool(f ? call(f, x) : x)) yield x; }
export function sorted(it, ...a) {
  const [key, rev] = opts(a, "key", "reverse"), v = [...iter(it)].map(x => [key ? call(key, x) : x, x]);
  v.sort((x, y) => { const [p, q] = bool(rev) ? [y, x] : [x, y]; return lt(p[0], q[0]) ? -1 : lt(q[0], p[0]) ? 1 : 0; });
  return v.map(x => x[1]);
}
export function* reversed(x) { if (typeof x?.__reversed__ === "function") { yield* x.__reversed__(); return; } const a = [...iter(x)]; for (let i = a.length; i--;) yield a[i]; }
export function sum(it, ...a) { const [k] = opts(a, "start"); let s = a[0] ?? k ?? 0; for (const x of iter(it)) s = add(s, x); return s; }
const extreme = (name, better) => function (...a) {
  const [key, d] = opts(a, "key", "default"), f = x => key ? call(key, x) : x; let best, bk, any = false;
  for (const x of a.length === 1 ? iter(a[0]) : a) { const k = f(x); if (!any || better(k, bk)) { best = x; bk = k; any = true; } }
  if (any) return best; if (d !== undefined) return d; throw new ValueError(`${name}() arg is an empty sequence`);
};
export const min = extreme("min", lt), max = extreme("max", gt);
export function abs(x) { return typeof x?.__abs__ === "function" ? x.__abs__() : num(x) ? Math.abs(x) : neg(x); }
export function round(x, n = null) {
  if (typeof x?.__round__ === "function") return x.__round__(n);
  if (!Number.isFinite(x)) { if (n == null) throw new (Number.isNaN(x) ? ValueError : OverflowError)("cannot convert float to integer"); return x; }
  if ((n ?? 0) >= 0) return +fixed(x, n ?? 0);
  const p = 10 ** -n; return +fixed(x / p, 0) * p;
}
export function int(x = 0, ...a) {
  const [kb] = opts(a, "base"), b = a[0] ?? kb;
  if (typeof x === "string") {
    let s = x.trim().replace(/(?<=\w)_(?=\w)/g, "").toLowerCase(), base = b ?? 10; const g = /^([+-]?)(0[box])?(.+)$/.exec(s), bad = () => new ValueError(`invalid literal for int() with base ${base}: ${repr(x)}`);
    if (!g) throw bad(); const pre = { "0b": 2, "0o": 8, "0x": 16 }[g[2]]; let d = g[3];
    if (pre) { if (base === 0 || base === pre) base = pre; else d = g[2] + d; } else if (base === 0) base = 10;
    if (![...d].every(c => { const v = "0123456789abcdefghijklmnopqrstuvwxyz".indexOf(c); return v >= 0 && v < base; })) throw bad();
    return (g[1] === "-" ? -1 : 1) * parseInt(d, base) || 0;
  }
  if (typeof x?.__int__ === "function") return x.__int__();
  if (!num(x)) throw new PyTypeError(`int() argument must be a string or a number, not '${typeName(x)}'`);
  if (!Number.isFinite(+x)) throw new (Number.isNaN(x) ? ValueError : OverflowError)("cannot convert float to integer");
  return Math.trunc(x) || 0;
}
export function float(x = 0) {
  if (typeof x === "string") {
    const s = x.trim().toLowerCase().replace(/(?<=\d)_(?=\d)/g, ""), m0 = /^([+-]?)(inf(?:inity)?|nan)$/.exec(s);
    if (m0) return m0[2] === "nan" ? NaN : m0[1] === "-" ? -Infinity : Infinity;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(s)) throw new ValueError(`could not convert string to float: ${repr(x)}`);
    return Number(s);
  }
  if (typeof x?.__float__ === "function") return x.__float__();
  if (!num(x)) throw new PyTypeError(`float() argument must be a string or a number, not '${typeName(x)}'`);
  return +x;
}
export function list(it = []) { return [...iter(it)]; }
export function any(it) { for (const x of iter(it)) if (bool(x)) return true; return false; }
export function all(it) { for (const x of iter(it)) if (!bool(x)) return false; return true; }
export const chr = n => String.fromCodePoint(n);
export function ord(c) { if (typeof c !== "string" || [...c].length !== 1) throw new PyTypeError("ord() expected a character"); return c.codePointAt(0); }
export const hasattr = (o, n) => o != null && Object(o)[n] !== undefined;
export function getattr(o, n, ...d) { if (hasattr(o, n)) return bind(o, n); if (d.length) return d[0]; throw new AttributeError(`'${typeName(o)}' object has no attribute '${n}'`); }
export function setattr(o, n, v) { o[n] = v; return null; }
export const callable = x => typeof x === "function" || typeof x?.__call__ === "function";
const based = (p, b) => n => (n < 0 ? "-" : "") + p + Math.abs(n).toString(b);
export const hex = based("0x", 16), bin = based("0b", 2), oct = based("0o", 8);
export const divmod = (a, b) => tuple([floordiv(a, b), mod(a, b)]);
export function pow(a, b, m0) { if (m0 === undefined) return pow_(a, b); let r = 1n, x = BigInt(a) % BigInt(m0), e = BigInt(b); const q = BigInt(m0); for (; e > 0n; e >>= 1n) { if (e & 1n) r = r * x % q; x = x * x % q; } return Number((r % q + q) % q); }
export function input(p = "") { const s = globalThis.prompt?.(p); if (s == null) throw new RuntimeError("input() was cancelled or is not available"); return s; }

const typeNames = new Map([[int, "int"], [float, "float"], [str, "str"], [bool, "bool"], [list, "list"], [tuple, "tuple"], [dict, "dict"], [set, "set"]]);
for (const [f, n] of typeNames) Object.defineProperty(f, "name", { value: n });
export function type(x) {
  if (x == null) return NoneType;
  switch (typeof x) { case "number": return Number.isInteger(x) ? int : float; case "string": return str; case "boolean": return bool; }
  return x instanceof Tuple ? tuple : Array.isArray(x) ? list : x instanceof PySet ? set : isdict(x) ? dict : x.constructor;
}
class NoneType extends Obj {}
const typeName = x => type(x)?.name || typeof x;
export function isinstance(x, T) {
  if (T instanceof Tuple) return T.some(t => isinstance(x, t));
  switch (T) {
    case int: return Number.isInteger(x) || typeof x === "boolean"; case float: return typeof x === "number";
    case str: return typeof x === "string"; case bool: return typeof x === "boolean"; case tuple: return x instanceof Tuple;
    case list: return Array.isArray(x) && !(x instanceof Tuple); case dict: return isdict(x); case set: return x instanceof PySet;
  }
  if (typeof T !== "function") throw new PyTypeError("isinstance() arg 2 must be a type or tuple of types");
  return x instanceof T || x instanceof Error && catches(x, T);
}
export const issubclass = (C, T) => T instanceof Tuple ? T.some(t => issubclass(C, t)) : C === T || C === bool && T === int || C.prototype instanceof T;

// ---- JavaScript interop ----
export function to_js(x) {
  if (x instanceof Dict) return Object.fromEntries(items(x).map(([k, v]) => [str(k), to_js(v)]));
  if (x instanceof PySet) return new Set([...x].map(to_js));
  if (Array.isArray(x)) return Array.from(x, to_js);
  return plain(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, to_js(v)])) : x;
}
export function from_js(x) {
  if (Array.isArray(x)) return x.map(from_js);
  if (x instanceof Map) return dict([...x].map(([k, v]) => [k, from_js(v)]));
  return plain(x) ? dict(Object.entries(x).map(([k, v]) => [k, from_js(v)])) : x;
}

/** The first match, or an exception: spares Python code a None check. */
export function must_query(selector, ...a) {
  const [kt, kr] = opts(a, "type", "root"), type_ = a[0] ?? kt, e = (a[1] ?? kr ?? document).querySelector(selector);
  if (!e) throw new LookupError(`no element matches ${repr(selector)}`);
  if (type_ && !(e instanceof type_)) throw new PyTypeError(`${repr(selector)} is ${e.constructor.name}, not ${type_.name}`);
  return e;
}

// ---- modules ----
const finite = (n, f) => (...a) => { const r = f(...a); if (Number.isNaN(r) && !a.some(Number.isNaN)) throw new ValueError("math domain error"); return r; };
export const math = {
  pi: Math.PI, e: Math.E, tau: 2 * Math.PI, inf: Infinity, nan: NaN,
  floor: x => typeof x?.__floor__ === "function" ? x.__floor__() : Math.floor(x), ceil: x => Math.ceil(x) || 0, trunc: x => Math.trunc(x) || 0,
  ...Object.fromEntries(["sqrt", "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "exp", "pow", "hypot"].map(n => [n, finite(n, Math[n])])),
  log(x, b) { if (x <= 0) throw new ValueError("math domain error"); return b === undefined ? Math.log(x) : Math.log(x) / Math.log(b); },
  log2: finite("log2", Math.log2), log10: finite("log10", Math.log10), fabs: Math.abs,
  degrees: r => r * 180 / Math.PI, radians: d => d * Math.PI / 180, isnan: Number.isNaN, isinf: x => Math.abs(x) === Infinity,
  gcd: (...a) => a.reduce((x, y) => { x = Math.abs(x); y = Math.abs(y); while (y) [x, y] = [y, x % y]; return x; }, 0),
  isclose(a, b, ...k) { const [r = 1e-9, t = 0] = opts(k, "rel_tol", "abs_tol"); return a === b || Math.abs(a - b) <= Math.max(r * Math.max(Math.abs(a), Math.abs(b)), t); },
  factorial(n) { if (n < 0) throw new ValueError("factorial() not defined for negative values"); let r = 1; for (let i = 2; i <= n; i++) r *= i; if (!Number.isSafeInteger(r)) throw new OverflowError("integer result exceeds 2**53"); return r; },
  prod: it => { let r = 1; for (const x of iter(it)) r = mul(r, x); return r; },
};
export const json = {
  loads(s) { try { return from_js(JSON.parse(s)); } catch (e) { throw new ValueError(e.message); } },
  dumps(x, ...a) {
    const [indent, ascii = true, sort] = opts(a, "indent", "ensure_ascii", "sort_keys"), [is, ks] = indent == null ? [", ", ": "] : [",", ": "], pad = typeof indent === "number" ? " ".repeat(indent) : indent;
    const s = v => { const q = JSON.stringify(v); return ascii ? q.replace(/[\x7f-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) : q; };
    const wrap = (o, c, parts, nl) => !parts.length ? o + c : indent == null ? o + parts.join(is) + c : `${o}\n${parts.map(p => nl + pad + p).join(",\n")}\n${nl}${c}`;
    const go = (v, nl) => {
      if (v == null) return "null"; if (typeof v === "string") return s(v); if (typeof v === "boolean") return String(v); if (typeof v === "number") return Number.isFinite(v) ? numStr(v) : Number.isNaN(v) ? "NaN" : v < 0 ? "-Infinity" : "Infinity";
      const inner = nl + (pad ?? "");
      if (Array.isArray(v)) return wrap("[", "]", v.map(i => go(i, inner)), nl);
      if (isdict(v)) { let p = items(v); if (sort) p = sorted(p); return wrap("{", "}", p.map(([k, i]) => s(typeof k === "string" ? k : go(k, "")) + ks + go(i, inner)), nl); }
      throw new PyTypeError(`Object of type ${typeName(v)} is not JSON serializable`);
    };
    return go(x, "");
  },
};
const randint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const random = {
  random: () => Math.random(), randint, uniform: (a, b) => a + Math.random() * (b - a),
  randrange(a, b, s = 1) { if (b === undefined) [a, b] = [0, a]; return a + s * randint(0, Math.ceil((b - a) / s) - 1); },
  choice(a) { if (!len(a)) throw new IndexError("Cannot choose from an empty sequence"); return getitem(a, randint(0, len(a) - 1)); },
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = randint(0, i); [a[i], a[j]] = [a[j], a[i]]; } return null; },
  sample(a, k) { const b = [...iter(a)]; if (k > b.length) throw new ValueError("Sample larger than population or is negative"); random.shuffle(b); return b.slice(0, k); },
};
export const time = { time: () => Date.now() / 1000, perf_counter: () => performance.now() / 1000 };
export const asyncio = { sleep: (s, v = null) => new Promise(r => setTimeout(r, s * 1000, v)), gather: (...a) => Promise.all(a), run: p => p, create_task: p => p };
export const functools = {
  reduce(f, it, ...init) { const i = pyIter(it); let a = init.length ? init[0] : next(i); for (const x of { [Symbol.iterator]: () => i }) a = call(f, a, x); return a; },
  partial: (f, ...a) => { const k = popkw(a); return (...b) => { const j = popkw(b); return call(f, ...a, ...b, new Kw({ ...k.o, ...j.o })); }; },
};
export const collections = {
  defaultdict(f, src) { const d = dict(src ?? []); d.missing = k => { const v = call(f); d.put(k, v); return v; }; d.wrap = s => `defaultdict(${repr(f)}, ${s})`; return d; },
  Counter(it = []) { const c = new Dict(); c.counter = true; c.missing = () => 0; counterM.update(c, it); c.wrap = s => { if (!c.size) return "Counter()"; const o = dict(counterM.most_common(c)); return `Counter(${repr(o)})`; }; return c; },
};

for (const f of [print, enumerate, zip, map, filter, sorted, reversed, sum, min, max, abs, round, int, float, str, repr, bool, list, tuple, dict, set, range, pyIter, next, len, any, all, chr, ord, type, isinstance, getattr, format, divmod, pow, input, to_js, from_js, must_query]) builtins.add(f);
for (const mod0 of [math, json, random, time, asyncio, functools, collections]) for (const f of Object.values(mod0)) if (typeof f === "function") builtins.add(f);
