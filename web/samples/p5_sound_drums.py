# Drum machine: click cells to set the beat, press space to play or stop.
from p5 import *

STEPS, SIZE, TOP_Y = 8, 40, 70
ROWS = ["Kick", "Snare", "Hi-hat"]
pattern = [
    [1, 0, 0, 0, 1, 0, 1, 0],
    [0, 0, 1, 0, 0, 0, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 1],
]
playing = False
beat = -1
next_time = 0

class Drum:
    def __init__(self, source, decay, effect=None):
        # sound path: source -> effect (optional) -> envelope -> speakers
        self.source = source
        source.amp(0.6)  # no distortion even when all three play at once
        self.env = Envelope(0.001, decay, 0.01, 0.05)
        source.disconnect()
        if effect:
            source.connect(effect)
            source = effect
            source.disconnect()
        source.connect(self.env)

    def hit(self):
        if not self.source.started:
            self.source.start()
        self.env.play()

def setup():
    global kick, drums
    createCanvas(400, 230)
    kick = Oscillator(150, "sine")
    drums = [Drum(kick, 0.3), Drum(Noise("pink"), 0.15), Drum(Noise("white"), 0.05, HighPass(7000))]

def play_step():
    for row, drum in enumerate(drums):
        if pattern[row][beat]:
            if row == 0:  # the kick drum's pitch drops quickly
                kick.freq(150)
                kick.freq(45, 0.12)
            drum.hit()

def draw():
    global beat, next_time
    if playing and millis() >= next_time:
        beat = (beat + 1) % STEPS
        next_time = millis() + 220
        play_step()
    background(32, 34, 44)
    noStroke()
    fill(255)
    textAlign(LEFT, CENTER)
    text("Space: stop" if playing else "Click the picture, then press space to play", 12, 30)
    for row, name in enumerate(ROWS):
        y = TOP_Y + row * (SIZE + 8)
        fill(200)
        text(name, 12, y + SIZE / 2)
        for i in range(STEPS):
            if pattern[row][i]:
                fill(255, 150 + row * 30, 70)
            else:
                fill(70, 74, 92)
            if playing and i == beat:
                stroke(255)
            rect(60 + i * SIZE, y, SIZE - 6, SIZE, 6)
            noStroke()

def mousePressed():
    userStartAudio()  # browsers allow sound only after a click or key press
    i, row = floor((mouseX - 60) / SIZE), floor((mouseY - TOP_Y) / (SIZE + 8))
    if 0 <= i < STEPS and 0 <= row < len(ROWS):
        pattern[row][i] = 1 - pattern[row][i]

async def toggle():
    global playing, beat, next_time
    await userStartAudio()
    playing = not playing
    beat = -1
    next_time = millis()

def keyPressed():
    if key == " ":
        toggle()
        return False  # keep the space bar from scrolling the page
