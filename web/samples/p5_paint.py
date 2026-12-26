# Drag to paint. Press C to clear, S to save a picture.
from p5 import *

def clear_page():
    background(45, 8, 100)
    noStroke()
    fill(0, 0, 60)
    text("Drag to paint   C: clear   S: save", 12, 24)

def setup():
    createCanvas(400, 300)
    colorMode(HSB)
    clear_page()

def draw():
    if mouseIsPressed:
        stroke(frameCount % 360, 80, 90)
        # the faster the mouse, the thinner the line
        speed = dist(mouseX, mouseY, pmouseX, pmouseY)
        strokeWeight(map(speed, 0, 40, 16, 3, True))
        line(pmouseX, pmouseY, mouseX, mouseY)

def keyPressed():
    if key == "c":
        clear_page()
    elif key == "s":
        saveCanvas("my-drawing", "png")
