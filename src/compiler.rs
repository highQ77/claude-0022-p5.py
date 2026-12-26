//! Python syntax tree -> JavaScript source.
use crate::scope::*;
use crate::tables::*;
use ruff_python_ast::*;
use ruff_text_size::Ranged;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

pub struct Options { pub main: bool }
pub struct Output { pub code: String, pub mappings: String, pub imports: Vec<String> }
pub struct CompileError { pub msg: String, pub pos: usize }
type R<T> = Result<T, CompileError>;
fn err<T>(at: impl Ranged, msg: impl Into<String>) -> R<T> { Err(CompileError { msg: msg.into(), pos: at.start().to_usize() }) }

/// JavaScript expression text with its precedence.
#[derive(Clone)]
struct Js { s: String, p: u8 }
const ASSIGN: u8 = 1; const COND: u8 = 2; const OR: u8 = 3; const AND: u8 = 4; const EQ: u8 = 8; const REL: u8 = 9;
const ADD: u8 = 11; const MUL: u8 = 12; const POW: u8 = 13; const UNARY: u8 = 14; const CALL: u8 = 17; const PRIM: u8 = 18;
fn js(s: impl Into<String>, p: u8) -> Js { Js { s: s.into(), p } }
fn call(f: &str, args: &[String]) -> Js { js(format!("{f}({})", args.join(", ")), CALL) }
impl Js {
    /// Parenthesized if it binds more loosely than `p`.
    fn at(&self, p: u8) -> String { if self.p < p { format!("({})", self.s) } else { self.s.clone() } }
}

pub fn json_str(s: &str) -> String {
    let mut o = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""), '\\' => o.push_str("\\\\"), '\n' => o.push_str("\\n"), '\r' => o.push_str("\\r"),
            '\t' => o.push_str("\\t"),
            c if (c as u32) < 32 || c == '\u{2028}' || c == '\u{2029}' => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}
/// Text that can be repeated: a name or a literal, not something that builds a new object.
fn repeatable(j: &Js) -> bool { j.p == PRIM && !j.s.starts_with(['[', '`']) }
fn upper_first(s: &str) -> bool { s.chars().next().is_some_and(|c| c.is_ascii_uppercase()) }

pub fn compile(src: &str, opt: Options) -> R<Output> {
    let parsed = ruff_python_parser::parse_module(src)
        .map_err(|e| CompileError { msg: format!("SyntaxError: {}", e.error), pos: e.location.start().to_usize() })?;
    let body = &parsed.syntax().body;
    let mut c = Compiler {
        src, opt, lines: vec![], indent: 0, scopes: vec![], tmp: 0, imports: vec![], loops: vec![], caught: vec![],
        depth: 0, methods: HashSet::new(), attrs: HashSet::new(), kwargs: HashSet::new(), here: 0, can_super: false, p5: false, p5_star: false, defaults: HashMap::new(),
        starts: std::iter::once(0).chain(src.match_indices('\n').map(|(i, _)| i + 1)).collect(),
    };
    c.survey(body);
    c.module(body)?;
    let mut code = String::new();
    let mut mappings = String::new();
    let mut last = 0i64;
    for (indent, text, line) in &c.lines {
        code.push_str(&"  ".repeat(*indent));
        code.push_str(text);
        code.push('\n');
        // one segment per line: column 0, source 0, line delta, column 0
        mappings.push_str("AA");
        vlq(*line as i64 - last, &mut mappings);
        mappings.push_str("A;");
        last = *line as i64;
    }
    Ok(Output { code, mappings, imports: c.imports })
}
fn vlq(v: i64, out: &mut String) {
    let mut n = if v < 0 { (-v << 1) | 1 } else { v << 1 };
    loop {
        let d = (n & 31) | if n > 31 { 32 } else { 0 };
        out.push(b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[d as usize] as char);
        n >>= 5;
        if n == 0 { break; }
    }
}

struct Compiler<'a> {
    src: &'a str,
    opt: Options,
    lines: Vec<(usize, String, usize)>,
    indent: usize,
    scopes: Vec<Scope<'a>>,
    tmp: usize,
    imports: Vec<String>,
    /// For each enclosing loop, the label `break` must name (loops with an `else`).
    loops: Vec<Option<String>>,
    caught: Vec<String>,
    /// Nesting of blocks inside the current function.
    depth: usize,
    /// Method names defined by classes in this module, and attribute names assigned in it.
    methods: HashSet<String>,
    attrs: HashSet<String>,
    /// Names used as keyword arguments anywhere in this module.
    kwargs: HashSet<String>,
    here: usize,
    can_super: bool,
    /// p5 is imported, and with `from p5 import *`.
    p5: bool,
    p5_star: bool,
    /// Default values evaluated ahead of a function, by source position.
    defaults: HashMap<usize, String>,
    starts: Vec<usize>,
}

enum Found { Local(usize), Builtin(&'static str), Missing }

impl<'a> Compiler<'a> {
    // ---- output ----
    fn line(&mut self, s: impl Into<String>) { self.lines.push((self.indent, s.into(), self.here)); }
    fn open(&mut self, s: impl Into<String>) { self.line(s); self.indent += 1; self.depth += 1; }
    fn close(&mut self, s: impl Into<String>) { self.indent -= 1; self.depth -= 1; self.line(s); }
    fn fresh(&mut self) -> String { self.tmp += 1; format!("${}", self.tmp) }
    /// A temporary declared at the top of the current scope.
    fn temp(&mut self) -> String {
        let t = self.fresh();
        let s = self.scopes.iter_mut().rev().find(|s| s.kind != Kind::Class).unwrap();
        s.pending.push(t.clone());
        t
    }
    fn top(&mut self) -> &mut Scope<'a> { self.scopes.last_mut().unwrap() }
    fn let_line(&self) -> Option<String> {
        let p = &self.scopes.last().unwrap().pending;
        (!p.is_empty()).then(|| format!("let {};", p.iter().map(|n| js_name(n)).collect::<Vec<_>>().join(", ")))
    }

    // ---- names ----
    fn survey(&mut self, body: &'a [Stmt]) {
        use visitor::Visitor;
        struct V<'b> { methods: &'b mut HashSet<String>, attrs: &'b mut HashSet<String>, kwargs: &'b mut HashSet<String> }
        impl<'x> Visitor<'x> for V<'_> {
            fn visit_stmt(&mut self, s: &'x Stmt) {
                if let Stmt::ClassDef(c) = s {
                    for m in &c.body {
                        if let Stmt::FunctionDef(f) = m && !f.decorator_list.iter().any(|d| {
                            matches!(&d.expression, Expr::Name(n) if n.id == "property") || d.expression.is_attribute_expr()
                        }) { self.methods.insert(f.name.to_string()); }
                    }
                }
                visitor::walk_stmt(self, s);
            }
            fn visit_expr(&mut self, e: &'x Expr) {
                if let Expr::Attribute(a) = e && a.ctx == ExprContext::Store { self.attrs.insert(a.attr.to_string()); }
                if let Expr::Call(c) = e { self.kwargs.extend(c.arguments.keywords.iter().filter_map(|k| k.arg.as_ref()).map(|a| a.to_string())); }
                visitor::walk_expr(self, e);
            }
        }
        let mut v = V { methods: &mut self.methods, attrs: &mut self.attrs, kwargs: &mut self.kwargs };
        for s in body { v.visit_stmt(s); }
    }
    fn find(&self, name: &str) -> Found {
        let mut i = self.scopes.len();
        while i > 0 {
            i -= 1;
            let s = &self.scopes[i];
            if s.info.globals.contains(name) { return Found::Local(0); }
            if s.kind == Kind::Class && i + 1 != self.scopes.len() { continue; }
            if s.binds.contains(name) { return Found::Local(i); }
        }
        if let Some(b) = BUILTINS.iter().chain(EXCEPTIONS).find(|b| **b == name) { return Found::Builtin(b); }
        Found::Missing
    }
    fn def(&self, name: &str) -> Option<&Def> {
        match self.find(name) { Found::Local(i) => self.scopes[i].defs.get(name), _ => None }
    }
    fn is_builtin(&self, e: &Expr, name: &str) -> bool {
        matches!(e, Expr::Name(n) if n.id == name && matches!(self.find(name), Found::Builtin(_)))
    }
    fn load(&self, n: &ExprName) -> R<Js> {
        let name = n.id.as_str();
        match self.find(name) {
            Found::Local(i) => {
                let s = &self.scopes[i];
                match s.defs.get(name) {
                    Some(Def::Native(j)) | Some(Def::Std(j)) => return Ok(js(j.clone(), CALL)),
                    Some(Def::TypeOnly) => return err(n, format!("'{name}' can only be used in annotations")),
                    _ => {}
                }
                if s.kind == Kind::Class { return Ok(js(format!("this.{name}"), CALL)); }
                Ok(js(js_name(name), PRIM))
            }
            Found::Builtin(b) => Ok(js(format!("$.{b}"), CALL)),
            Found::Missing => match name {
                "object" => Ok(js("$.Obj", CALL)),
                "__name__" => Ok(js(if self.opt.main { "\"__main__\"" } else { "\"module\"" }, PRIM)),
                _ if is_p5_name(name) && !is_browser_name(name) => err(n, format!("name '{name}' is not defined; add `from p5 import *`")),
                _ if is_browser_name(name) => err(n, format!("name '{name}' is not defined; add `from browser import {name}`")),
                _ => err(n, format!("name '{name}' is not defined")),
            },
        }
    }

    // ---- types ----
    fn ty(&self, e: &Expr) -> Ty {
        match e {
            Expr::NumberLiteral(n) => match n.value { Number::Int(_) => Ty::Int, _ => Ty::Float },
            Expr::StringLiteral(_) | Expr::FString(_) => Ty::Str,
            Expr::BooleanLiteral(_) | Expr::Compare(_) => Ty::Bool,
            Expr::List(_) | Expr::ListComp(_) => Ty::List,
            Expr::Name(n) => match self.find(&n.id) {
                Found::Local(i) => self.scopes[i].types.get(n.id.as_str()).copied().unwrap_or(Ty::Unknown),
                _ => Ty::Unknown,
            },
            Expr::Named(n) => self.ty(&n.value),
            Expr::UnaryOp(u) => match (u.op, self.ty(&u.operand)) {
                (UnaryOp::Not, _) => Ty::Bool,
                (UnaryOp::USub | UnaryOp::UAdd, t) if t.num() => t,
                (UnaryOp::Invert, Ty::Int) => Ty::Int,
                _ => Ty::Unknown,
            },
            Expr::BinOp(b) => Self::bin_ty(b.op, self.ty(&b.left), self.ty(&b.right)),
            Expr::BoolOp(b) => {
                let t = self.ty(&b.values[0]);
                if b.values.iter().all(|v| self.ty(v) == t) { t } else { Ty::Unknown }
            }
            Expr::If(i) => { let t = self.ty(&i.body); if t == self.ty(&i.orelse) { t } else { Ty::Unknown } }
            Expr::Call(c) => match &*c.func {
                Expr::Name(n) => match self.find(&n.id) {
                    Found::Builtin("len" | "int" | "ord") => Ty::Int,
                    Found::Builtin("float") => Ty::Float,
                    Found::Builtin("str" | "repr" | "chr" | "input" | "hex" | "bin" | "oct" | "format") => Ty::Str,
                    Found::Builtin("bool" | "isinstance" | "issubclass" | "any" | "all" | "hasattr" | "callable") => Ty::Bool,
                    Found::Builtin("list" | "sorted") => Ty::List,
                    _ => Ty::Unknown,
                },
                Expr::Attribute(a) if self.ty(&a.value) == Ty::Str => match a.attr.as_str() {
                    m if STR_TO_STR.contains(&m) => Ty::Str,
                    "startswith" | "endswith" | "isdigit" | "isalpha" | "isalnum" | "isspace" => Ty::Bool,
                    "find" | "rfind" | "index" | "count" => Ty::Int,
                    "split" | "rsplit" | "splitlines" => Ty::List,
                    _ => Ty::Unknown,
                },
                _ => Ty::Unknown,
            },
            _ => Ty::Unknown,
        }
    }
    fn bin_ty(op: Operator, a: Ty, b: Ty) -> Ty {
        use Operator::*;
        match (op, a, b) {
            (Div, a, b) if a.num() && b.num() => Ty::Float,
            (Pow, _, _) => Ty::Unknown, // int ** negative int is a float
            (Add | Sub | Mult | Mod | FloorDiv, Ty::Int, Ty::Int) => Ty::Int,
            (Add | Sub | Mult | Mod | FloorDiv, a, b) if a.num() && b.num() => Ty::Float,
            (LShift | RShift | BitAnd | BitOr | BitXor, Ty::Int, Ty::Int) => Ty::Int,
            (Add, Ty::Str, Ty::Str) | (Mult, Ty::Str, Ty::Int) | (Mod, Ty::Str, _) => Ty::Str,
            (Add, Ty::List, Ty::List) | (Mult, Ty::List, Ty::Int) => Ty::List,
            _ => Ty::Unknown,
        }
    }
    /// Give a type to names whose every assignment agrees. Parameters arrive in `types` already.
    fn infer(&mut self) {
        let i = self.scopes.len() - 1;
        let params = self.scopes[i].types.clone();
        let names: Vec<String> = self.scopes[i].info.order.iter().filter(|n| {
            let s = &self.scopes[i];
            s.binds.contains(*n) && !s.info.shared.contains(*n)
                && s.info.assigns.get(*n).is_some_and(|a| a.len() == s.info.stores[*n].len())
        }).cloned().collect();
        for n in &self.scopes[i].info.order.clone() { if !names.contains(n) { self.scopes[i].types.remove(n); } }
        let of = |c: &Self, n: &str, a: &Assigned| match a {
            Assigned::Value(e) => c.ty(e),
            Assigned::Aug(a) => Self::bin_ty(a.op, c.scopes[i].types.get(n).copied().unwrap_or(Ty::Unknown), c.ty(&a.value)),
            Assigned::Ann(e) => annotation_ty(e),
            Assigned::Int => Ty::Int,
        };
        for n in &names {
            if params.contains_key(n) { continue; }
            let t = of(self, n, &self.scopes[i].info.assigns[n][0]);
            self.scopes[i].types.insert(n.clone(), t);
        }
        loop {
            let mut changed = false;
            for n in &names {
                let cur = self.scopes[i].types[n];
                if cur != Ty::Unknown && self.scopes[i].info.assigns[n].iter().any(|a| of(self, n, a) != cur) {
                    self.scopes[i].types.insert(n.clone(), Ty::Unknown);
                    changed = true;
                }
            }
            if !changed { break; }
        }
    }
    /// Record functions, classes and imports that are bound once, so uses can be resolved statically.
    fn declare(&mut self, body: &'a [Stmt]) {
        let i = self.scopes.len() - 1;
        for s in body {
            let (name, def) = match s {
                Stmt::FunctionDef(f) if f.decorator_list.is_empty() => (f.name.to_string(), Def::Func(sig_of(&f.parameters, false))),
                Stmt::ClassDef(c) if c.decorator_list.iter().all(|d| self.is_dataclass(d)) => {
                    let mut info = ClassInfo { methods: HashSet::new(), init: None };
                    for m in &c.body {
                        if let Stmt::FunctionDef(f) = m && f.decorator_list.is_empty() {
                            info.methods.insert(f.name.to_string());
                            if f.name.as_str() == "__init__" { info.init = Some(sig_of(&f.parameters, true)); }
                        }
                    }
                    (c.name.to_string(), Def::Class(Rc::new(info)))
                }
                _ => continue,
            };
            if self.scopes[i].once(&name) { self.scopes[i].defs.insert(name, def); }
        }
    }
    fn is_dataclass(&self, d: &Decorator) -> bool {
        matches!(&d.expression, Expr::Name(n) if n.id == "dataclass")
            || matches!(&d.expression, Expr::Attribute(a) if a.attr.as_str() == "dataclass")
    }

    // ---- module and functions ----
    fn module(&mut self, body: &'a [Stmt]) -> R<()> {
        let mut scope = Scope::new(Kind::Module, Info::of(body));
        for n in std::mem::take(&mut scope.info.made_global) {
            if scope.binds.insert(n.clone()) { scope.pending.push(n.clone()); scope.info.order.push(n); }
        }
        self.scopes.push(scope);
        self.declare(body);
        // Imports resolve statically even when they come after a function that uses them.
        for s in body { self.import_defs(s)?; }
        self.infer();
        self.line("import * as $ from \"./runtime.js\";");
        if self.p5 { self.line("import { $p5 } from \"./p5.js\";"); }
        let at = self.lines.len();
        for s in body { self.stmt(s)?; }
        if self.p5 && self.opt.main {
            for s in body { if let Stmt::FunctionDef(f) = s && f.name.as_str() == "preload" {
                return err(&f.name, "p5 2 has no preload(); use `async def setup()` and `img = await loadImage(...)`");
            } }
            let own: Vec<&str> = p5_handlers().filter(|h| self.scopes[0].binds.contains(*h)).collect();
            if !own.is_empty() { self.line(format!("$p5.$start({{ {} }});", own.join(", "))); }
        }
        if let Some(l) = self.let_line() { self.lines.insert(at, (0, l, 0)); }
        // The sound library is only loaded by programs that use it.
        if self.p5 && self.lines.iter().any(|l| l.1.split("$p5.").skip(1).any(|r| {
            let name = r.split(|c: char| !c.is_alphanumeric() && c != '_').next().unwrap_or("");
            p5_sound_names().any(|n| n == name)
        })) { self.lines.insert(at, (0, "import \"./p5.sound.js\";".into(), 0)); }
        let s = self.top();
        let names: Vec<String> = s.info.order.iter()
            .filter(|n| !n.starts_with('_') && !s.block.contains(*n) && !matches!(s.defs.get(*n), Some(Def::Native(_) | Def::Std(_) | Def::TypeOnly)))
            .map(|n| { let j = js_name(n); if j == *n { j } else { format!("{j} as {n}") } }).collect();
        if !names.is_empty() { self.line(format!("export {{ {} }};", names.join(", "))); }
        Ok(())
    }
    fn constant(e: &Expr) -> bool {
        match e {
            Expr::NumberLiteral(_) | Expr::StringLiteral(_) | Expr::BooleanLiteral(_) | Expr::NoneLiteral(_) => true,
            Expr::UnaryOp(u) => u.op == UnaryOp::USub && u.operand.is_number_literal_expr(),
            _ => false,
        }
    }
    /// Python evaluates defaults once, when the function is defined.
    fn eval_defaults(&mut self, p: &'a Parameters) -> R<()> {
        for d in p.iter_non_variadic_params().filter_map(|p| p.default.as_deref()) {
            if Self::constant(d) { continue; }
            let v = self.expr(d)?;
            let t = self.fresh();
            self.line(format!("const {t} = {};", v.at(ASSIGN)));
            self.defaults.insert(d.start().to_usize(), t);
        }
        Ok(())
    }
    fn default(&mut self, d: &'a Expr) -> R<String> {
        match self.defaults.get(&d.start().to_usize()) { Some(t) => Ok(t.clone()), None => Ok(self.expr(d)?.at(ASSIGN)) }
    }
    /// Parameter list, plus the statements that unpack *args and keywords.
    fn params(&mut self, p: &'a Parameters, method: bool) -> R<(String, Vec<String>)> {
        let mut head = vec![];
        for a in p.posonlyargs.iter().chain(&p.args).skip(method as usize) {
            let n = js_name(&a.parameter.name);
            head.push(match &a.default { Some(d) => format!("{n} = {}", self.default(d)?), None => n });
        }
        let mut pro = vec![];
        if p.vararg.is_some() || p.kwarg.is_some() || !p.kwonlyargs.is_empty() {
            let rest = p.vararg.as_ref().map_or("$rest".into(), |v| js_name(&v.name));
            head.push(format!("...{rest}"));
            pro.push(format!("const $kw = $.popkw({rest});"));
            match &p.vararg {
                Some(_) => pro.push(format!("{rest} = $.tuple({rest});")),
                None => pro.push("$.norest($rest);".into()),
            }
            for k in &p.kwonlyargs {
                let n = &k.parameter.name;
                let d = match &k.default { Some(d) => format!(", {}", self.default(d)?), None => String::new() };
                pro.push(format!("let {} = $kw.take({}{d});", js_name(n), json_str(n)));
            }
            pro.push(match &p.kwarg { Some(k) => format!("let {} = $kw.rest();", js_name(&k.name)), None => "$kw.end();".into() });
        }
        Ok((head.join(", "), pro))
    }
    fn param_scope(&mut self, info: Info<'a>, p: Option<&'a Parameters>) {
        let mut s = Scope::new(Kind::Function, info);
        if let Some(p) = p {
            for a in p.iter_non_variadic_params() {
                let t = match (&a.parameter.annotation, &a.default) {
                    (_, Some(d)) if d.is_none_literal_expr() => Ty::Unknown,
                    (Some(t), _) => annotation_ty(t),
                    _ => Ty::Unknown,
                };
                s.types.insert(a.parameter.name.to_string(), t);
            }
            for n in p.iter().map(|a| a.name().to_string()) {
                s.pending.retain(|x| *x != n);
                s.block.remove(&n);
                s.binds.insert(n);
            }
        }
        self.scopes.push(s);
    }
    fn function(&mut self, f: &'a StmtFunctionDef, head: &str, tail: &str, method: bool) -> R<()> {
        let info = Info::of(&f.body);
        let star = if info.yields { "*" } else { "" };
        let asy = if f.is_async { "async " } else { "" };
        let (params, pro) = self.params(&f.parameters, method)?;
        let me = method.then(|| f.parameters.posonlyargs.iter().chain(&f.parameters.args).next()).flatten().map(|p| p.parameter.name.to_string());
        let uses_me = me.as_ref().is_some_and(|m| info.occs.contains_key(m));
        self.param_scope(info, Some(&f.parameters));
        self.declare(&f.body);
        self.infer();
        let hold = (std::mem::take(&mut self.loops), std::mem::take(&mut self.caught), self.depth, std::mem::replace(&mut self.can_super, method));
        let head = head.replace("{async}", asy).replace("{*}", star);
        self.open(format!("{head}({params}) {{"));
        self.depth = 0;
        if let (Some(m), true) = (&me, uses_me) { self.line(format!("let {} = this;", js_name(m))); }
        for l in pro { self.line(l); }
        let at = self.lines.len();
        for s in &f.body { self.stmt(s)?; }
        if let Some(l) = self.let_line() { self.lines.insert(at, (self.indent, l, self.here)); }
        self.depth = 1;
        self.close(format!("}}{tail}"));
        (self.loops, self.caught, self.depth, self.can_super) = hold;
        self.scopes.pop();
        Ok(())
    }
    fn sig_names(sig: &Sig) -> String {
        sig.names.iter().map(|n| json_str(n)).chain(sig.extra.then(|| "\"*\"".into())).collect::<Vec<_>>().join(", ")
    }
    fn decorated(&mut self, name: &str, decorators: &'a [Decorator]) -> R<()> {
        for d in decorators.iter().rev().filter(|d| !self.is_dataclass(d)).collect::<Vec<_>>() {
            let f = self.expr(&d.expression)?;
            self.line(format!("{name} = $.call({}, {name});", f.at(ASSIGN)));
        }
        Ok(())
    }
    /// Can this definition be a plain JavaScript declaration?
    fn plain(&self, name: &str, decorators: &[Decorator]) -> bool {
        self.depth == 0 && self.scopes.last().unwrap().once(name) && decorators.iter().all(|d| self.is_dataclass(d))
    }
    fn set_declared(&mut self, name: &str) { self.top().pending.retain(|n| n != name); }

    fn class(&mut self, c: &'a StmtClassDef) -> R<()> {
        let name = js_name(&c.name);
        let base = match c.arguments.as_deref() {
            None => None,
            Some(a) => {
                if let Some(k) = a.keywords.first() { return err(k, "class keywords and metaclasses are not supported"); }
                let bases: Vec<&Expr> = a.args.iter().filter(|b| !matches!(b, Expr::Name(n) if matches!(self.def(&n.id), Some(Def::TypeOnly)))
                    && !matches!(b, Expr::Subscript(_))).collect();
                if bases.len() > 1 { return err(bases[1], "multiple inheritance is not supported"); }
                if let Some(Expr::Name(n)) = bases.first() && matches!(self.find(&n.id), Found::Builtin(b) if BUILTINS.contains(&b)) {
                    return err(bases[0], format!("subclassing the built-in type {} is not supported", n.id));
                }
                match bases.first() { Some(b) => Some((self.expr(b)?, *b)), None => None }
            }
        };
        let extends = match base {
            None => "$.Obj".into(),
            Some((j, Expr::Name(n))) if matches!(self.def(&n.id), Some(Def::Class(_))) || matches!(self.find(&n.id), Found::Builtin(_)) => j.at(CALL),
            Some((j, _)) => format!("$.base({})", j.s),
        };
        for s in &c.body { if let Stmt::FunctionDef(f) = s { self.eval_defaults(&f.parameters)?; } }
        let plain = self.plain(&c.name, &c.decorator_list);
        if plain { self.set_declared(&c.name); }
        self.open(format!("{}class {name} extends {extends} {{", if plain { String::new() } else { format!("{name} = ") }));

        let dataclass = c.decorator_list.iter().any(|d| self.is_dataclass(d));
        let mut scope = Scope::new(Kind::Class, Info::default());
        scope.binds.clear();
        self.scopes.push(scope);
        let (mut statics, mut params, mut fields) = (vec![], vec![], vec![]);
        for s in &c.body {
            self.at(s);
            match s {
                Stmt::Pass(_) => {}
                Stmt::Expr(e) if e.value.is_string_literal_expr() || e.value.is_ellipsis_literal_expr() => {}
                Stmt::Assign(a) => {
                    let v = self.expr(&a.value)?;
                    for t in &a.targets {
                        let Expr::Name(n) = t else { return err(t, "only plain names can be assigned in a class body") };
                        self.line(format!("static {} = {};", n.id, v.at(ASSIGN)));
                        self.top().binds.insert(n.id.to_string());
                        statics.push(json_str(&n.id));
                    }
                }
                Stmt::AnnAssign(a) => {
                    let Expr::Name(n) = &*a.target else { return err(a, "only plain names can be assigned in a class body") };
                    if dataclass { fields.push(self.field(n, a.value.as_deref())?); }
                    else if let Some(v) = &a.value {
                        let v = self.expr(v)?;
                        self.line(format!("static {} = {};", n.id, v.at(ASSIGN)));
                        self.top().binds.insert(n.id.to_string());
                        statics.push(json_str(&n.id));
                    }
                }
                Stmt::FunctionDef(f) => {
                    let (mut head, mut method) = (String::from("{async}{*}"), true);
                    for d in &f.decorator_list {
                        match &d.expression {
                            Expr::Name(n) if n.id == "property" => head = "get ".into(),
                            Expr::Name(n) if n.id == "staticmethod" => { head = "static {async}{*}".into(); method = false; statics.push(json_str(&f.name)); }
                            Expr::Name(n) if n.id == "classmethod" => { head = "static {async}{*}".into(); statics.push(json_str(&f.name)); }
                            Expr::Name(n) if n.id == "abstractmethod" => {}
                            Expr::Attribute(a) if a.attr.as_str() == "setter" => head = "set ".into(),
                            _ => return err(d, "this decorator is not supported on methods"),
                        }
                    }
                    if method && f.parameters.args.is_empty() && f.parameters.posonlyargs.is_empty() { return err(f, "method needs a self parameter"); }
                    self.function(f, &format!("{head}{}", f.name), "", method)?;
                    let sig = sig_of(&f.parameters, method);
                    if (!sig.names.is_empty() || sig.extra) && head.ends_with('}') {
                        params.push(format!("{}: [{}]", f.name, Self::sig_names(&sig)));
                    }
                }
                _ => return err(s, "this statement is not supported in a class body"),
            }
        }
        self.scopes.pop();
        self.close(if plain { "}" } else { "};" });
        if !statics.is_empty() || !params.is_empty() {
            self.line(format!("$.cls({name}, [{}], {{ {} }});", statics.join(", "), params.join(", ")));
        }
        if dataclass { self.line(format!("$.dataclass({name}, [{}]);", fields.join(", "))); }
        self.decorated(&name, &c.decorator_list)
    }
    /// A dataclass field: its name, and a function producing its default.
    fn field(&mut self, n: &ExprName, v: Option<&'a Expr>) -> R<String> {
        let d = match v {
            None => return Ok(format!("[{}]", json_str(&n.id))),
            Some(Expr::Call(c)) if matches!(&*c.func, Expr::Name(f) if f.id == "field") => {
                match c.arguments.keywords.first() {
                    Some(k) if c.arguments.len() == 1 && k.arg.as_ref().is_some_and(|a| a == "default_factory") => format!("$.call({})", self.expr(&k.value)?.at(ASSIGN)),
                    Some(k) if c.arguments.len() == 1 && k.arg.as_ref().is_some_and(|a| a == "default") => self.expr(&k.value)?.at(ASSIGN),
                    _ => return err(c, "field() only supports default or default_factory"),
                }
            }
            Some(e) if Self::constant(e) => self.expr(e)?.at(ASSIGN),
            Some(e) => return err(e, "use field(default_factory=...) for this default"),
        };
        Ok(format!("[{}, () => {d}]", json_str(&n.id)))
    }

    // ---- imports ----
    /// What an import statement makes available, when that is known at compile time.
    fn import_defs(&mut self, s: &'a Stmt) -> R<()> {
        let i = self.scopes.len() - 1;
        let add = |c: &mut Self, name: &str, d: Def, at: &Alias| -> R<()> {
            if !c.scopes[i].once(name) { return err(at, format!("'{name}' is imported and also assigned elsewhere")); }
            c.scopes[i].pending.retain(|n| n != name);
            c.scopes[i].defs.insert(name.to_string(), d);
            Ok(())
        };
        match s {
            Stmt::Import(im) => for a in &im.names {
                let m = a.name.as_str();
                let name = a.asname.as_ref().unwrap_or(&a.name).as_str();
                if m == "browser" { add(self, name, Def::Native("globalThis".into()), a)?; }
                else if m == "p5" { self.p5 = true; add(self, name, Def::Native("$p5".into()), a)?; }
                else if MODULES.iter().any(|x| x.0 == m) { add(self, name, Def::Std(format!("$.{m}")), a)?; }
                else if TYPE_MODULES.contains(&m) { add(self, name.split('.').next().unwrap(), Def::TypeOnly, a)?; }
            },
            Stmt::ImportFrom(im) => {
                let m = im.module.as_ref().map_or("", |m| m.as_str());
                for a in &im.names {
                    let (n, name) = (a.name.as_str(), a.asname.as_ref().unwrap_or(&a.name).as_str());
                    if n == "*" {
                        if m != "p5" || im.level > 0 { return err(a, "import * is only supported for p5"); }
                        if i != 0 { return err(a, "import * only allowed at module level"); }
                        (self.p5, self.p5_star) = (true, true);
                        // Names the program binds itself, and Python's built-ins, stay what they are.
                        let s = &mut self.scopes[0];
                        for n in p5_names().filter(|n| !BUILTINS.contains(n) && !EXCEPTIONS.contains(n)) {
                            if s.info.shared.contains(n) || !s.binds.insert(n.to_string()) { continue; }
                            s.defs.insert(n.to_string(), Def::Native(format!("$p5.{n}")));
                        }
                        continue;
                    }
                    if im.level > 0 { continue; }
                    if m == "p5" {
                        self.p5 = true;
                        Self::check_p5(n, a)?;
                        add(self, name, Def::Native(format!("$p5.{n}")), a)?;
                        continue;
                    }
                    if m == "browser" {
                        if !is_browser_name(n) {
                            let hint = match closest_browser_name(n) { Some(c) => format!("did you mean '{c}'?"), None => format!("for other globals use window.{n}") };
                            return err(a, format!("browser has no '{n}'; {hint}"));
                        }
                        let d = match n {
                            _ if BROWSER_HELPERS.contains(&n) => Def::Std(format!("$.{n}")),
                            _ if n == name && js_name(n) == n => Def::Native(n.into()),
                            _ => Def::Native(format!("globalThis.{n}")),
                        };
                        add(self, name, d, a)?;
                    } else if let Some((_, names)) = MODULES.iter().find(|x| x.0 == m) {
                        if !names.contains(&n) { return err(a, format!("{m}.{n} is not available")); }
                        add(self, name, Def::Std(format!("$.{m}.{n}")), a)?;
                    } else if TYPE_MODULES.contains(&m) { add(self, name, Def::TypeOnly, a)?; }
                }
            }
            _ => {}
        }
        Ok(())
    }
    fn import(&mut self, s: &'a Stmt) -> R<()> {
        let module_level = self.depth == 0 && self.scopes.len() == 1;
        if !module_level { self.import_defs(s)?; }
        let known = |m: &str| m == "browser" || m == "p5" || TYPE_MODULES.contains(&m) || MODULES.iter().any(|x| x.0 == m);
        let add = |c: &mut Self, m: &str, level: u32, text: String, names: Vec<&str>| -> R<()> {
            if !module_level { return err(s, "importing another file is only supported at the top of a module"); }
            let up = if level < 2 { "./".into() } else { "../".repeat(level as usize - 1) };
            let path = format!("{up}{}", m.replace('.', "/"));
            c.line(format!("import {text} from {};", json_str(&format!("{path}.js"))));
            c.imports.push(path);
            for n in names {
                if !c.scopes[0].once(n) { return err(s, format!("'{n}' is imported and also assigned elsewhere")); }
                c.set_declared(n);
            }
            Ok(())
        };
        match s {
            Stmt::Import(im) => for a in &im.names {
                if known(&a.name) { continue; }
                if a.name.contains('.') && a.asname.is_none() { return err(a, "use `import a.b as name`"); }
                let n = a.asname.as_ref().unwrap_or(&a.name);
                add(self, &a.name, 0, format!("* as {}", js_name(n)), vec![n])?;
            },
            Stmt::ImportFrom(im) => {
                let m = im.module.as_ref().map_or("", |m| m.as_str());
                if im.level == 0 && known(m) { return Ok(()); }
                if m.is_empty() { return err(im, "use `from .module import name`"); }
                let names: Vec<&str> = im.names.iter().map(|a| a.asname.as_ref().unwrap_or(&a.name).as_str()).collect();
                if im.names.iter().any(|a| a.name.as_str() == "*") { return err(im, "import * is not supported"); }
                let list: Vec<String> = im.names.iter().zip(&names).map(|(a, n)| {
                    let j = js_name(n);
                    if j == a.name.as_str() { j } else { format!("{} as {j}", a.name) }
                }).collect();
                add(self, m, im.level, format!("{{ {} }}", list.join(", ")), names)?;
            }
            _ => {}
        }
        Ok(())
    }

    // ---- statements ----
    fn at(&mut self, s: impl Ranged) { self.here = self.starts.partition_point(|&p| p <= s.start().to_usize()) - 1; }
    fn block(&mut self, b: &'a [Stmt]) -> R<()> { for s in b { self.stmt(s)?; } Ok(()) }

    fn stmt(&mut self, s: &'a Stmt) -> R<()> {
        self.at(s);
        match s {
            Stmt::Expr(e) => {
                if e.value.is_string_literal_expr() || e.value.is_ellipsis_literal_expr() { return Ok(()); }
                let j = self.expr(&e.value)?;
                self.line(format!("{};", j.s));
            }
            Stmt::Pass(_) => {}
            Stmt::Assign(a) => self.assign(a)?,
            Stmt::AnnAssign(a) => if let Some(v) = &a.value {
                let j = self.expr(v)?;
                self.assign_to(&a.target, j)?;
            },
            Stmt::AugAssign(a) => self.aug(a)?,
            Stmt::Return(r) => {
                let v = match &r.value { Some(v) => format!(" {}", self.expr(v)?.s), None => " null".into() };
                let v = if self.scopes.last().unwrap().info.yields && r.value.is_none() { String::new() } else { v };
                self.line(format!("return{v};"));
            }
            Stmt::If(i) => {
                let t = self.test(&i.test)?;
                self.open(format!("if ({}) {{", t.s));
                self.block(&i.body)?;
                for c in &i.elif_else_clauses {
                    match &c.test {
                        None => self.close_open("} else {"),
                        Some(t) => { let t = self.test(t)?; self.close_open(&format!("}} else if ({}) {{", t.s)); }
                    }
                    self.block(&c.body)?;
                }
                self.close("}");
            }
            Stmt::While(w) => {
                let t = self.test(&w.test)?;
                self.looped(&w.orelse, |c| { c.open(format!("while ({}) {{", t.s)); c.block(&w.body)?; c.close("}"); Ok(()) })?;
            }
            Stmt::For(f) => self.for_(f)?,
            Stmt::Break(_) => { let l = match self.loops.last() { Some(Some(l)) => format!("break {l};"), _ => "break;".into() }; self.line(l); }
            Stmt::Continue(_) => self.line("continue;"),
            Stmt::FunctionDef(f) => {
                self.eval_defaults(&f.parameters)?;
                let name = js_name(&f.name);
                let plain = self.plain(&f.name, &f.decorator_list);
                if plain { self.set_declared(&f.name); }
                let head = format!("{}{{async}}function{{*}} {name}", if plain { String::new() } else { format!("{name} = ") });
                self.function(f, &head, if plain { "" } else { ";" }, false)?;
                let sig = sig_of(&f.parameters, false);
                if !sig.names.is_empty() || sig.extra { self.line(format!("$.def({name}, {});", Self::sig_names(&sig))); }
                self.decorated(&name, &f.decorator_list)?;
            }
            Stmt::ClassDef(c) => self.class(c)?,
            Stmt::Import(_) | Stmt::ImportFrom(_) => self.import(s)?,
            Stmt::Global(_) | Stmt::Nonlocal(_) => {}
            Stmt::Raise(r) => {
                let e = match &r.exc {
                    None => match self.caught.last() { Some(c) => c.clone(), None => return err(r, "bare raise outside an except block") },
                    Some(e) => {
                        let fresh = matches!(&**e, Expr::Call(c) if matches!(&*c.func, Expr::Name(n) if EXCEPTIONS.contains(&n.id.as_str()) || matches!(self.def(&n.id), Some(Def::Class(_)))));
                        let j = self.expr(e)?;
                        match &r.cause {
                            Some(c) => { let c = self.expr(c)?; format!("$.exc({}, {})", j.at(ASSIGN), c.at(ASSIGN)) }
                            None if fresh => j.s,
                            None => format!("$.exc({})", j.s),
                        }
                    }
                };
                self.line(format!("throw {e};"));
            }
            Stmt::Assert(a) => {
                let t = self.test(&a.test)?;
                let m = match &a.msg { Some(m) => self.expr(m)?.at(ASSIGN), None => String::new() };
                self.line(format!("if (!{}) throw new $.AssertionError({m});", t.at(UNARY)));
            }
            Stmt::Delete(d) => for t in &d.targets {
                let j = match t {
                    Expr::Name(n) => format!("{} = undefined", self.load(n)?.s),
                    Expr::Attribute(a) => format!("delete {}.{}", self.expr(&a.value)?.at(CALL), a.attr),
                    Expr::Subscript(x) => {
                        let o = self.expr(&x.value)?.at(ASSIGN);
                        match &*x.slice {
                            Expr::Slice(sl) => format!("$.setslice({o}, {}, [])", self.slice(sl)?),
                            i => format!("$.delitem({o}, {})", self.expr(i)?.at(ASSIGN)),
                        }
                    }
                    _ => return err(t, "cannot delete this"),
                };
                self.line(format!("{j};"));
            },
            Stmt::Try(t) => self.try_(t)?,
            Stmt::With(w) => self.with(w, 0)?,
            Stmt::Match(m) => self.match_(m)?,
            Stmt::TypeAlias(_) => {}
            Stmt::IpyEscapeCommand(_) => return err(s, "IPython commands are not supported"),
        }
        Ok(())
    }
    fn close_open(&mut self, s: &str) { self.indent -= 1; self.line(s); self.indent += 1; }

    /// A loop; with an `else`, `break` jumps past a labelled block holding both.
    fn looped(&mut self, orelse: &'a [Stmt], f: impl FnOnce(&mut Self) -> R<()>) -> R<()> {
        let label = (!orelse.is_empty()).then(|| self.fresh());
        if let Some(l) = &label { self.open(format!("{l}: {{")); }
        self.loops.push(label.clone());
        f(self)?;
        self.loops.pop();
        if label.is_some() { self.block(orelse)?; self.close("}"); }
        Ok(())
    }
    fn for_(&mut self, f: &'a StmtFor) -> R<()> {
        let mut names = vec![];
        let simple = names_in(&f.target, &mut names);
        let s = self.scopes.last().unwrap();
        let block = simple && names.iter().all(|n| s.block.contains(n));
        let body = span_of(&f.body);
        let changed = names.iter().any(|n| s.info.stores.get(n).is_some_and(|p| p.iter().any(|&p| p >= body.0 && p < body.1)));
        let is_range = is_range(&f.iter) && matches!(self.find("range"), Found::Builtin(_)) && !f.is_async;
        // for i in range(...) as a counting loop
        if let (true, true, false, Expr::Name(n), Expr::Call(c)) = (is_range, block, changed, &*f.target, &*f.iter) {
            let a = &c.arguments.args;
            let step = match a.get(2) {
                None => Some(1i64),
                Some(Expr::NumberLiteral(k)) => match &k.value { Number::Int(i) => i.as_i64().filter(|i| *i != 0), _ => None },
                Some(Expr::UnaryOp(u)) if u.op == UnaryOp::USub => match &*u.operand {
                    Expr::NumberLiteral(k) => match &k.value { Number::Int(i) => i.as_i64().filter(|i| *i != 0).map(|i| -i), _ => None },
                    _ => None,
                },
                _ => None,
            };
            if let (Some(step), 1..=3) = (step, a.len()) {
                let v = js_name(&n.id);
                let from = if a.len() > 1 { self.expr(&a[0])?.at(ASSIGN) } else { "0".into() };
                let stop = &a[if a.len() > 1 { 1 } else { 0 }];
                let (bind, to) = if stop.is_number_literal_expr() { (String::new(), self.expr(stop)?.s) } else {
                    let t = self.fresh();
                    let j = self.expr(stop)?;
                    (format!(", {t} = {}", j.at(ASSIGN)), t)
                };
                let (cmp, inc) = match step {
                    1 => ("<", format!("{v}++")), -1 => (">", format!("{v}--")),
                    s if s > 0 => ("<", format!("{v} += {s}")), s => (">", format!("{v} -= {}", -s)),
                };
                return self.looped(&f.orelse, |c| {
                    c.open(format!("for (let {v} = {from}{bind}; {v} {cmp} {to}; {inc}) {{"));
                    c.block(&f.body)?;
                    c.close("}");
                    Ok(())
                });
            }
        }
        let it = if f.is_async { self.expr(&f.iter)?.at(ASSIGN) } else { self.iter(&f.iter)? };
        let aw = if f.is_async { " await" } else { "" };
        let (target, after) = if simple {
            let kw = match (block, changed) { (true, false) => "const ", (true, true) => "let ", _ => "" };
            (format!("{kw}{}", self.pattern_target(&f.target)?), None)
        } else { let t = self.fresh(); (format!("const {t}"), Some(t)) };
        self.looped(&f.orelse, |c| {
            c.open(format!("for{aw} ({target} of {it}) {{"));
            if let Some(t) = after { c.assign_to(&f.target, js(t, PRIM))?; }
            c.block(&f.body)?;
            c.close("}");
            Ok(())
        })
    }
    /// Destructuring target made only of names (and starred names).
    fn pattern_target(&mut self, e: &'a Expr) -> R<String> {
        match e {
            Expr::Name(n) => Ok(js_name(&n.id)),
            Expr::Tuple(ExprTuple { elts, .. }) | Expr::List(ExprList { elts, .. }) => {
                let v = elts.iter().map(|e| self.pattern_target(e)).collect::<R<Vec<_>>>()?;
                Ok(format!("[{}]", v.join(", ")))
            }
            _ => err(e, "unsupported target"),
        }
    }
    fn assign(&mut self, a: &'a StmtAssign) -> R<()> {
        // a, b = b, a needs no intermediate tuple
        if let [t @ (Expr::Tuple(_) | Expr::List(_))] = &a.targets[..] && let Expr::Tuple(v) = &*a.value {
            let mut names = vec![];
            let elts = match t { Expr::Tuple(t) => &t.elts, Expr::List(t) => &t.elts, _ => unreachable!() };
            if names_in(t, &mut names) && elts.len() == v.elts.len() && elts.iter().all(|e| e.is_name_expr()) && !v.elts.iter().any(|e| e.is_starred_expr()) {
                let vals = self.args(&v.elts)?;
                let kw = self.fresh_let(&names, t.start().to_usize());
                let line = format!("{kw}{} = [{}];", self.pattern_target(t)?, vals.join(", "));
                self.line(line);
                return Ok(());
            }
        }
        let v = self.expr(&a.value)?;
        if a.targets.len() == 1 { return self.assign_to(&a.targets[0], v); }
        let v = if repeatable(&v) { v } else { let t = self.fresh(); self.line(format!("const {t} = {};", v.at(ASSIGN))); js(t, PRIM) };
        for t in &a.targets { self.assign_to(t, v.clone())?; }
        Ok(())
    }
    /// `let ` when this statement is the first thing to mention every one of these names.
    fn fresh_let(&mut self, names: &[String], pos: usize) -> &'static str {
        let depth = self.depth;
        let s = self.top();
        if depth != 0 || !names.iter().all(|n| s.pending.contains(n) && s.info.occs[n].iter().all(|o| o.pos >= pos)) { return ""; }
        s.pending.retain(|n| !names.contains(n));
        "let "
    }
    fn assign_to(&mut self, t: &'a Expr, v: Js) -> R<()> {
        match t {
            Expr::Name(n) => {
                let kw = self.fresh_let(&[n.id.to_string()], n.start().to_usize());
                self.line(format!("{kw}{} = {};", js_name(&n.id), v.at(ASSIGN)));
            }
            Expr::Attribute(a) => { let o = self.receiver(&a.value)?; self.line(format!("{o}.{} = {};", a.attr, v.at(ASSIGN))); }
            Expr::Subscript(s) => {
                let o = self.expr(&s.value)?.at(ASSIGN);
                let l = match &*s.slice {
                    Expr::Slice(sl) => format!("$.setslice({o}, {}, {});", self.slice(sl)?, v.at(ASSIGN)),
                    i => format!("$.setitem({o}, {}, {});", self.expr(i)?.at(ASSIGN), v.at(ASSIGN)),
                };
                self.line(l);
            }
            Expr::Tuple(ExprTuple { elts, .. }) | Expr::List(ExprList { elts, .. }) => {
                let star = elts.iter().position(|e| e.is_starred_expr());
                let v = match star {
                    None => format!("$.unpack({}, {})", v.at(ASSIGN), elts.len()),
                    Some(i) => format!("$.unpack({}, {i}, {})", v.at(ASSIGN), elts.len() - i - 1),
                };
                let bare: Vec<&Expr> = elts.iter().map(|e| match e { Expr::Starred(s) => &*s.value, e => e }).collect();
                if bare.iter().all(|e| e.is_name_expr()) {
                    let names: Vec<String> = bare.iter().filter_map(|e| e.as_name_expr()).map(|n| n.id.to_string()).collect();
                    let kw = self.fresh_let(&names, t.start().to_usize());
                    self.line(format!("{kw}[{}] = {v};", names.iter().map(|n| js_name(n)).collect::<Vec<_>>().join(", ")));
                } else {
                    let tmp = self.fresh();
                    self.line(format!("const {tmp} = {v};"));
                    for (i, e) in bare.into_iter().enumerate() { self.assign_to(e, js(format!("{tmp}[{i}]"), CALL))?; }
                }
            }
            _ => return err(t, "cannot assign to this"),
        }
        Ok(())
    }
    /// Make an operand safe to mention twice.
    fn once(&mut self, e: &'a Expr) -> R<String> {
        let j = self.expr(e)?;
        if repeatable(&j) || Self::constant(e) { return Ok(j.at(PRIM)); }
        let t = self.fresh();
        self.line(format!("const {t} = {};", j.at(ASSIGN)));
        Ok(t)
    }
    fn aug(&mut self, a: &'a StmtAugAssign) -> R<()> {
        let (get, set): (Js, Box<dyn Fn(String) -> String>) = match &*a.target {
            Expr::Name(n) => { let j = self.load(n)?; let s = j.s.clone(); (j, Box::new(move |v| format!("{s} = {v};"))) }
            Expr::Attribute(x) => {
                let o = if x.value.is_name_expr() { self.receiver(&x.value)? } else { self.once(&x.value)? };
                let r = format!("{o}.{}", x.attr);
                (js(r.clone(), CALL), Box::new(move |v| format!("{r} = {v};")))
            }
            Expr::Subscript(s) if !s.slice.is_slice_expr() => {
                let (o, i) = (self.once(&s.value)?, self.once(&s.slice)?);
                (call("$.getitem", &[o.clone(), i.clone()]), Box::new(move |v| format!("$.setitem({o}, {i}, {v});")))
            }
            t => return err(t, "unsupported target"),
        };
        let (lt, rt) = (self.ty(&a.target), self.ty(&a.value));
        let r = self.expr(&a.value)?;
        // x += 1 when both sides are known numbers or strings
        let op = match a.op { Operator::Add => "+", Operator::Sub => "-", Operator::Mult => "*", _ => "" };
        if a.target.is_name_expr() && !op.is_empty() && (lt.num() && rt.num() || op == "+" && lt == Ty::Str && rt == Ty::Str) {
            self.line(format!("{} {op}= {};", get.s, r.at(ASSIGN)));
            return Ok(());
        }
        let v = match a.op {
            Operator::Add if !(lt.num() && rt.num()) => call("$.iadd", &[get.s, r.at(ASSIGN)]),
            Operator::BitOr | Operator::BitAnd | Operator::BitXor | Operator::Sub if !(lt.num() && rt.num()) => {
                let n = match a.op { Operator::BitOr => "|", Operator::BitAnd => "&", Operator::BitXor => "^", _ => "-" };
                call("$.iop", &[json_str(n), get.s, r.at(ASSIGN)])
            }
            _ => self.binary(a.op, get, lt, r, rt, &a.value),
        };
        self.line(set(v.at(ASSIGN)));
        Ok(())
    }
    fn try_(&mut self, t: &'a StmtTry) -> R<()> {
        if t.is_star { return err(t, "except* is not supported"); }
        let fin = !t.finalbody.is_empty();
        let nested = fin && !t.orelse.is_empty();
        let ok = (!t.orelse.is_empty()).then(|| self.temp());
        if nested { self.open("try {"); }
        if let Some(ok) = &ok { self.line(format!("{ok} = false;")); }
        self.open("try {");
        self.block(&t.body)?;
        if let Some(ok) = &ok { self.line(format!("{ok} = true;")); }
        if !t.handlers.is_empty() {
            let e = self.fresh();
            self.close_open(&format!("}} catch ({e}) {{"));
            self.caught.push(e.clone());
            let mut first = true;
            let mut all = false;
            for h in &t.handlers {
                let ExceptHandler::ExceptHandler(h) = h;
                self.at(h);
                match &h.type_ {
                    Some(ty) => {
                        let ty = self.expr(ty)?;
                        let c = format!("if ($.catches({e}, {})) {{", ty.at(ASSIGN));
                        if first { self.open(c) } else { self.close_open(&format!("}} else {c}")) }
                    }
                    None => { all = true; if first { self.open("{") } else { self.close_open("} else {") } }
                }
                first = false;
                if let Some(n) = &h.name { self.line(format!("{} = $.caught({e});", js_name(n))); }
                self.block(&h.body)?;
            }
            self.close(if all { "}".into() } else { format!("}} else throw {e};") });
            self.caught.pop();
        }
        let finish = |c: &mut Self| -> R<()> { c.close_open("} finally {"); c.block(&t.finalbody) };
        if fin && !nested { finish(self)?; }
        self.close("}");
        if let Some(ok) = &ok { self.open(format!("if ({ok}) {{")); self.block(&t.orelse)?; self.close("}"); }
        if nested { finish(self)?; self.close("}"); }
        Ok(())
    }
    fn with(&mut self, w: &'a StmtWith, i: usize) -> R<()> {
        let Some(item) = w.items.get(i) else { return self.block(&w.body) };
        let (f, aw) = if w.is_async { ("$.aenter", "await ") } else { ("$.enter", "") };
        let (t, e, c) = (self.fresh(), self.fresh(), self.expr(&item.context_expr)?);
        self.line(format!("const {t} = {aw}{f}({});", c.at(ASSIGN)));
        if let Some(v) = &item.optional_vars { self.assign_to(v, js(format!("{t}.value"), CALL))?; }
        self.open("try {");
        self.with(w, i + 1)?;
        self.close_open(&format!("}} catch ({e}) {{"));
        self.line(format!("{aw}{t}.fail({e});"));
        self.close_open("} finally {");
        self.line(format!("{aw}{t}.done();"));
        self.close("}");
        Ok(())
    }
    fn match_(&mut self, m: &'a StmtMatch) -> R<()> {
        let v = self.fresh();
        let s = self.expr(&m.subject)?;
        let label = self.fresh();
        self.open(format!("{label}: {{"));
        self.line(format!("const {v} = {};", s.at(ASSIGN)));
        for c in &m.cases {
            self.at(c);
            let mut t = self.pattern(&c.pattern, &v)?;
            if let Some(g) = &c.guard { t.push(self.test(g)?.at(AND)); }
            self.open(if t.is_empty() { "{".into() } else { format!("if ({}) {{", t.join(" && ")) });
            self.block(&c.body)?;
            self.line(format!("break {label};"));
            self.close("}");
        }
        self.close("}");
        Ok(())
    }
    /// Conditions (some of which bind names) that must all hold.
    fn pattern(&mut self, p: &'a Pattern, v: &str) -> R<Vec<String>> {
        let bind = |n: &Identifier, v: &str| format!("({} = {v}, true)", js_name(n));
        Ok(match p {
            Pattern::MatchValue(x) => vec![format!("$.eq({v}, {})", self.expr(&x.value)?.at(ASSIGN))],
            Pattern::MatchSingleton(s) => vec![match s.value { Singleton::None => format!("{v} == null"), Singleton::True => format!("{v} === true"), Singleton::False => format!("{v} === false") }],
            Pattern::MatchAs(a) => {
                let mut c = match &a.pattern { Some(p) => self.pattern(p, v)?, None => vec![] };
                if let Some(n) = &a.name { c.push(bind(n, v)); }
                c
            }
            Pattern::MatchOr(o) => {
                let mut alts = vec![];
                for p in &o.patterns { let c = self.pattern(p, v)?; alts.push(if c.is_empty() { "true".into() } else { c.join(" && ") }); }
                vec![format!("({})", alts.join(" || "))]
            }
            Pattern::MatchSequence(s) => {
                let star = s.patterns.iter().position(|p| matches!(p, Pattern::MatchStar(_)));
                let n = s.patterns.len();
                let mut c = vec![match star { None => format!("$.isseq({v}, {n})"), Some(_) => format!("$.isseq({v}, {}, true)", n - 1) }];
                for (i, p) in s.patterns.iter().enumerate() {
                    if let Pattern::MatchStar(st) = p {
                        if let Some(name) = &st.name { c.push(bind(name, &format!("[...{v}].slice({i}, {v}.length - {})", n - 1 - i))); }
                        continue;
                    }
                    let at = if star.is_some_and(|s| i > s) { format!("{v}[{v}.length - {}]", n - i) } else { format!("{v}[{i}]") };
                    let t = self.temp();
                    c.push(format!("({t} = {at}, true)"));
                    c.extend(self.pattern(p, &t)?);
                }
                c
            }
            Pattern::MatchMapping(m) => {
                let mut c = vec![format!("$.isdict({v})")];
                for i in &m.items {
                    let MappingPatternItem::KeyPatternPair { key, pattern } = i else { return err(m, "** in mapping patterns is not supported") };
                    let k = self.expr(key)?.at(ASSIGN);
                    let t = self.temp();
                    c.push(format!("$.in({k}, {v})"));
                    c.push(format!("({t} = $.getitem({v}, {k}), true)"));
                    c.extend(self.pattern(pattern, &t)?);
                }
                c
            }
            Pattern::MatchClass(k) => {
                let mut c = vec![format!("$.isinstance({v}, {})", self.expr(&k.cls)?.at(ASSIGN))];
                for i in &k.arguments.items {
                    match i {
                        PatternOrKeyword::Keyword(a) => { let t = self.temp(); c.push(format!("({t} = {v}.{}, true)", a.attr)); c.extend(self.pattern(&a.pattern, &t)?); }
                        PatternOrKeyword::Pattern(p) if matches!(&*k.cls, Expr::Name(n) if matches!(self.find(&n.id), Found::Builtin(_))) => c.extend(self.pattern(p, v)?),
                        PatternOrKeyword::Pattern(p) => return err(p, "positional class patterns are not supported; use name=pattern"),
                    }
                }
                c
            }
            Pattern::MatchStar(s) => return err(s, "unexpected star pattern"),
        })
    }

    // ---- expressions ----
    fn args(&mut self, a: &'a [Expr]) -> R<Vec<String>> { a.iter().map(|e| Ok(self.expr(e)?.at(ASSIGN))).collect() }
    /// The object part of `obj.attr`.
    fn receiver(&mut self, e: &'a Expr) -> R<String> {
        if let Expr::Call(c) = e && matches!(&*c.func, Expr::Name(n) if n.id == "super") && c.arguments.is_empty() {
            if !self.can_super { return err(e, "super() is only supported directly inside a method"); }
            return Ok("super".into());
        }
        let j = self.expr(e)?;
        Ok(if e.is_number_literal_expr() { format!("({})", j.s) } else { j.at(CALL) })
    }
    fn iter(&mut self, e: &'a Expr) -> R<String> {
        let j = self.expr(e)?;
        let direct = matches!(self.ty(e), Ty::List | Ty::Str) || e.is_tuple_expr() || e.is_generator_expr()
            || matches!(e, Expr::Call(c) if ["range", "enumerate", "zip", "reversed", "map", "filter", "set"].iter().any(|b| self.is_builtin(&c.func, b)));
        Ok(if direct { j.at(ASSIGN) } else { format!("$.each({})", j.at(ASSIGN)) })
    }
    /// An expression used only for its truth value.
    fn test(&mut self, e: &'a Expr) -> R<Js> {
        match e {
            Expr::BoolOp(b) => {
                let (op, p) = if b.op == BoolOp::And { (" && ", AND) } else { (" || ", OR) };
                let v = b.values.iter().map(|v| Ok(self.test(v)?.at(p + 1))).collect::<R<Vec<_>>>()?;
                Ok(js(v.join(op), p))
            }
            Expr::UnaryOp(u) if u.op == UnaryOp::Not => { let j = self.test(&u.operand)?; Ok(js(format!("!{}", j.at(UNARY)), UNARY)) }
            _ => {
                let j = self.expr(e)?;
                Ok(match self.ty(e) {
                    Ty::Bool | Ty::Int | Ty::Str => j,
                    Ty::List => js(format!("{}.length", j.at(CALL)), CALL),
                    _ => call("$.bool", &[j.at(ASSIGN)]),
                })
            }
        }
    }
    fn expr(&mut self, e: &'a Expr) -> R<Js> {
        Ok(match e {
            Expr::NumberLiteral(n) => match &n.value {
                Number::Int(i) => match i.as_u64() {
                    Some(v) if v <= 1 << 53 => js(v.to_string(), PRIM),
                    _ => return err(n, "integer too large: JavaScript numbers are exact only up to 2**53"),
                },
                Number::Float(f) => js(if f.is_finite() { format!("{f:?}").trim_end_matches(".0").to_string() } else { "Infinity".into() }, PRIM),
                Number::Complex { .. } => return err(n, "complex numbers are not supported"),
            },
            Expr::StringLiteral(s) => js(json_str(s.value.to_str()), PRIM),
            Expr::BytesLiteral(_) => return err(e, "bytes are not supported"),
            Expr::BooleanLiteral(b) => js(if b.value { "true" } else { "false" }, PRIM),
            Expr::NoneLiteral(_) => js("null", PRIM),
            Expr::EllipsisLiteral(_) => return err(e, "... is not supported as a value"),
            Expr::Name(n) => self.load(n)?,
            Expr::FString(f) => self.fstring(f)?,
            Expr::List(l) => js(format!("[{}]", self.args(&l.elts)?.join(", ")), PRIM),
            Expr::Tuple(t) => call("$.tuple", &[format!("[{}]", self.args(&t.elts)?.join(", "))]),
            Expr::Set(s) => call("$.set", &[format!("[{}]", self.args(&s.elts)?.join(", "))]),
            Expr::Dict(d) => {
                let mut v = vec![];
                for i in &d.items {
                    let x = self.expr(&i.value)?.at(ASSIGN);
                    v.push(match &i.key { Some(k) => format!("[{}, {x}]", self.expr(k)?.at(ASSIGN)), None => format!("...$.items({x})") });
                }
                call("$.dict", &[format!("[{}]", v.join(", "))])
            }
            Expr::Starred(s) => js(format!("...{}", self.iter(&s.value)?), ASSIGN),
            Expr::Named(n) => {
                let Expr::Name(t) = &*n.target else { return err(e, "unsupported target") };
                js(format!("{} = {}", js_name(&t.id), self.expr(&n.value)?.at(ASSIGN)), 0)
            }
            Expr::BoolOp(b) => self.boolop(b)?,
            Expr::UnaryOp(u) => match u.op {
                UnaryOp::Not => self.test(e)?,
                UnaryOp::USub | UnaryOp::UAdd if self.ty(&u.operand).num() => {
                    let j = self.expr(&u.operand)?;
                    // -x with x itself negative must not become --x
                    js(format!("{}{}", if u.op == UnaryOp::USub { "-" } else { "+" }, j.at(POW + 2)), UNARY)
                }
                UnaryOp::USub => call("$.neg", &[self.expr(&u.operand)?.at(ASSIGN)]),
                UnaryOp::UAdd => js(format!("+{}", self.expr(&u.operand)?.at(CALL)), UNARY),
                UnaryOp::Invert => call("$.invert", &[self.expr(&u.operand)?.at(ASSIGN)]),
            },
            Expr::BinOp(b) => {
                let (lt, rt) = (self.ty(&b.left), self.ty(&b.right));
                let (l, r) = (self.expr(&b.left)?, self.expr(&b.right)?);
                self.binary(b.op, l, lt, r, rt, &b.right)
            }
            Expr::Compare(c) => self.compare(c)?,
            Expr::If(i) => {
                let t = self.test(&i.test)?;
                let (a, b) = (self.expr(&i.body)?, self.expr(&i.orelse)?);
                js(format!("{} ? {} : {}", t.at(OR), a.at(ASSIGN), b.at(ASSIGN)), COND)
            }
            Expr::Attribute(a) => self.attribute(a)?,
            Expr::Subscript(s) => {
                let o = self.expr(&s.value)?.at(ASSIGN);
                match &*s.slice {
                    Expr::Slice(sl) => call("$.slice", &[o, self.slice(sl)?]),
                    i => call("$.getitem", &[o, self.expr(i)?.at(ASSIGN)]),
                }
            }
            Expr::Call(c) => self.call(c)?,
            Expr::Lambda(l) => self.lambda(l)?,
            Expr::ListComp(c) => self.comp(e, Some(&c.elt), None, &c.generators)?,
            Expr::SetComp(c) => { let j = self.comp(e, Some(&c.elt), None, &c.generators)?; call("$.set", &[j.s]) }
            Expr::DictComp(c) => {
                let Some(k) = &c.key else { return err(e, "** in a dict comprehension is not supported") };
                let j = self.comp(e, Some(k), Some(&c.value), &c.generators)?;
                call("$.dict", &[j.s])
            }
            Expr::Generator(c) => self.comp(e, Some(&c.elt), None, &c.generators)?,
            Expr::Await(a) => js(format!("await {}", self.expr(&a.value)?.at(UNARY)), UNARY),
            Expr::Yield(y) => js(match &y.value { Some(v) => format!("yield {}", self.expr(v)?.at(ASSIGN)), None => "yield null".into() }, ASSIGN),
            Expr::YieldFrom(y) => js(format!("yield* {}", self.iter(&y.value)?), ASSIGN),
            Expr::Slice(_) => return err(e, "slices in a multi-dimensional index are not supported"),
            Expr::TString(_) => return err(e, "t-strings are not supported"),
            Expr::IpyEscapeCommand(_) => return err(e, "IPython commands are not supported"),
        })
    }
    fn slice(&mut self, s: &'a ExprSlice) -> R<String> {
        let mut v = vec![];
        for p in [&s.lower, &s.upper, &s.step] { v.push(match p { Some(e) => self.expr(e)?.at(ASSIGN), None => "null".into() }); }
        Ok(v.join(", "))
    }
    fn fstring(&mut self, f: &'a ExprFString) -> R<Js> {
        let mut o = String::from("`");
        for p in f.value.iter() {
            match p {
                FStringPartRef::Literal(l) => template(&l.value, &mut o),
                FStringPartRef::FString(f) => self.elements(&f.elements, &mut o)?,
            }
        }
        o.push('`');
        Ok(js(o, PRIM))
    }
    fn elements(&mut self, els: &'a InterpolatedStringElements, o: &mut String) -> R<()> {
        for x in els.iter() {
            match x {
                InterpolatedStringElement::Literal(l) => template(&l.value, o),
                InterpolatedStringElement::Interpolation(i) => {
                    if i.debug_text.is_some() {
                        let (from, end) = (i.start().to_usize() + 1, i.expression.end().to_usize());
                        let rest = &self.src[end..];
                        let eq = rest.find('=').map_or(0, |p| p + 1);
                        let ws = rest[eq..].len() - rest[eq..].trim_start().len();
                        template(&self.src[from..end + eq + ws], o);
                    }
                    let t = self.ty(&i.expression);
                    let mut v = self.expr(&i.expression)?.at(ASSIGN);
                    let repr = matches!(i.conversion, ConversionFlag::Repr | ConversionFlag::Ascii) || i.debug_text.is_some() && i.format_spec.is_none() && matches!(i.conversion, ConversionFlag::None);
                    if repr { v = format!("$.repr({v})"); }
                    if let Some(s) = &i.format_spec {
                        let mut spec = String::from("`");
                        self.elements(&s.elements, &mut spec)?;
                        v = format!("$.format({v}, {spec}`)");
                    } else if !repr && !matches!(t, Ty::Str | Ty::Int) { v = format!("$.str({v})"); }
                    o.push_str(&format!("${{{v}}}"));
                }
            }
        }
        Ok(())
    }
    fn boolop(&mut self, b: &'a ExprBoolOp) -> R<Js> {
        let and = b.op == BoolOp::And;
        // JavaScript agrees with Python about the truth of these types.
        let native = b.values[..b.values.len() - 1].iter().all(|v| matches!(self.ty(v), Ty::Bool | Ty::Int | Ty::Str));
        let v = b.values.iter().map(|v| self.expr(v)).collect::<R<Vec<_>>>()?;
        if native {
            let (op, p) = if and { (" && ", AND) } else { (" || ", OR) };
            return Ok(js(v.iter().map(|v| v.at(p + 1)).collect::<Vec<_>>().join(op), p));
        }
        let mut it = v.into_iter().rev();
        let mut acc = it.next().unwrap();
        for x in it {
            let t = self.temp();
            let (yes, no) = if and { (acc.at(ASSIGN), t.clone()) } else { (t.clone(), acc.at(ASSIGN)) };
            acc = js(format!("$.bool({t} = {}) ? {yes} : {no}", x.at(ASSIGN)), COND);
        }
        Ok(acc)
    }
    fn binary(&mut self, op: Operator, l: Js, lt: Ty, r: Js, rt: Ty, right: &Expr) -> Js {
        use Operator::*;
        let nums = lt.num() && rt.num();
        let nonzero = matches!(right, Expr::NumberLiteral(n) if match &n.value { Number::Int(i) => i.as_u64() != Some(0), Number::Float(f) => *f != 0.0, _ => false });
        match op {
            Add if nums || lt == Ty::Str && rt == Ty::Str => js(format!("{} + {}", l.at(ADD), r.at(ADD + 1)), ADD),
            Sub if nums => js(format!("{} - {}", l.at(ADD), r.at(ADD + 1)), ADD),
            Mult if nums => js(format!("{} * {}", l.at(MUL), r.at(MUL + 1)), MUL),
            Div if nums && nonzero => js(format!("{} / {}", l.at(MUL), r.at(MUL + 1)), MUL),
            FloorDiv if nums && nonzero => js(format!("Math.floor({} / {})", l.at(MUL), r.at(MUL + 1)), CALL),
            Pow if nums => js(format!("{} ** {}", l.at(POW + 2), r.at(POW)), POW),
            _ => {
                let f = match op {
                    Add => "add", Sub => "sub", Mult => "mul", Div => "div", FloorDiv => "floordiv", Mod => "mod", Pow => "pow",
                    LShift => "lshift", RShift => "rshift", BitAnd => "and", BitOr => "or", BitXor => "xor", MatMult => "matmul",
                };
                call(&format!("$.{f}"), &[l.at(ASSIGN), r.at(ASSIGN)])
            }
        }
    }
    fn compare(&mut self, c: &'a ExprCompare) -> R<Js> {
        let mut parts = vec![];
        let mut left = self.expr(&c.operands[0])?;
        for (i, op) in c.ops.iter().enumerate() {
            let (a, b) = (&c.operands[i], &c.operands[i + 1]);
            let mut right = self.expr(b)?;
            let mut again = right.clone();
            if i + 1 < c.ops.len() && !repeatable(&right) {
                let t = self.temp();
                right = js(format!("{t} = {}", right.at(ASSIGN)), 0);
                again = js(t, PRIM);
            }
            let (lt, rt) = (self.ty(a), self.ty(b));
            let none = a.is_none_literal_expr() || b.is_none_literal_expr();
            let same = lt.num() && rt.num() || lt == rt && matches!(lt, Ty::Str | Ty::Bool);
            let infix = |o: &str, p: u8| js(format!("{} {o} {}", left.at(p), right.at(p + 1)), p);
            let two = || [left.at(ASSIGN), right.at(ASSIGN)];
            parts.push(match op {
                CmpOp::Is | CmpOp::Eq if none => infix("==", EQ),
                CmpOp::IsNot | CmpOp::NotEq if none => infix("!=", EQ),
                CmpOp::Is => infix("===", EQ),
                CmpOp::IsNot => infix("!==", EQ),
                CmpOp::Eq if same => infix("===", EQ),
                CmpOp::NotEq if same => infix("!==", EQ),
                CmpOp::Eq => call("$.eq", &two()),
                CmpOp::NotEq => js(format!("!{}", call("$.eq", &two()).s), UNARY),
                CmpOp::In => call("$.in", &two()),
                CmpOp::NotIn => js(format!("!{}", call("$.in", &two()).s), UNARY),
                _ => {
                    let (o, f) = match op { CmpOp::Lt => ("<", "$.lt"), CmpOp::LtE => ("<=", "$.le"), CmpOp::Gt => (">", "$.gt"), _ => (">=", "$.ge") };
                    if lt.num() && rt.num() { infix(o, REL) } else { call(f, &two()) }
                }
            });
            left = again;
        }
        if parts.len() == 1 { return Ok(parts.pop().unwrap()); }
        Ok(js(parts.iter().map(|p| p.at(AND + 1)).collect::<Vec<_>>().join(" && "), AND))
    }
    fn attr_name(a: &str) -> &str { match a { "__class__" => "constructor", "__name__" => "name", a => a } }
    fn check_p5(n: &str, at: impl Ranged) -> R<()> {
        if is_p5_name(n) { return Ok(()); }
        if p5_handlers().any(|h| h == n) { return err(at, format!("p5 has no '{n}'; define it yourself with `def {n}():`")); }
        err(at, match closest_p5_name(n) { Some(c) => format!("p5 has no '{n}'; did you mean '{c}'?"), None => format!("p5 has no '{n}'") })
    }
    /// `math.sqrt`: check that the runtime has it.
    fn std_member(&self, a: &ExprAttribute) -> R<bool> {
        let Expr::Name(n) = &*a.value else { return Ok(false) };
        if let Some(Def::Native(m)) = self.def(&n.id) && m == "$p5" { Self::check_p5(&a.attr, &a.attr)?; }
        let Some(Def::Std(m)) = self.def(&n.id) else { return Ok(false) };
        let Some((name, names)) = MODULES.iter().find(|x| m[2..] == *x.0) else { return Ok(false) };
        if !names.contains(&a.attr.as_str()) { return err(&a.attr, format!("{name}.{} is not available", a.attr)); }
        Ok(true)
    }
    /// `str.lower` and friends: a method taken from a built-in type.
    fn type_member(&self, a: &ExprAttribute) -> R<Option<Js>> {
        let Expr::Name(n) = &*a.value else { return Ok(None) };
        if !matches!(self.find(&n.id), Found::Builtin("str" | "list" | "dict" | "set" | "tuple" | "int" | "float" | "bool")) { return Ok(None); }
        match a.attr.as_str() {
            "__name__" => Ok(None),
            "fromkeys" if n.id == "dict" => Ok(Some(js("$.fromkeys", CALL))),
            m if METHODS.contains(&m) => Ok(Some(call("$.method", &[json_str(m)]))),
            m => err(&a.attr, format!("{}.{m} is not available", n.id)),
        }
    }
    fn attribute(&mut self, a: &'a ExprAttribute) -> R<Js> {
        if let Some(j) = self.type_member(a)? { return Ok(j); }
        let std = self.std_member(a)?;
        let o = self.receiver(&a.value)?;
        let n = a.attr.as_str();
        // A method taken as a value stays bound to its object.
        if !std && o != "super" && (self.methods.contains(n) || METHODS.contains(&n)) && !self.attrs.contains(n) {
            return Ok(call("$.bind", &[o, json_str(n)]));
        }
        Ok(js(format!("{o}.{}", Self::attr_name(n)), CALL))
    }
    fn keywords(&mut self, k: &'a [Keyword]) -> R<Option<String>> {
        if k.is_empty() { return Ok(None); }
        let (mut own, mut spread) = (vec![], vec![]);
        for k in k {
            let v = self.expr(&k.value)?.at(ASSIGN);
            match &k.arg { Some(n) => own.push(format!("{n}: {v}")), None => spread.push(v) }
        }
        let mut a = vec![if own.is_empty() { "{}".into() } else { format!("{{ {} }}", own.join(", ")) }];
        a.extend(spread);
        Ok(Some(format!("$.kw({})", a.join(", "))))
    }
    /// Place keyword arguments by position when the callee's parameters are known.
    fn placed(&mut self, sig: &Sig, c: &'a Arguments) -> R<Option<Vec<String>>> {
        if c.keywords.is_empty() { return Ok(Some(self.args(&c.args)?)); }
        if sig.extra || c.args.iter().any(|a| a.is_starred_expr()) || c.keywords.iter().any(|k| k.arg.is_none()) { return Ok(None); }
        let mut v: Vec<Option<String>> = self.args(&c.args)?.into_iter().map(Some).collect();
        for k in &c.keywords {
            let n = k.arg.as_ref().unwrap();
            let Some(i) = sig.names.iter().position(|x| x == n.as_str()) else { return err(k, format!("unexpected keyword argument '{n}'")) };
            if v.len() <= i { v.resize(i + 1, None); }
            if v[i].is_some() { return err(k, format!("multiple values for argument '{n}'")); }
            v[i] = Some(self.expr(&k.value)?.at(ASSIGN));
        }
        Ok(Some(v.into_iter().map(|x| x.unwrap_or("undefined".into())).collect()))
    }
    fn call(&mut self, c: &'a ExprCall) -> R<Js> {
        let a = &c.arguments;
        let has_dict = a.args.iter().any(|a| a.is_dict_expr());
        match &*c.func {
            Expr::Name(n) => {
                let found = self.find(&n.id);
                let def = self.def(&n.id).cloned();
                if n.id == "super" && matches!(found, Found::Missing) { return err(c, "super() must be followed by .method(...)"); }
                let f = self.load(n)?.s;
                match (found, def) {
                    (_, Some(Def::Func(sig))) => if let Some(v) = self.placed(&sig, a)? { return Ok(call(&f, &v)); },
                    (_, Some(Def::Class(info))) => {
                        let sig = info.init.clone();
                        if a.keywords.is_empty() { return Ok(call(&format!("new {f}"), &self.args(&a.args)?)); }
                        if let Some(sig) = sig && let Some(v) = self.placed(&sig, a)? { return Ok(call(&format!("new {f}"), &v)); }
                    }
                    (Found::Builtin(b), _) => {
                        let mut v = self.args(&a.args)?;
                        // Both Python and p5 have map(); p5's takes a value and two ranges.
                        if b == "map" && self.p5_star && v.len() >= 5 { return Ok(call("$p5.map", &v)); }
                        v.extend(self.keywords(&a.keywords)?);
                        return Ok(call(&if EXCEPTIONS.contains(&b) { format!("new {f}") } else { f }, &v));
                    }
                    (_, Some(Def::Std(_))) if a.keywords.is_empty() && !upper_first(&n.id) => return Ok(call(&f, &self.args(&a.args)?)),
                    (_, Some(Def::Native(j))) if a.keywords.is_empty() && !has_dict => {
                        let base = j.rsplit('.').next().unwrap();
                        let new = upper_first(base) && !NOT_CONSTRUCTORS.contains(&base);
                        return Ok(call(&if new { format!("new {f}") } else { f }, &self.args(&a.args)?));
                    }
                    _ => {}
                }
                let mut v = vec![f];
                v.extend(self.args(&a.args)?);
                v.extend(self.keywords(&a.keywords)?);
                Ok(call("$.call", &v))
            }
            Expr::Attribute(m) => {
                let n = m.attr.as_str();
                if let Some(f) = self.type_member(m)? {
                    let mut v = vec![f.s];
                    v.extend(self.args(&a.args)?);
                    v.extend(self.keywords(&a.keywords)?);
                    return Ok(call("$.call", &v));
                }
                let std = self.std_member(m)?;
                // Base.method(self, ...)
                if let Expr::Name(k) = &*m.value && let Some(Def::Class(i)) = self.def(&k.id) && i.methods.contains(n) && a.keywords.is_empty() {
                    let f = format!("{}.prototype.{n}.call", js_name(&k.id));
                    return Ok(call(&f, &self.args(&a.args)?));
                }
                let o = self.receiver(&m.value)?;
                let mut v = self.args(&a.args)?;
                let kw = self.keywords(&a.keywords)?;
                if o == "super" {
                    if let Some(k) = kw { v = { let mut x = vec![format!("super.{n}")]; x.extend(v); x.push(k); vec![format!("...$.place({})", x.join(", "))] }; }
                    return Ok(call(&format!("super.{n}"), &v));
                }
                if n == "new" && kw.is_none() && !has_dict { return Ok(call(&format!("new {o}"), &v)); }
                if n == "new" { v.insert(0, o); v.extend(kw); return Ok(call("$.construct", &v)); }
                if std && kw.is_none() && !upper_first(n) { return Ok(call(&format!("{o}.{n}"), &v)); }
                if std || kw.is_some() || has_dict || METHODS.contains(&n) || upper_first(n) || self.attrs.contains(n) {
                    v.insert(0, json_str(n));
                    v.insert(0, o);
                    v.extend(kw);
                    return Ok(call("$.m", &v));
                }
                Ok(call(&format!("{o}.{}", Self::attr_name(n)), &v))
            }
            f => {
                let mut v = vec![self.expr(f)?.at(ASSIGN)];
                v.extend(self.args(&a.args)?);
                v.extend(self.keywords(&a.keywords)?);
                Ok(call("$.call", &v))
            }
        }
    }
    fn lambda(&mut self, l: &'a ExprLambda) -> R<Js> {
        let mut outer = vec![];
        if let Some(p) = &l.parameters {
            for d in p.iter_non_variadic_params().filter_map(|p| p.default.as_deref()) {
                if Self::constant(d) { continue; }
                let v = self.expr(d)?.at(ASSIGN);
                let t = self.fresh();
                self.defaults.insert(d.start().to_usize(), t.clone());
                outer.push((t, v));
            }
        }
        let (params, pro) = match &l.parameters { Some(p) => self.params(p, false)?, None => (String::new(), vec![]) };
        let info = Info::of_expr(&l.body);
        if info.yields { return err(l, "yield in a lambda is not supported"); }
        self.param_scope(info, l.parameters.as_deref());
        let body = self.expr(&l.body)?;
        let lets = self.let_line();
        self.scopes.pop();
        let f = if lets.is_none() && pro.is_empty() { format!("({params}) => {}", body.at(ASSIGN)) }
            else { format!("({params}) => {{ {}{} return {}; }}", pro.join(" "), lets.unwrap_or_default(), body.s) };
        let f = match &l.parameters {
            Some(p) if p.iter().any(|a| self.kwargs.contains(a.name().as_str())) => format!("$.def({f}, {})", Self::sig_names(&sig_of(p, false))),
            _ => f,
        };
        if outer.is_empty() { let p = if f.starts_with("$.def") { CALL } else { ASSIGN }; return Ok(js(f, p)); }
        let (t, v): (Vec<_>, Vec<_>) = outer.into_iter().unzip();
        Ok(js(format!("(({}) => {f})({})", t.join(", "), v.join(", ")), CALL))
    }
    /// List comprehensions (arrays), and generator expressions.
    fn comp(&mut self, e: &'a Expr, elt: Option<&'a Expr>, value: Option<&'a Expr>, gens: &'a [Comprehension]) -> R<Js> {
        let elt = elt.unwrap();
        let lazy = e.is_generator_expr();
        let mut names = vec![];
        for g in gens { if !names_in(&g.target, &mut names) { return err(&g.target, "unsupported comprehension target"); } }
        // Facts about the inside: closures over the variables, and await.
        let mut parts: Vec<&Expr> = vec![elt];
        parts.extend(value);
        for (i, g) in gens.iter().enumerate() { parts.extend(&g.ifs); if i > 0 { parts.push(&g.iter); } }
        let infos: Vec<Info> = parts.iter().map(|p| Info::of_expr(p)).collect();
        let captured = infos.iter().any(|i| names.iter().any(|n| i.occs.get(n).is_some_and(|o| o.iter().any(|o| o.nested))));
        let asy = infos.iter().any(|i| i.awaits) || gens.iter().any(|g| g.is_async);
        if asy && lazy { return err(e, "async generator expressions are not supported; use a list comprehension"); }

        // The first iterable belongs to the enclosing scope.
        let first = if gens[0].is_async { self.expr(&gens[0].iter)?.at(ASSIGN) } else { self.iter(&gens[0].iter)? };
        let clash = Info::of_expr(&gens[0].iter).occs.keys().any(|k| names.contains(k));
        let mut s = Scope::new(Kind::Comp, Info::default());
        s.binds = names.iter().cloned().collect();
        if is_range(&gens[0].iter) && let Expr::Name(n) = &gens[0].target { s.types.insert(n.id.to_string(), Ty::Int); }
        self.scopes.push(s);
        let mut item = self.expr(elt)?.at(ASSIGN);
        if let Some(v) = value { item = format!("[{item}, {}]", self.expr(v)?.at(ASSIGN)); }
        if !lazy && !asy && !captured && gens.len() == 1 && gens[0].ifs.is_empty() && self.scopes.last().unwrap().pending.is_empty() {
            let t = self.pattern_target(&gens[0].target)?;
            self.scopes.pop();
            return Ok(js(format!("Array.from({first}, ({t}) => {item})"), CALL));
        }
        let mut body = String::new();
        for (i, g) in gens.iter().enumerate() {
            let it = if i == 0 { if clash { "$it".into() } else { first.clone() } } else if g.is_async { self.expr(&g.iter)?.at(ASSIGN) } else { self.iter(&g.iter)? };
            let t = self.pattern_target(&g.target)?;
            body.push_str(&format!("for{} ({}{t} of {it}) ", if g.is_async { " await" } else { "" }, if captured { "" } else { "const " }));
            for c in &g.ifs { body.push_str(&format!("if ({}) ", self.test(c)?.s)); }
        }
        let mut lets = self.scopes.pop().unwrap().pending;
        if captured { lets.extend(names.iter().map(|n| js_name(n))); }
        let lets = if lets.is_empty() { String::new() } else { format!("let {}; ", lets.join(", ")) };
        let (p, a) = if clash { ("$it", first) } else { ("", String::new()) };
        Ok(if lazy { js(format!("(function* ({p}) {{ {lets}{body}yield {item}; }})({a})"), CALL) }
        else {
            let f = format!("({}({p}) => {{ {lets}const $r = []; {body}$r.push({item}); return $r; }})({a})", if asy { "async " } else { "" });
            if asy { js(format!("await {f}"), UNARY) } else { js(f, CALL) }
        })
    }
}
fn template(s: &str, o: &mut String) {
    for c in s.chars() {
        match c { '`' => o.push_str("\\`"), '\\' => o.push_str("\\\\"), '$' => o.push_str("\\$"), '\r' => o.push_str("\\r"), c => o.push(c) }
    }
}
fn span_of(b: &[Stmt]) -> (usize, usize) {
    match (b.first(), b.last()) { (Some(a), Some(z)) => (a.start().to_usize(), z.end().to_usize()), _ => (0, 0) }
}
