import shapes
from kit.tools import double

class Box:
    def __init__(self, n):
        self.n = double(n)
        self.known = shapes is not None
