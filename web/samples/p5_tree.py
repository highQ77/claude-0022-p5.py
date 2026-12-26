# Fractal tree: a function that calls itself. Move the mouse left and right to change the angle.
from p5 import *

def branch(length):
    strokeWeight(length / 10)
    line(0, 0, 0, -length)
    translate(0, -length)
    if length < 8:
        return
    for angle in (-spread, spread):
        push()
        rotate(angle)
        branch(length * 0.7)
        pop()

spread = 25

def setup():
    createCanvas(400, 300)
    angleMode(DEGREES)

def draw():
    global spread
    background(235, 244, 250)
    stroke(70, 50, 40)
    if mouseX > 0:
        spread = map(mouseX, 0, width, 5, 60, True)
    translate(width / 2, height)
    branch(80)
