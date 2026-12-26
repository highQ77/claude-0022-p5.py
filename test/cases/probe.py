import math, random
# scoping and evaluation order
def shadow(list_, Array=1, Math=2, this=3):
    return Array + Math + this + math.floor(2.7) + len(list_)
print(shadow([1]))
def cond(flag):
    if flag:
        def g(): return "a"
        y = 1
    else:
        def g(): return "b"
        y = 2
    return g(), y
print(cond(True), cond(False))
log = []
def t(x): log.append(x); return x
r = t(1) < t(5) < t(3) < t(9); print(r, log)
log.clear(); v = t(0) or t([]) or t("z"); w = t(1) and t(0) and t(2); print(v, w, log)
grid = [[0] * 3 for _ in range(2)]; grid[1][2] = 7; grid[0][0] += 2; print(grid)
idx = 0
def nxt():
    global idx
    idx += 1
    return idx
arr = [0, 0, 0, 0]; arr[nxt()] += 5; print(arr, idx)
obj = {"n": {"m": [1, 2]}}; obj["n"]["m"][-1] *= 10; obj["n"]["k"] = obj["n"]["m"][:]; print(obj)
a = b = []; a.append(1); print(b); i, arr[i] = 2, 99; print(i, arr)
def sieve(n):
    flags = [True] * (n + 1); flags[0:2] = [False, False]
    for i in range(2, int(n ** 0.5) + 1):
        if flags[i]:
            for j in range(i * i, n + 1, i): flags[j] = False
    return [i for i, f in enumerate(flags) if f]
print(sieve(40))
def qsort(xs): return xs if len(xs) < 2 else qsort([x for x in xs[1:] if x < xs[0]]) + [xs[0]] + qsort([x for x in xs[1:] if x >= xs[0]])
print(qsort([3, 6, 1, 8, 2, 9, 2]))
class Node:
    def __init__(self, val, next=None): self.val = val; self.next = next
head = None
for q in range(3): head = Node(q, head)
while head: print(head.val, end="->"); head = head.next
print("end")
class Tree:
    def __init__(self): self.root = {}; self.size = 0
    def insert(self, *path, value=None):
        node = self.root
        for p in path: node = node.setdefault(p, {})
        node["$"] = value; self.size += 1
    def walk(self, node=None, depth=0):
        for k, v in sorted((node or self.root).items(), key=lambda kv: kv[0]):
            if isinstance(v, dict): yield depth, k; yield from self.walk(v, depth + 1)
tr = Tree(); tr.insert("b", "c", value=1); tr.insert("a"); print(list(tr.walk()), tr.size)
words = "the cat the dog a cat".split(); freq = {}
for word in words: freq[word] = freq.get(word, 0) + 1
print(sorted(freq.items(), key=lambda p: (-p[1], p[0])), max(freq, key=freq.get))
def nested():
    out = []
    for i in range(3):
        for j in range(3):
            if j == 1: continue
            if i == 1: break
            out.append((i, j))
        else: out.append("else" + str(i))
    return out
print(nested())
def fin():
    for k in range(3):
        try:
            if k == 1: continue
            if k == 2: return "ret"
        finally: print("fin", k, end=" ")
print(fin())
try:
    try: 1 / 0
    finally: print("inner")
except ZeroDivisionError as e: print("caught", e)
def ex_scope():
    try: {}["k"]
    except KeyError as e: msg = e
    return repr(msg), str(msg)
print(ex_scope())
class Base:
    registry = {}
    def __init_name(self): return "p"
    def template(self): return self.hook() + self.__init_name()
    def hook(self): return "base"
class Sub(Base):
    def hook(self): return "sub"
    @classmethod
    def reg(cls, k): cls.registry[k] = cls.__name__; return cls
    @property
    def size(self): return len(self.registry)
Sub.reg("x"); print(Sub().template(), Base.registry, Sub().size)
total = 0
for a1, (b1, *c1) in [(1, "xyz"), (2, [3, 4])]: total += a1; print(a1, b1, c1)
print(total, [*range(3), *"ab"], {**{"a": 1}, "b": 2}, (*[1], 2), "a" "b", not 0, -2 ** 2, 2 ** -1, 7 // -2, -7 % 5, 1 if [] else 2)
s = "héllo, 世界"; print(len(s), s[-2:], s.upper(), [ord(c) for c in s[-2:]], s.encode if False else "", "\\d\n".strip(), 'a\'b"c', "${x} `y`")
print([1, 2, 3] < [1, 3], (1, "a") < (1, "b"), max([(1, 2), (1, 3)]), sorted(["B", "a", "C"], key=str.lower), " ".join(str(x) for x in (1, 2)), [[]] * 2)
print(any(x > 2 for x in [1, 2, 3]), dict(a=1, **{"b": 2}), dict([("k", "v")]), {"a": 1} | {"a": 2}, set("aab") - {"a"}, tuple([1, 2]) + (3,), list("abc"), frozenset([1]) == {1})
x = 3
x -= 1; x *= 4; x //= 3; x **= 3; x %= 5; x |= 8; x <<= 2; x ^= 1; print(x, not x, x / 2)
lam = (lambda *a, k=1, **kw: (a, k, kw))(1, 2, k=3, z=4); print(lam)
def gen_send():
    tot = 0
    while True:
        got = yield tot
        if got is None: return
        tot += got
g = gen_send(); next(g); print([z for z in (1, 2)], next(g, "stop"))
print("%05.1f|%x|%s" % (3.14159, 255, [1]), f"{'a':*^5}{12.5:8.2f}{True}{None}{[1, 'x']}{1_000_000:_}", str(1e16) != "", 1e5 == 100000, 0.1 * 3, 1 / 3, 100 * 1.1)
assert random.randint(1, 1) == 1 and random.choice([4]) == 4
print(sum([[1], [2]], []), [i for i in range(3) for _ in range(i)], next((c for c in "xyz" if c > "x"), None), round(-2.5), round(0.5), int(-3.7), "a-b_c".replace("-", "_").split("_"), "x".join([]), "abc"[5:], [1, 2, 3][-2:])
while True:
    x += 1
    if x > 50: break
print(x); del x
print(sorted({"b": 1, "a": 2}), list({"b": 1}.values()), len({1: 2}.items()), [k for k in {"q": 1}], {1: "a"} == {1.0: "a"}, 3 in {1: 2, 3: 4}, "k" in {"k": None}, {"k": None}.get("k", 5))
print(list(map(str.upper, "ab")), str.join("-", ["a", "b"]), dict.fromkeys("ab", 0), sorted(["b", "A"], key=str.casefold))
p1 = p2 = {"z": []}; p1["z"].append(1); print(p2, p1 is p2); m1 = m2 = f"{1}"; print(m1, m2)
calls = []
def mk(): calls.append(1); return [2]
print([1] < mk() < [3], len(calls), [0] < [*mk()] < [5], len(calls))
