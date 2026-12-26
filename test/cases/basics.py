import math, json
from functools import reduce, partial
from collections import defaultdict, Counter

x = 10
name = "世界"
print("hello", name, x, sep="-", end="!\n")
print(7 // 2, -7 // 2, 7 % 3, -7 % 3, 7 % -3, 2 ** 10, 7 / 2, 1 << 40, 0xff & 0x0f, 5 | 2, 5 ^ 1, ~5, -x, +x)
print([] == [], [1, [2]] == [1, [2]], (1, 2) == [1, 2], {"a": 1} == {"a": 1}, {1, 2} == {2, 1}, 1 == 1.0, True == 1, "1" == 1)
print(bool([]), bool({}), bool(""), bool(0), bool(None), bool([0]), not [], [] or "empty", [1] and "full", 0 or None)
print(1 < x < 20, 1 < 2 > 1, 3 in [1, 2, 3], "ell" in "hello", "z" not in {"a": 1}, None is None, x is not None)
a = [5, 3, 8, 1]
print(a[-1], a[1:3], a[::-1], a[:-1], a[::2], "hello"[1:4], "hello"[::-1], (1, 2, 3)[1:])
a[0] = 50; a[1:3] = [9, 9, 9]; del a[0]; a += [7]; print(a, len(a))
b = a; b.append(1); print(a is b, a)
d = {"b": 2, "a": 1, 3: "three", (1, 2): "tuple"}
d["c"] = d.get("zz", 0) + 5
for k, v in d.items(): print(k, v, end="; ")
print(); print(d, list(d.keys()), d.pop("b"), "b" in d, sorted(["b", "a"]), d.setdefault("q", []))
s = {3, 1}; s.add(2); s.discard(9); print(sorted(s), s | {5} == {1, 2, 3, 5}, s & {1}, s - {1, 2}, len(s))
print("a,b,,c".split(","), "  x y  z ".split(), "-".join(["a", "b"]), "abc".upper(), " t ".strip() + "|", "a.b.c".rsplit(".", 1), "abcabc".replace("b", "X", 1))
print("abc".find("c"), "abc".startswith("ab"), "x=1".partition("="), "Hello World".title(), "7".zfill(3), "ab".center(7, "*"), "abc".index("b"), "banana".count("a"))
print(f"{x:>5}|{x:<5}|{x:^5}|{3.14159:.2f}|{1234567:,}|{255:#x}|{0.256:.1%}|{'s':>3}|{x!r}|{name!r}|{x=}|{5:03d}|{-5:+}|{1e10:g}")
print("{} {1} {k}".format.__name__ if False else "{0} {1} {k:>4} {0!r}".format("a", 2, k=3), "%s is %d and %.2f %5s|%-5s|" % ("x", 3, 2.5, "r", "l"))
print(f"{2.5:.0f} {3.5:.0f} {0.125:.2f} {1.005:.2f} {x:{5}d}", round(2.5), round(3.5), round(2.675, 2), round(1234, -2))
print([i * i for i in range(5)], [i for i in range(10) if i % 2 if i > 3], {k: v for v, k in enumerate("ab")}, {c for c in "aab"} == {"a", "b"}, [(i, j) for i in range(2) for j in range(2)])
print(sum(i for i in range(5)), max(a), min(3, 1, 2), max(["aa", "b"], key=len), sorted([3, 1, 2], reverse=True), sorted("bca", key=lambda c: -ord(c)), any([0, 1]), all([]), min([], default=7))
print(list(zip([1, 2], "ab")), list(map(str, [1, 2])), list(filter(None, [0, 1, 2])), list(reversed([1, 2])), list(range(10, 0, -3)), range(3), len(range(0, 10, 3)))
print(int("42"), int("-7") + 1, int("ff", 16), int(3.9), float("2.5"), str(None), str([1, "a", None, True]), repr("it's"), chr(65), ord("a"), abs(-3), divmod(7, 2), hex(255), bin(5))
print(type(1).__name__, type("").__name__, type([]).__name__, isinstance(1, int), isinstance("a", (int, str)), isinstance(True, int), callable(print))
first, *mid, last = [1, 2, 3, 4]; print(first, mid, last); (p, q), r = (1, 2), 3; print(p, q, r); p, q = q, p; print(p, q)
m = n = 5; m += 1; print(m, n, "yes" if m > n else "no"); arr = [0] * 3; arr[1] += 5; print(arr, "ab" * 2, [1] + [2])
print(math.sqrt(16) == 4, math.floor(-1.5), math.gcd(12, 18), math.pi, math.isclose(0.1 + 0.2, 0.3), math.factorial(10))
print(json.dumps({"a": [1, None, True, "é\n"], "b": {}}), json.dumps([1, {"x": 2}], indent=2), json.loads('{"k": [1, 2.5]}')["k"][1])
dd = defaultdict(list); dd["x"].append(1); dd["x"].append(2); print(dict(dd), Counter("banana").most_common(2), Counter("aab")["zz"])
print(reduce(lambda a, b: a * b, [1, 2, 3, 4]), partial(int, base=2)("101"), 0.1 + 0.2, 1e-7, 1.5e300, float("inf"), -float("inf"))
if (n := len(a)) > 3: print("walrus", n)
new = 1; var = 2; function = 3; print(new + var + function)
print("tab\t", 'q"uote', "uni\u2603", """multi
line""", r"\raw")
