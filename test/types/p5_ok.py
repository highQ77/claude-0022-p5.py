# Checked by Pyright, not run.
from typing import assert_type
from p5 import *
import p5

pos: Vector = createVector(1, 2)
assert_type(pos + createVector(1, 1), Vector)
assert_type(width, int)
assert_type(mouseX, float)
assert_type(map(1, 0, 1, 0, 9), float)
assert_type(list(map(str, [1, 2])), list[str])
assert_type(max(1, 2), int)
for x in range(0, width, 10): p5.circle(x, height / 2, 5)

async def setup():
    createCanvas(400, 300)
    img = await loadImage("a.png")
    assert_type(img, Image)
    rectMode(CENTER)
    textAlign(LEFT, TOP)
    button = createButton("go")
    button.mousePressed(lambda: print("x"))

def draw():
    background(220)
    fill("red")
    fill(255, 0, 0, 128)
    if keyIsPressed and key == "a" or keyIsDown(LEFT_ARROW): text("hi", 10, 10)

osc = Oscillator(440, "sine")
osc.freq("C4", 0.1)
osc.amp(0.5)
osc.connect(p5.Reverb(3))
assert_type(FFT(64).analyze()[0], float)
async def music():
    song = await loadSound("a.mp3")
    assert_type(song, SoundFile)
    song.play()
