//! What a scope binds, where names occur, and what types they have.
use ruff_python_ast::visitor::{Visitor, walk_expr, walk_stmt};
use ruff_python_ast::*;
use ruff_text_size::Ranged;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Ty { Unknown, Int, Float, Str, Bool, List }
impl Ty {
    pub fn num(self) -> bool { matches!(self, Ty::Int | Ty::Float) }
}

/// Parameters as callers see them. `extra` functions take *args, keyword-only or **kwargs.
#[derive(Clone, Debug)]
pub struct Sig { pub names: Vec<String>, pub extra: bool }
#[derive(Debug)]
pub struct ClassInfo { pub methods: HashSet<String>, pub init: Option<Sig> }
#[derive(Clone, Debug)]
pub enum Def {
    Func(Sig),
    Class(Rc<ClassInfo>),
    /// A browser global.
    Native(String),
    /// A runtime module, or something in it.
    Std(String),
    TypeOnly,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Kind { Module, Function, Class, Comp }

pub enum Assigned<'a> { Value(&'a Expr), Aug(&'a StmtAugAssign), Ann(&'a Expr), Int }

pub struct Occ { pub pos: usize, pub nested: bool }
pub struct Loop { pub names: Vec<String>, pub target: (usize, usize), pub body: (usize, usize) }

#[derive(Default)]
pub struct Info<'a> {
    pub order: Vec<String>,
    pub stores: HashMap<String, Vec<usize>>,
    pub occs: HashMap<String, Vec<Occ>>,
    pub assigns: HashMap<String, Vec<Assigned<'a>>>,
    pub loops: Vec<Loop>,
    pub globals: HashSet<String>,
    pub nonlocals: HashSet<String>,
    /// Declared `global` by inner functions, which may be the only place that assigns them.
    pub made_global: Vec<String>,
    /// Rebound by an inner function, so nothing can be assumed about them.
    pub shared: HashSet<String>,
    pub yields: bool,
    pub awaits: bool,
    depth: usize,
    comp_target: usize,
}

pub fn names_in(e: &Expr, out: &mut Vec<String>) -> bool {
    match e {
        Expr::Name(n) => { out.push(n.id.to_string()); true }
        Expr::Tuple(t) => t.elts.iter().all(|e| names_in(e, out)),
        Expr::List(t) => t.elts.iter().all(|e| names_in(e, out)),
        _ => false,
    }
}
pub fn span(r: impl Ranged) -> (usize, usize) { (r.start().to_usize(), r.end().to_usize()) }
fn body_span(b: &[Stmt]) -> (usize, usize) {
    match (b.first(), b.last()) { (Some(a), Some(z)) => (a.start().to_usize(), z.end().to_usize()), _ => (0, 0) }
}

impl<'a> Info<'a> {
    pub fn of(body: &'a [Stmt]) -> Self {
        let mut i = Info::default();
        for s in body { i.visit_stmt(s); }
        i
    }
    pub fn of_expr(e: &'a Expr) -> Self {
        let mut i = Info::default();
        i.visit_expr(e);
        i
    }
    fn occ(&mut self, name: &str, pos: usize) {
        let nested = self.depth > 0;
        self.occs.entry(name.to_string()).or_default().push(Occ { pos, nested });
    }
    fn store(&mut self, name: &str, pos: usize) {
        self.occ(name, pos);
        if self.depth == 0 && self.comp_target == 0 {
            if !self.stores.contains_key(name) { self.order.push(name.to_string()); }
            self.stores.entry(name.to_string()).or_default().push(pos);
        }
    }
    fn assigned(&mut self, target: &Expr, a: Assigned<'a>) {
        if let (Expr::Name(n), 0) = (target, self.depth) { self.assigns.entry(n.id.to_string()).or_default().push(a); }
    }
    fn params(&mut self, p: &'a Parameters) {
        for d in p.iter_non_variadic_params().filter_map(|p| p.default.as_deref()) { self.visit_expr(d); }
    }
    fn comp(&mut self, parts: &[&'a Expr], gens: &'a [Comprehension]) {
        for g in gens {
            self.visit_expr(&g.iter);
            self.comp_target += 1;
            self.visit_expr(&g.target);
            self.comp_target -= 1;
            for i in &g.ifs { self.visit_expr(i); }
            if g.is_async { self.awaits = true; }
        }
        for p in parts { self.visit_expr(p); }
    }
    /// Loop variables that live only inside their loops can be block scoped.
    pub fn block_scoped(&self) -> HashSet<String> {
        let within = |p: usize, r: (usize, usize)| p >= r.0 && p < r.1;
        let mut ok: HashSet<String> = self.stores.keys().filter(|n| {
            self.occs[*n].iter().all(|o| !o.nested && self.loops.iter().any(|l| {
                l.names.contains(n) && (within(o.pos, l.target) || within(o.pos, l.body))
            })) && !self.globals.contains(*n) && !self.nonlocals.contains(*n)
        }).cloned().collect();
        loop { // names unpacked together must be declared the same way
            let bad: Vec<String> = self.loops.iter().filter(|l| l.names.iter().any(|n| !ok.contains(n)))
                .flat_map(|l| l.names.iter().filter(|n| ok.contains(*n)).cloned()).collect();
            if bad.is_empty() { return ok; }
            for b in bad { ok.remove(&b); }
        }
    }
}

impl<'a> Visitor<'a> for Info<'a> {
    fn visit_annotation(&mut self, _: &'a Expr) {}
    fn visit_stmt(&mut self, s: &'a Stmt) {
        match s {
            Stmt::FunctionDef(f) => {
                for d in &f.decorator_list { self.visit_expr(&d.expression); }
                self.params(&f.parameters);
                self.store(&f.name, f.name.start().to_usize());
                self.depth += 1;
                for s in &f.body { self.visit_stmt(s); }
                self.depth -= 1;
            }
            Stmt::ClassDef(c) => {
                for d in &c.decorator_list { self.visit_expr(&d.expression); }
                if let Some(a) = &c.arguments { for e in &a.args { self.visit_expr(e); } }
                self.store(&c.name, c.name.start().to_usize());
                self.depth += 1;
                for s in &c.body { self.visit_stmt(s); }
                self.depth -= 1;
            }
            Stmt::Global(g) => for n in &g.names { self.outer(n, true) },
            Stmt::Nonlocal(g) => for n in &g.names { self.outer(n, false) },
            Stmt::Import(i) => for a in &i.names {
                let n = a.asname.as_ref().unwrap_or(&a.name);
                self.store(n.split('.').next().unwrap(), a.start().to_usize());
            },
            Stmt::ImportFrom(i) => for a in i.names.iter().filter(|a| a.name.as_str() != "*") { self.store(a.asname.as_ref().unwrap_or(&a.name), a.start().to_usize()) },
            Stmt::Try(t) => {
                for h in &t.handlers {
                    let ExceptHandler::ExceptHandler(h) = h;
                    if let Some(n) = &h.name { self.store(n, n.start().to_usize()); }
                }
                walk_stmt(self, s);
            }
            Stmt::Match(m) => {
                for c in &m.cases { self.pattern(&c.pattern); }
                walk_stmt(self, s);
            }
            _ => {
                match s {
                    Stmt::Assign(a) => for t in &a.targets { self.assigned(t, Assigned::Value(&a.value)) },
                    Stmt::AugAssign(a) => self.assigned(&a.target, Assigned::Aug(a)),
                    Stmt::AnnAssign(a) => self.assigned(&a.target, Assigned::Ann(&a.annotation)),
                    Stmt::For(f) => {
                        if is_range(&f.iter) { self.assigned(&f.target, Assigned::Int); }
                        let mut names = vec![];
                        if self.depth == 0 && names_in(&f.target, &mut names) {
                            self.loops.push(Loop { names, target: span(&*f.target), body: body_span(&f.body) });
                        }
                    }
                    _ => {}
                }
                walk_stmt(self, s);
            }
        }
    }
    fn visit_expr(&mut self, e: &'a Expr) {
        match e {
            Expr::Name(n) => {
                let p = n.start().to_usize();
                if n.ctx == ExprContext::Load { self.occ(&n.id, p) } else { self.store(&n.id, p) }
            }
            Expr::Named(n) => {
                let hold = std::mem::take(&mut self.comp_target);
                self.visit_expr(&n.target);
                self.comp_target = hold;
                self.visit_expr(&n.value);
            }
            Expr::Lambda(l) => {
                if let Some(p) = &l.parameters { self.params(p); }
                self.depth += 1;
                self.visit_expr(&l.body);
                self.depth -= 1;
            }
            Expr::ListComp(c) => self.comp(&[&c.elt], &c.generators),
            Expr::SetComp(c) => self.comp(&[&c.elt], &c.generators),
            Expr::DictComp(c) => {
                let mut parts: Vec<&'a Expr> = vec![&c.value];
                parts.extend(c.key.as_deref());
                self.comp(&parts, &c.generators);
            }
            Expr::Generator(c) => {
                self.depth += 1; // runs later, like a function
                self.comp(&[&c.elt], &c.generators);
                self.depth -= 1;
            }
            _ => {
                if self.depth == 0 {
                    if matches!(e, Expr::Yield(_) | Expr::YieldFrom(_)) { self.yields = true; }
                    if matches!(e, Expr::Await(_)) { self.awaits = true; }
                }
                walk_expr(self, e);
            }
        }
    }
}
impl Info<'_> {
    fn outer(&mut self, n: &Identifier, global: bool) {
        self.occ(n, n.start().to_usize());
        if self.depth > 0 {
            self.shared.insert(n.to_string());
            if global { self.made_global.push(n.to_string()); }
        }
        else if global { self.globals.insert(n.to_string()); }
        else { self.nonlocals.insert(n.to_string()); }
    }
    fn pattern(&mut self, p: &Pattern) {
        let mut id = |i: &Option<Identifier>| if let Some(n) = i { self.store(n, n.start().to_usize()) };
        match p {
            Pattern::MatchAs(a) => { id(&a.name); if let Some(p) = &a.pattern { self.pattern(p) } }
            Pattern::MatchStar(a) => id(&a.name),
            Pattern::MatchSequence(s) => for p in &s.patterns { self.pattern(p) },
            Pattern::MatchOr(s) => for p in &s.patterns { self.pattern(p) },
            Pattern::MatchMapping(m) => for i in &m.items {
                match i {
                    MappingPatternItem::KeyPatternPair { pattern, .. } => self.pattern(pattern),
                    MappingPatternItem::Rest(n) => self.store(n, n.start().to_usize()),
                }
            },
            Pattern::MatchClass(c) => for i in &c.arguments.items {
                match i { PatternOrKeyword::Pattern(p) => self.pattern(p), PatternOrKeyword::Keyword(k) => self.pattern(&k.pattern) }
            },
            _ => {}
        }
    }
}

pub fn is_range(e: &Expr) -> bool {
    matches!(e, Expr::Call(c) if matches!(&*c.func, Expr::Name(n) if n.id == "range") && c.arguments.keywords.is_empty()
        && !c.arguments.args.iter().any(|a| a.is_starred_expr()))
}
pub fn annotation_ty(e: &Expr) -> Ty {
    let head = match e { Expr::Subscript(s) => &*s.value, e => e };
    match head {
        Expr::Name(n) => match n.id.as_str() {
            "int" => Ty::Int, "float" => Ty::Float, "str" => Ty::Str, "bool" => Ty::Bool, "list" | "List" => Ty::List,
            _ => Ty::Unknown,
        },
        _ => Ty::Unknown,
    }
}
pub fn sig_of(p: &Parameters, method: bool) -> Sig {
    let names = p.posonlyargs.iter().chain(&p.args).skip(method as usize).map(|p| p.parameter.name.to_string()).collect();
    Sig { names, extra: p.vararg.is_some() || p.kwarg.is_some() || !p.kwonlyargs.is_empty() }
}

pub struct Scope<'a> {
    pub kind: Kind,
    pub info: Info<'a>,
    pub binds: HashSet<String>,
    pub types: HashMap<String, Ty>,
    pub defs: HashMap<String, Def>,
    pub block: HashSet<String>,
    /// Still need a `let` at the top of the scope.
    pub pending: Vec<String>,
}
impl<'a> Scope<'a> {
    pub fn new(kind: Kind, info: Info<'a>) -> Self {
        let block = info.block_scoped();
        let own = |n: &String| !info.globals.contains(n) && !info.nonlocals.contains(n);
        let binds: HashSet<String> = info.order.iter().filter(|n| own(n)).cloned().collect();
        let pending = info.order.iter().filter(|n| own(n) && !block.contains(*n)).cloned().collect();
        Scope { kind, info, binds, types: HashMap::new(), defs: HashMap::new(), block, pending }
    }
    /// Bound exactly once and never touched from an inner function.
    pub fn once(&self, name: &str) -> bool {
        self.info.stores.get(name).is_some_and(|s| s.len() == 1) && !self.info.shared.contains(name) && self.binds.contains(name)
    }
}
