import math
UNIT = 1
class Shape:
    def __init__(self, name="shape"): self.name = name
    def area(self): return 0
class Circle(Shape):
    def __init__(self, r): super().__init__("circle"); self.r = r
    def area(self): return math.pi * self.r ** 2
def scale(x, by=2, *, plus=0): return x * by + plus
if __name__ == "__main__": print("should not run")
