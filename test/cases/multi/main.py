from kit import Box, VERSION
import kit.tools as tools
import shapes
from shapes import Circle, Shape as Base, scale
class Sq(Base):
    def __init__(self, s): super().__init__(name="sq"); self.s = s
    def area(self): return self.s ** 2
for s in [Circle(1), Sq(3), shapes.Circle(2), Base()]: print(s.name, f"{s.area():.3f}")
print(scale(3), scale(3, by=3, plus=1), shapes.scale(1), shapes.UNIT)
if __name__ == "__main__": print("main")

print(Box(4).n, Box(1).known, VERSION, tools.double("ab"))
