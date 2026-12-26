# Page controls: change the drawing with sliders, a color picker and a button.
from p5 import *

def setup():
    global petals, size, picker
    createCanvas(400, 260)
    createP("Number and size of petals")
    petals = createSlider(3, 24, 9)
    size = createSlider(30, 110, 80)
    picker = createColorPicker("#e85d9e")
    createButton("Random").mousePressed(shuffle_all)

def shuffle_all():
    petals.value(floor(random(3, 25)))
    size.value(floor(random(30, 111)))
    picker.value(random(["#e85d9e", "#f2a541", "#5b8def", "#43b97f"]))

def draw():
    background(250)
    translate(width / 2, height / 2)
    rotate(frameCount / 200)
    c = color(picker.value())
    c.setAlpha(120)
    fill(c)
    stroke(255)
    n = int(petals.value())
    length = float(size.value())
    for i in range(n):
        push()
        rotate(i * TAU / n)
        ellipse(length / 2 + 10, 0, length, length / 2.5)
        pop()
    noStroke()
    fill("gold")
    circle(0, 0, 32)
