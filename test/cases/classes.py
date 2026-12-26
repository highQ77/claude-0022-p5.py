from dataclasses import dataclass, field
from typing import Optional
class Animal:
    count = 0
    kinds: list = []
    def __init__(self, name, sound="..."):
        self.name = name; self.sound = sound
        Animal.count += 1
    def speak(self): return f"{self.name} says {self.sound}"
    @property
    def loud(self): return self.sound.upper()
    @loud.setter
    def loud(self, v): self.sound = v.lower()
    @staticmethod
    def util(x): return x * 2
    @classmethod
    def make(cls, name): return cls(name, "made")
    def __repr__(self): return f"Animal({self.name!r})"
    def __eq__(self, o): return isinstance(o, Animal) and self.name == o.name
    def __lt__(self, o): return self.name < o.name
class Dog(Animal):
    legs = 4
    def __init__(self, name): super().__init__(name, sound="woof"); self.tricks = []
    def speak(self): return super().speak() + "!"
    def add(self, *t): self.tricks.extend(t); return self
a = Animal("cat"); d = Dog("rex")
print(a.speak(), d.speak(), d.loud, d.legs, Dog.legs, Animal.count, d.count, a, [a, d])
d.loud = "ARF"; print(d.sound, Animal.util(4), d.util(5), Dog.make.__name__ == "make", Animal.make("m").speak())
print(isinstance(d, Animal), isinstance(a, Dog), issubclass(Dog, Animal), type(d).__name__, d.__class__.__name__, a == Animal("cat"), a != d, sorted([d, a]), min(d, a))
print(d.add("sit", "roll").add("x").tricks, hasattr(d, "legs"), hasattr(d, "wings"), getattr(d, "wings", "none"), Animal.speak(d))
speak = d.speak; print(speak(), list(map(Animal.util, [1, 2])), [m() for m in [a.speak, d.speak]])
make = {"dog": Dog}; print(make["dog"]("z").speak()); k = Dog; print(k("y").name, Animal(sound="hey", name="kw").speak())
d.legs = 3; print(d.legs, Dog.legs)
class Vec:
    def __init__(self, x, y): self.x, self.y = x, y
    def __add__(self, o): return Vec(self.x + o.x, self.y + o.y)
    def __mul__(self, k): return Vec(self.x * k, self.y * k)
    def __rmul__(self, k): return self * k
    def __neg__(self): return Vec(-self.x, -self.y)
    def __eq__(self, o): return (self.x, self.y) == (o.x, o.y)
    def __hash__(self): return hash_of(self.x, self.y)
    def __str__(self): return f"<{self.x},{self.y}>"
    def __len__(self): return 2
    def __getitem__(self, i): return (self.x, self.y)[i]
    def __iter__(self): yield self.x; yield self.y
    def __contains__(self, v): return v in (self.x, self.y)
    def __call__(self, z): return self.x + self.y + z
    def __bool__(self): return self.x != 0
def hash_of(x, y): return x * 31 + y
v = Vec(1, 2); print(v + v, v * 3, 2 * v, -v, v == Vec(1, 2), len(v), v[1], list(v), 2 in v, v(10), bool(Vec(0, 1)), "t" if v else "f")
x, y = v; print(x, y, {v: "k"}[Vec(1, 2)], f"{v}", str(v)); v += v; print(v)
class Count:
    def __init__(self, n): self.n = n
    def __iter__(self): return self
    def __next__(self):
        if self.n <= 0: raise StopIteration
        self.n -= 1
        return self.n
print(list(Count(3)), sum(Count(4)), [i for i in Count(2)])
@dataclass
class Point:
    x: int
    y: int = 0
    tags: list = field(default_factory=list)
    def dist(self) -> int: return self.x + self.y
@dataclass
class P3(Point):
    z: Optional[int] = None
p = Point(1, y=5); p.tags.append("t"); print(p, Point(1), Point(1) == Point(1, 0), p.dist(), P3(1, z=9))
class Stack:
    def __init__(self): self.items = []; self.count = 0
    def push(self, x): self.items.append(x); self.count += 1
    def pop(self): self.count -= 1; return self.items.pop()
s = Stack(); s.push(1); s.push(2); print(s.pop(), s.items, s.count)
def closure_self():
    class Inner:
        def go(self): return [self.val(i) for i in range(2)] + list(map(lambda q: self.val(q), [5]))
        def val(self, i): return i + 100
    return Inner()
print(closure_self().go())

# globals that only functions assign
def make_globals():
    global made_here, made_twice
    made_here = 1
    made_twice = [made_here]
class MakesGlobal:
    def run(self):
        global made_twice, made_by_method
        made_twice = made_twice + [2]
        made_by_method = "m"
make_globals()
MakesGlobal().run()
made_here += 1
print(made_here, made_twice, made_by_method, [made_here for _ in range(2)])
