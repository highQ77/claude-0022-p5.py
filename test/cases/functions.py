import asyncio
def f(a, b=2, *args, c=3, **kw): return (a, b, args, c, kw)
print(f(1), f(1, 5, 6, 7, c=8, z=9), f(b=1, a=2), f(*[1, 2, 3], **{"c": 4, "y": 5}))
def g(a, b=10, c=20): return a + b * c
print(g(1), g(1, c=2), g(c=1, a=2, b=3), g(*(1, 2, 3)))
def acc(x, items=[]): items.append(x); return items
acc(1); print(acc(2), acc(3, []))
def outer():
    n = 0
    def inc(by=1):
        nonlocal n
        n += by
        return n
    return inc
i = outer(); i(); print(i(5), i())
total = 0
def bump():
    global total
    total += 1
bump(); bump(); print(total)
fs = [lambda: i2 for i2 in range(3)]; print([h() for h in fs])
fs = [lambda i2=i2: i2 for i2 in range(3)]; print([h() for h in fs])
hs = []
for w in range(3):
    def h(w2=w): return w2 * 10
    hs.append(h)
    hs.append(lambda: w)
print([h() for h in hs], w)
def fib():
    a, b = 0, 1
    while True:
        yield a
        a, b = b, a + b
it = fib(); print([next(it) for _ in range(10)])
def sub():
    r = yield 1
    print("got", r)
    yield from [2, 3]
    return
print(list(sub()), next(iter([]), "dflt"))
def deco(fn):
    def wrapper(*args, **kwargs):
        print("call", fn.__name__, args, kwargs)
        return fn(*args, **kwargs)
    return wrapper
@deco
def hello(name, punct="!"): return "hi " + name + punct
print(hello("bob", punct="?"))
def loops():
    for i in range(5):
        if i == 9: break
    else: print("no break", i)
    for i in range(5):
        if i == 2: break
    else: print("never")
    print("i", i)
    k = 0
    while k < 3: k += 1
    else: print("while else", k)
    for x, (y, z) in [(1, (2, 3))]: print(x + y + z)
    for q in range(3):
        q += 10
        print(q, end=" ")
    n = 3
    for r in range(n): n = 0; print("r", r, end=" ")
    print()
loops()
def order():
    log = []
    try:
        log.append("a"); int("x")
    except (KeyError, ValueError) as e: log.append(type(e).__name__ + ": " + str(e))
    else: log.append("else")
    finally: log.append("fin")
    try: log.append("b")
    except Exception: log.append("no")
    else: log.append("else")
    finally: log.append("fin2")
    return log
print(order())
def errs(fn):
    try: return fn()
    except ZeroDivisionError as e: return "ZDE " + str(e)
    except (IndexError, KeyError) as e: return f"{type(e).__name__} {e}"
    except TypeError: return "TypeError"
    except Exception as e: return "other " + repr(e)
print(errs(lambda: 1 / 0), errs(lambda: [1][5]), errs(lambda: {"a": 1}["b"]), errs(lambda: 1 + "a"), errs(lambda: None + 1), errs(lambda: [].pop()), errs(lambda: (1).foo) != "", errs(lambda: [g][0](1, zz=2)), errs(lambda: [g][0](1, a=2)), [g][0](1, c=2), errs(lambda: {[]: 1}))
class MyErr(ValueError):
    def __init__(self, code): super().__init__(f"code {code}"); self.code = code
try:
    try: raise MyErr(7)
    except MyErr as e: print(e, e.code); raise
except ValueError as e2: print("again", repr(e2.code), isinstance(e2, MyErr))
try: raise RuntimeError("x") from KeyError("y")
except RuntimeError as e: print(repr(e), repr(e.__cause__))
try: assert 1 == 2, "math works"
except AssertionError as e: print("assert", e)
class CM:
    def __init__(self, n, eat=False): self.n = n; self.eat = eat
    def __enter__(self): print("enter", self.n); return self.n
    def __exit__(self, t, e, tb): print("exit", self.n, t.__name__ if t else None); return self.eat
with CM(1) as a1, CM(2, True) as b1:
    print(a1, b1); raise ValueError("eaten")
def early():
    with CM(3): return "early"
print(early())
def kind(v):
    match v:
        case 0 | 1: return "small"
        case int(): return "int"
        case "a": return "A"
        case []: return "empty"
        case [x]: return f"one {x}"
        case [x, *rest] if x == 1: return f"first {rest}"
        case (a, b): return f"pair {a} {b}"
        case {"type": "circle", "r": r}: return f"circle {r}"
        case None: return "none"
        case _: return "other"
print([kind(v) for v in [0, 5, "a", [], [9], [1, 2, 3], [4, 5], {"type": "circle", "r": 2, "z": 0}, None, 2.5]])
async def work(n):
    await asyncio.sleep(0.01 * n)
    return n * 2
async def agen():
    for i in range(3):
        await asyncio.sleep(0)
        yield i
async def main():
    print(await work(1), await asyncio.gather(work(2), work(1)))
    print([x async for x in agen()], [await work(i) for i in range(2)])
    async for v in agen(): print("v", v, end=" ")
    try: await fails()
    except ValueError as e: print("async", e)
async def fails(): raise ValueError("bad")
asyncio.run(main())
