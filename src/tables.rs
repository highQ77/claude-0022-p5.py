//! Names the compiler has to know about.

/// Methods of str, list, dict and set. Calls to these go through `$.m`, which
/// falls back to the object's own method (so `classList.add` still works).
pub const METHODS: &[&str] = &[
    "upper", "lower", "strip", "lstrip", "rstrip", "split", "rsplit", "splitlines", "join", "replace", "startswith",
    "endswith", "find", "rfind", "index", "count", "isdigit", "isalpha", "isalnum", "isspace", "isupper", "islower",
    "title", "capitalize", "center", "ljust", "rjust", "zfill", "format", "partition", "rpartition", "removeprefix",
    "removesuffix", "swapcase", "casefold", "append", "extend", "insert", "remove", "pop", "clear", "sort", "reverse",
    "copy", "get", "items", "keys", "values", "popitem", "setdefault", "update", "add", "discard", "union",
    "intersection", "difference", "symmetric_difference", "issubset", "issuperset", "isdisjoint", "most_common",
];
pub const STR_TO_STR: &[&str] = &[
    "upper", "lower", "strip", "lstrip", "rstrip", "join", "replace", "title", "capitalize", "center", "ljust",
    "rjust", "zfill", "format", "removeprefix", "removesuffix", "swapcase", "casefold",
];

pub const BUILTINS: &[&str] = &[
    "print", "len", "range", "enumerate", "zip", "map", "filter", "sorted", "reversed", "sum", "min", "max", "abs",
    "round", "int", "float", "str", "repr", "bool", "list", "tuple", "dict", "set", "frozenset", "isinstance",
    "issubclass", "type", "any", "all", "iter", "next", "chr", "ord", "hasattr", "getattr", "setattr", "callable",
    "hex", "bin", "oct", "divmod", "pow", "input", "format",
];
pub const EXCEPTIONS: &[&str] = &[
    "BaseException", "Exception", "ValueError", "TypeError", "KeyError", "IndexError", "LookupError", "AttributeError",
    "RuntimeError", "NotImplementedError", "ZeroDivisionError", "ArithmeticError", "OverflowError", "StopIteration",
    "AssertionError", "NameError", "OSError", "TimeoutError",
];

pub const MODULES: &[(&str, &[&str])] = &[
    ("math", &["pi", "e", "tau", "inf", "nan", "floor", "ceil", "trunc", "sqrt", "sin", "cos", "tan", "asin", "acos",
        "atan", "atan2", "exp", "log", "log2", "log10", "pow", "fabs", "hypot", "degrees", "radians", "gcd", "isnan",
        "isinf", "isclose", "factorial", "prod"]),
    ("json", &["loads", "dumps"]),
    ("random", &["random", "randint", "uniform", "choice", "shuffle", "sample", "randrange"]),
    ("time", &["time", "perf_counter"]),
    ("asyncio", &["sleep", "gather", "run", "create_task"]),
    ("functools", &["reduce", "partial"]),
    ("collections", &["defaultdict", "Counter"]),
];
/// Only meaningful to type checkers, or handled at compile time.
pub const TYPE_MODULES: &[&str] = &["typing", "__future__", "collections.abc", "dataclasses", "abc"];

/// Every global in lib.dom.d.ts plus JavaScript's own, one per line (tools/gen-dom.mjs).
const BROWSER: &str = include_str!("browser_names.txt");
/// Things `browser` exports that live in the runtime.
pub const BROWSER_HELPERS: &[&str] = &["to_js", "from_js", "must_query"];
pub fn is_browser_name(n: &str) -> bool { BROWSER.lines().any(|l| l == n) }
/// What p5 offers (tools/gen-p5.mjs). A leading "!" marks functions the sketch
/// defines and p5 calls, "~" what p5.sound adds.
const P5: &str = include_str!("p5_names.txt");
pub fn p5_names() -> impl Iterator<Item = &'static str> { P5.lines().filter(|l| !l.starts_with('!')).map(|l| l.trim_start_matches('~')) }
pub fn p5_sound_names() -> impl Iterator<Item = &'static str> { P5.lines().filter_map(|l| l.strip_prefix('~')) }
pub fn p5_handlers() -> impl Iterator<Item = &'static str> { P5.lines().filter_map(|l| l.strip_prefix('!')) }
pub fn is_p5_name(n: &str) -> bool { p5_names().any(|l| l == n) }
pub fn closest_p5_name(n: &str) -> Option<&'static str> { closest(n, p5_names()) }
pub fn closest_browser_name(n: &str) -> Option<&'static str> { closest(n, BROWSER.lines()) }
/// The closest known name, if it is close enough to be a typo.
fn closest(n: &str, names: impl Iterator<Item = &'static str>) -> Option<&'static str> {
    let limit = (n.chars().count() / 4).clamp(1, 3);
    names.map(|l| (distance(&n.to_lowercase(), &l.to_lowercase()), distance(n, l), l))
        .filter(|x| x.0 <= limit).min_by_key(|x| (x.0, x.1)).map(|x| x.2)
}
/// Edit distance, counting swapped neighbours as one edit.
fn distance(a: &str, b: &str) -> usize {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let mut d = vec![vec![0; b.len() + 1]; a.len() + 1];
    for i in 0..=a.len() {
        for j in 0..=b.len() {
            d[i][j] = if i == 0 || j == 0 { i + j } else {
                let mut m = (d[i - 1][j] + 1).min(d[i][j - 1] + 1).min(d[i - 1][j - 1] + (a[i - 1] != b[j - 1]) as usize);
                if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] { m = m.min(d[i - 2][j - 2] + 1); }
                m
            };
        }
    }
    d[a.len()][b.len()]
}

/// JavaScript functions that look like classes but are meant to be called.
pub const NOT_CONSTRUCTORS: &[&str] = &["String", "Number", "Boolean", "BigInt", "Symbol", "Object"];

const RESERVED: &[&str] = &[
    "arguments", "await", "case", "catch", "const", "debugger", "default", "delete", "do", "enum", "eval", "export",
    "extends", "function", "implements", "instanceof", "interface", "let", "new", "null", "package", "private",
    "protected", "public", "static", "super", "switch", "this", "throw", "true", "false", "typeof", "undefined", "var",
    "void", "with", "yield", "NaN", "Infinity",
    // globals that generated code relies on
    "Array", "Math", "globalThis",
];
pub fn js_name(n: &str) -> String {
    if RESERVED.contains(&n) { format!("{n}$") } else { n.to_string() }
}
