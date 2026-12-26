import p5
from p5 import *

start = createVector(3, 4)  # p5 works before setup
print("mag", start.mag(), (start + createVector(1, 1)).x, (start * 2).y, (-start).x)
print("random", all(0 <= random(5) < 5 for _ in range(50)))
print("map", map(5, 0, 10, 0, 100), list(map(str, [1, 2])), p5.map(1, 0, 2, 0, 10))
print("python", max([1, 3]), round(2.5), str(None), abs(-2))
frames = 0

async def load():
    return 7

async def setup():
    n = await load()
    createCanvas(200, 100)
    pixelDensity(1)
    background(255, 0, 0)
    print("size", width, height, get(5, 5), n)
    c = color("blue")
    print("color", int(blue(c)), CENTER, round(PI, 2))
    v = p5.Vector(1, 2)
    print("vector", v.x, isinstance(v, Vector), len([Vector.random2D()]))
    f = circle
    f(100, 50, 40)
    pen = {"size": 1}
    print("dict", pen.get("size"), v.copy().add(1, 1).x)

def draw():
    global frames
    frames += 1
    if frames == 3:
        print("ready", frameCount)

def mousePressed():
    print("mouse", round(mouseX), round(mouseY), mouseIsPressed)

def keyPressed():
    print("key", key)
