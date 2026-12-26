# An analog clock, drawn with translate and rotate.
from p5 import *

def hand(angle, length, weight, shade):
    push()
    rotate(angle)
    stroke(shade)
    strokeWeight(weight)
    line(0, 0, 0, -length)
    pop()

def setup():
    createCanvas(300, 300)
    angleMode(DEGREES)

def draw():
    background(245)
    translate(width / 2, height / 2)

    noStroke()
    for i in range(60):
        push()
        rotate(i * 6)
        fill(40 if i % 5 == 0 else 180)
        circle(0, -125, 8 if i % 5 == 0 else 3)
        pop()

    hand((hour() % 12 + minute() / 60) * 30, 65, 8, 40)
    hand((minute() + second() / 60) * 6, 95, 5, 40)
    hand(second() * 6, 110, 2, "crimson")
