# Flow field: particles follow directions given by noise(). Click to restart.
from p5 import *

class Particle:
    def __init__(self):
        self.pos = createVector(random(width), random(height))
        self.hue = random(170, 260)

    def update(self):
        angle = noise(self.pos.x / 120, self.pos.y / 120, frameCount / 400) * TAU * 2
        before = self.pos
        self.pos = before + createVector(cos(angle), sin(angle)) * 1.5
        stroke(self.hue, 70, 100, 0.25)
        line(before.x, before.y, self.pos.x, self.pos.y)
        if not (0 <= self.pos.x <= width and 0 <= self.pos.y <= height):
            self.pos = createVector(random(width), random(height))

particles: list[Particle] = []

def restart():
    global particles
    noiseSeed(random(10000))
    background(230, 60, 8)
    particles = [Particle() for _ in range(400)]

def setup():
    createCanvas(400, 300)
    colorMode(HSB)
    restart()

def draw():
    for p in particles:
        p.update()

def mousePressed():
    restart()
