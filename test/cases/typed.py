def area(w: float, h: float) -> float: return w * h + 1
def greet(name: str, n: int = 2) -> str:
    s = "hi "
    for i in range(n): s += name + str(i)
    return s
def count(xs: list) -> int:
    n = 0
    for x in xs:
        if x: n += 1
    return n
def mixed(flag: bool):
    v = 1
    if flag: v = "s"
    return v + v
def neg(a: int): return -a - -a, 2 - (3 - a), (2 ** 3) ** 2, -2 ** 2, (-2) ** 2, 10 / 4 * 3, 10 // 4 * 2
def shared():
    t = 1
    def set_t():
        nonlocal t
        t = [1]
    set_t()
    return t + [2]
def chain(a: int, xs: list):
    def nxt(): xs.append(1); return len(xs)
    return a < nxt() < 5, xs, not xs, xs and "x", a and xs
print(area(2.5, 1), greet("x"), count([0, 1, "", 2]), mixed(True), mixed(False), neg(3), shared(), chain(0, []))
n = 5
squares = {i: i * i for i in range(n)}
evens = [k for k, v in squares.items() if v % 2 == 0]
print(squares, evens, f"{n} {n / 2} {'y' if n else 'n'} {{literal}} `tick` ${n}", sum(x * y for x, y in zip(evens, evens)))
x = 5
print([x for x in [x, x + 1]], x, [[c for c in range(r)] for r in range(3)])
