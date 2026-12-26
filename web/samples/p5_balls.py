from p5 import *

class Ball:
    def __init__(self, x, y):
        self.pos = createVector(x, y)
        self.vel = createVector(random(-3, 3), random(-3, 3))
        self.size = random(16, 48)
        self.hue = random(360)

    def move(self):
        self.pos += self.vel
        r = self.size / 2
        if self.pos.x < r or self.pos.x > width - r:
            self.vel.x *= -1
        if self.pos.y < r or self.pos.y > height - r:
            self.vel.y *= -1
        self.pos.x = constrain(self.pos.x, r, width - r)
        self.pos.y = constrain(self.pos.y, r, height - r)

    def show(self):
        fill(self.hue, 70, 95)
        circle(self.pos.x, self.pos.y, self.size)

balls = []

def setup():
    createCanvas(400, 300)
    colorMode(HSB)
    noStroke()
    for i in range(12):
        balls.append(Ball(width / 2, height / 2))

def draw():
    background(220, 30, 15)
    for ball in balls:
        ball.move()
        ball.show()
    fill(0, 0, 100)
    text(f"Click to add a ball: {len(balls)}", 12, 24)

def mousePressed():
    balls.append(Ball(mouseX, mouseY))
