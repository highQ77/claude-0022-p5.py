# 3D: drag to rotate, scroll to zoom.
from p5 import *

def setup():
    createCanvas(400, 300, WEBGL)
    noStroke()

def draw():
    background(20, 22, 34)
    orbitControl()
    ambientLight(90)
    directionalLight(255, 255, 255, 0.5, 1, -1)

    push()
    rotateX(frameCount / 80)
    rotateY(frameCount / 60)
    ambientMaterial(255, 170, 60)
    fill(255, 170, 60)
    box(70)
    pop()

    for i in range(8):
        push()
        rotateY(i * TAU / 8 + frameCount / 100)
        translate(130, sin(frameCount / 30 + i) * 25, 0)
        fill(90, 160 + i * 10, 255)
        sphere(14)
        pop()
