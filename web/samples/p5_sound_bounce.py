# Stereo bouncing balls: each wall hit makes a sound, on the side where the ball is. Best with headphones.
from p5 import *

PITCHES = ["C4", "E4", "G4", "B4", "D5"]

class Ball:
    def __init__(self, pitch, hue):
        self.pos = createVector(random(50, 350), random(50, 250))
        self.vel = createVector(random([-1, 1]) * random(2, 4), random([-1, 1]) * random(2, 4))
        self.hue = hue
        self.flash = 0
        # sound path: oscillator -> envelope -> panner -> speakers
        self.osc = Oscillator(440, "sine")
        self.osc.freq(pitch)
        self.env = Envelope(0.005, 0.15, 0.05, 0.3)
        self.panner = Panner(0)
        self.osc.disconnect()
        self.osc.connect(self.env)
        self.env.disconnect()
        self.env.connect(self.panner)

    def hit(self):
        self.flash = 1
        if self.osc.started:
            self.panner.pan(map(self.pos.x, 0, width, -1, 1, True))
            self.env.play()

    def move(self):
        self.pos += self.vel
        self.flash *= 0.92
        if not 15 < self.pos.x < width - 15:
            self.vel.x *= -1
            self.pos.x = constrain(self.pos.x, 15, width - 15)
            self.hit()
        if not 15 < self.pos.y < height - 15:
            self.vel.y *= -1
            self.pos.y = constrain(self.pos.y, 15, height - 15)
            self.hit()

    def show(self):
        fill(self.hue, 70 - self.flash * 50, 95)
        circle(self.pos.x, self.pos.y, 30 + self.flash * 16)

balls: list[Ball] = []

def setup():
    createCanvas(400, 300)
    colorMode(HSB)
    noStroke()
    for i, pitch in enumerate(PITCHES):
        balls.append(Ball(pitch, i * 72))

def draw():
    background(230, 40, 14)
    for ball in balls:
        ball.move()
        ball.show()
    if not balls[0].osc.started:
        fill(0, 0, 100)
        text("Click to turn on sound", 12, 24)

async def mousePressed():
    await userStartAudio()  # browsers allow sound only after a click or key press
    for ball in balls:
        if not ball.osc.started:
            ball.osc.start()
